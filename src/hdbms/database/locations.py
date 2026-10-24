"""Coordinate storage and geographical database queries."""

from itertools import groupby

from pymongo.errors import PyMongoError
from sqlalchemy import func, select

from hdbms.models.schema import (
    BlockCoordinate,
    HdbBlock,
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
