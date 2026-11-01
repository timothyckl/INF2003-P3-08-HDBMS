"""Coordinate storage and geographical database queries."""

import re
from decimal import Decimal
from itertools import groupby

from pymongo.errors import PyMongoError
from sqlalchemy import func, select

from hdbms.database.queries import searchable, word_match
from hdbms.models.schema import (
    BlockCoordinate,
    HdbBlock,
    ResaleTransaction,
    School,
    SchoolCoordinate,
    SchoolLocation,
    Street,
)


class LocationRepository:
    def __init__(self, db):
        self.db = db

    def block_coordinate(self, block_id):
        with self.db.session() as session:
            row = session.get(BlockCoordinate, block_id)
            if row is None or row.status != "matched":
                return None
            return dict(
                latitude=float(row.latitude), longitude=float(row.longitude)
            )

    def schools(self):
        with self.db.session() as session:
            schools = session.execute(
                select(
                    School.school_id,
                    School.school_name,
                    SchoolCoordinate.latitude,
                    SchoolCoordinate.longitude,
                )
                .select_from(School)
                .join(
                    SchoolLocation,
                    School.location_id == SchoolLocation.location_id,
                )
                .join(
                    SchoolCoordinate,
                    SchoolLocation.location_id == SchoolCoordinate.location_id,
                )
                .where(SchoolCoordinate.status == "matched")
            ).all()
            total_schools = session.scalar(
                select(func.count()).select_from(School)
            )
        return schools, total_schools

    @staticmethod
    def _name_filter(field, words):
        """Every word must start a word in the name; apostrophes optional."""

        def pattern(word):
            return "'?".join(re.escape(letter) for letter in word)

        return {
            "$and": [
                {
                    field: {
                        "$regex": "(^|[^A-Za-z0-9'])("
                        + "|".join(pattern(alt) for alt in alternatives)
                        + ")",
                        "$options": "i",
                    }
                }
                for alternatives in words
            ]
        }

    def schools_named(self, words):
        """Mapped schools whose names contain every word."""
        name = searchable((School.school_name,))
        with self.db.session() as session:
            rows = session.execute(
                select(
                    School.school_name,
                    SchoolCoordinate.latitude,
                    SchoolCoordinate.longitude,
                )
                .join(
                    SchoolCoordinate,
                    School.location_id == SchoolCoordinate.location_id,
                )
                .where(
                    SchoolCoordinate.status == "matched",
                    *(word_match(name, word) for word in words),
                )
            ).all()
        return [
            dict(
                name=row.school_name,
                latitude=float(row.latitude),
                longitude=float(row.longitude),
            )
            for row in rows
        ]

    def amenities_named(self, collection, words):
        """MRT exits by station name, or hawker centres by name."""
        field = {"mrt_exits": "STATION_NA", "hawker_centres": "NAME"}[
            collection
        ]
        try:
            documents = list(
                self.db.mongo[collection].find(
                    self._name_filter(f"properties.{field}", words),
                    {"_id": 0, f"properties.{field}": 1, "geometry": 1},
                )
            )
        except PyMongoError as exc:
            raise RuntimeError("Amenity data is unavailable.") from exc
        return [
            dict(
                name=document["properties"][field],
                latitude=document["geometry"]["coordinates"][1],
                longitude=document["geometry"]["coordinates"][0],
            )
            for document in documents
        ]

    def nearby_documents(self, collection, lon, lat, radius):
        try:
            return list(
                self.db.mongo[collection].aggregate(
                    [
                        {
                            "$geoNear": {
                                "near": {
                                    "type": "Point",
                                    "coordinates": [lon, lat],
                                },
                                "key": "geometry",
                                "distanceField": "distance_metres",
                                "maxDistance": radius,
                                "spherical": True,
                            }
                        }
                    ]
                )
            )
        except PyMongoError as exc:
            raise RuntimeError("Amenity data is unavailable.") from exc

    def map_documents(self, collection):
        fields = {
            "hawker_centres": ("NAME",),
            "mrt_exits": ("STATION_NA", "EXIT_CODE"),
        }
        if collection not in fields:
            raise ValueError("Unknown amenity collection.")
        projection = {
            "_id": 0,
            "source_id": 1,
            "geometry": 1,
            **{f"properties.{name}": 1 for name in fields[collection]},
        }
        try:
            return list(
                self.db.mongo[collection]
                .find({}, projection)
                .sort("source_id", 1)
            )
        except PyMongoError as exc:
            raise RuntimeError("Amenity data is unavailable.") from exc

    def targets(self, kind="all"):
        if kind not in {"all", "blocks", "schools"}:
            raise ValueError("Unknown location category.")
        targets = []
        with self.db.session() as session:
            if kind in {"all", "schools"}:
                school_rows = session.execute(
                    select(
                        SchoolLocation.location_id,
                        SchoolLocation.postal_code,
                        SchoolLocation.address,
                        School.school_name,
                    )
                    .outerjoin(
                        School,
                        School.location_id == SchoolLocation.location_id,
                    )
                    .order_by(SchoolLocation.location_id)
                )
                for identifier, group in groupby(
                    school_rows, key=lambda row: row.location_id
                ):
                    rows = list(group)
                    targets.append(
                        (
                            "schools",
                            identifier,
                            rows[0].postal_code,
                            dict(
                                postal=rows[0].postal_code,
                                address=rows[0].address,
                                names=tuple(
                                    row.school_name
                                    for row in rows
                                    if row.school_name
                                ),
                            ),
                        )
                    )
            if kind in {"all", "blocks"}:
                targets.extend(
                    (
                        "blocks",
                        identifier,
                        f"{block} {street}",
                        dict(block=block, street=street),
                    )
                    for identifier, block, street in session.execute(
                        select(
                            HdbBlock.block_id,
                            HdbBlock.blk_no,
                            Street.street_name,
                        )
                        .join(Street)
                        .order_by(HdbBlock.block_id)
                    )
                )
        return targets

    @staticmethod
    def _model(kind):
        return {"blocks": BlockCoordinate, "schools": SchoolCoordinate}[kind]

    def coordinate_status(self, kind, identifier):
        with self.db.session() as session:
            row = session.get(self._model(kind), identifier)
            return (
                None
                if row is None
                else dict(
                    lookup_address=row.lookup_address,
                    status=row.status,
                )
            )

    def ambiguous_sold_blocks(self):
        """Read only sold blocks whose map location is still unresolved."""
        with self.db.session() as session:
            rows = session.execute(
                select(
                    BlockCoordinate.block_id,
                    HdbBlock.blk_no,
                    Street.street_name,
                    BlockCoordinate.lookup_address,
                    func.count().label("sales"),
                )
                .join(HdbBlock, BlockCoordinate.block_id == HdbBlock.block_id)
                .join(Street, HdbBlock.street_id == Street.street_id)
                .join_from(
                    HdbBlock,
                    ResaleTransaction,
                    HdbBlock.block_id == ResaleTransaction.block_id,
                )
                .where(BlockCoordinate.status == "ambiguous")
                .group_by(
                    BlockCoordinate.block_id,
                    HdbBlock.blk_no,
                    Street.street_name,
                    BlockCoordinate.lookup_address,
                )
                .order_by(BlockCoordinate.block_id)
            ).mappings()
            return [dict(row) for row in rows]

    def apply_verified_block_matches(self, plan):
        """Apply only reviewed matches in one transaction."""
        approved = [row for row in plan if row["status"] == "matched"]
        with self.db.session.begin() as session:
            for row in approved:
                coordinate = session.get(
                    BlockCoordinate, row["block_id"], with_for_update=True
                )
                block = session.get(HdbBlock, row["block_id"])
                street = (
                    session.get(Street, block.street_id) if block else None
                )
                if (
                    coordinate is None
                    or coordinate.status != "ambiguous"
                    or coordinate.lookup_address != row["lookup_address"]
                    or block is None
                    or block.blk_no != row["blk_no"]
                    or street is None
                    or street.street_name != row["street_name"]
                ):
                    raise ValueError("A reviewed HDB block has changed.")
                proposed = row["proposed"]
                coordinate.latitude = Decimal(proposed["latitude"])
                coordinate.longitude = Decimal(proposed["longitude"])
                coordinate.status = "matched"
                coordinate.source = "OneMap + HDB Existing Building"
        return len(approved)

    def save_coordinate(self, kind, identifier, query, result):
        model = self._model(kind)
        with self.db.session.begin() as session:
            record = session.get(model, identifier)
            if record is None:
                key = "block_id" if model is BlockCoordinate else "location_id"
                record = model(**{key: identifier})
                session.add(record)
            for key, value in result.items():
                setattr(record, key, value)
            record.lookup_address = query
            record.source = "OneMap"
