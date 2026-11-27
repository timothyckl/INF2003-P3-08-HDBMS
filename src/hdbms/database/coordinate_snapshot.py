"""Read and restore prepared coordinates by source-derived identities."""

from sqlalchemy import select

from hdbms.database.connections import translate_errors
from hdbms.models.schema import (
    BlockCoordinate,
    HdbBlock,
    SchoolCoordinate,
    SchoolLocation,
    Street,
)


@translate_errors
class CoordinateSnapshotRepository:
    def __init__(self, db):
        self.db = db

    @staticmethod
    def _targets(session):
        blocks = {
            (blk_no, street): identifier
            for identifier, blk_no, street in session.execute(
                select(
                    HdbBlock.block_id, HdbBlock.blk_no, Street.street_name
                ).join(Street, HdbBlock.street_id == Street.street_id)
            )
        }
        schools = {
            (postal, address): identifier
            for identifier, postal, address in session.execute(
                select(
                    SchoolLocation.location_id,
                    SchoolLocation.postal_code,
                    SchoolLocation.address,
                )
            )
        }
        return {"blocks": blocks, "schools": schools}

    def export(self):
        with self.db.session() as session:
            blocks = session.execute(
                select(
                    HdbBlock.blk_no,
                    Street.street_name,
                    BlockCoordinate,
                )
                .join(Street, HdbBlock.street_id == Street.street_id)
                .join(
                    BlockCoordinate,
                    HdbBlock.block_id == BlockCoordinate.block_id,
                )
                .order_by(Street.street_name, HdbBlock.blk_no)
            )
            block_rows = [
                self._row("blocks", (blk, street), coordinate)
                for blk, street, coordinate in blocks
            ]
            schools = session.execute(
                select(
                    SchoolLocation.postal_code,
                    SchoolLocation.address,
                    SchoolCoordinate,
                )
                .join(
                    SchoolCoordinate,
                    SchoolLocation.location_id == SchoolCoordinate.location_id,
                )
                .order_by(SchoolLocation.postal_code, SchoolLocation.address)
            )
            school_rows = [
                self._row("schools", (postal, address), coordinate)
                for postal, address, coordinate in schools
            ]
            targets = self._targets(session)
            if len(block_rows) != len(targets["blocks"]) or len(
                school_rows
            ) != len(targets["schools"]):
                raise ValueError(
                    "Prepare every block and school location before export."
                )
        return block_rows + school_rows

    @staticmethod
    def _row(kind, identity, coordinate):
        return {
            "kind": kind,
            "identity": list(identity),
            "latitude": (
                str(coordinate.latitude)
                if coordinate.latitude is not None
                else None
            ),
            "longitude": (
                str(coordinate.longitude)
                if coordinate.longitude is not None
                else None
            ),
            "status": coordinate.status,
            "source": coordinate.source,
            "lookup_address": coordinate.lookup_address,
        }

    def restore(self, rows):
        """Insert absent rows atomically; refuse any changed existing row."""
        with self.db.session.begin() as session:
            targets = self._targets(session)
            expected = {
                (kind, identity)
                for kind, entries in targets.items()
                for identity in entries
            }
            supplied = {(row["kind"], tuple(row["identity"])) for row in rows}
            if supplied != expected:
                raise ValueError(
                    "Coordinate snapshot identities do not match "
                    "the imported data."
                )
            existing_rows = {
                "blocks": {
                    item.block_id: item
                    for item in session.scalars(
                        select(BlockCoordinate).with_for_update()
                    )
                },
                "schools": {
                    item.location_id: item
                    for item in session.scalars(
                        select(SchoolCoordinate).with_for_update()
                    )
                },
            }
            restored = 0
            for row in rows:
                kind = row["kind"]
                identifier = targets[kind][tuple(row["identity"])]
                model = (
                    BlockCoordinate if kind == "blocks" else SchoolCoordinate
                )
                existing = existing_rows[kind].get(identifier)
                if existing is not None:
                    if self._row(kind, row["identity"], existing) != row:
                        raise ValueError(
                            "Existing coordinates differ; restore will "
                            "not overwrite them."
                        )
                    continue
                key = "block_id" if kind == "blocks" else "location_id"
                session.add(
                    model(
                        **{key: identifier},
                        latitude=row["latitude"],
                        longitude=row["longitude"],
                        status=row["status"],
                        source=row["source"],
                        lookup_address=row["lookup_address"],
                    )
                )
                restored += 1
        return restored
