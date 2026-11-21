"""The same amenity points queried in MongoDB and in a PostgreSQL copy."""

import math
from typing import Any

from sqlalchemy import (
    BigInteger,
    Column,
    Float,
    Index,
    MetaData,
    String,
    Table,
    func,
    insert,
    select,
    text,
)

from hdbms.database.connections import translate_errors
from hdbms.database.locations import great_circle_metres
from hdbms.database.queries import METRES_PER_DEGREE
from hdbms.models.records import AMENITIES

# MongoDB measures GeoJSON distances on a sphere of this radius; the SQL side
# uses it too, so both databases answer exactly the same question.
MONGO_EARTH_RADIUS_METRES = 6378100

# A temporary table: it lives only on this comparison's connection and is
# dropped when the connection closes, so stored data never changes.
AMENITY_POINT = Table(
    "amenity_point",
    MetaData(),
    Column("collection", String, nullable=False),
    Column("source_id", BigInteger, nullable=False),
    Column("latitude", Float, nullable=False),
    Column("longitude", Float, nullable=False),
    Index("ix_amenity_point_position", "latitude", "longitude"),
    prefixes=["TEMPORARY"],
)


@translate_errors
class AmenityComparison:
    """Answer one proximity question in both databases on the same points.

    Use it as a context manager: entering copies every MongoDB amenity point
    into a PostgreSQL temporary table with a B-tree position index.
    """

    def __init__(self, db):
        self.db = db
        self.connection: Any = None

    def __enter__(self):
        self.connection = self.db.engine.connect()
        AMENITY_POINT.create(self.connection)
        rows = [
            dict(
                collection=name,
                source_id=document["source_id"],
                longitude=document["geometry"]["coordinates"][0],
                latitude=document["geometry"]["coordinates"][1],
            )
            for name in AMENITIES
            for document in self.db.mongo[name].find(
                {}, {"_id": 0, "source_id": 1, "geometry": 1}
            )
        ]
        self.connection.execute(insert(AMENITY_POINT), rows)
        self.connection.execute(text("ANALYZE amenity_point"))
        return self

    def __exit__(self, *_):
        self.connection.rollback()
        self.connection.close()

    def mongo_nearest(self, collection, lon, lat, radius):
        """Source IDs and distances within the radius, nearest first."""
        return [
            (row["source_id"], row["distance_metres"])
            for row in self.db.mongo[collection].aggregate(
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
                    },
                    {
                        "$project": {
                            "_id": 0,
                            "source_id": 1,
                            "distance_metres": 1,
                        }
                    },
                ]
            )
        ]

    def mongo_count(self, collection, lon, lat, radius):
        """How many points lie within the radius, using $geoWithin."""
        return self.db.mongo[collection].count_documents(
            self._within(lon, lat, radius)
        )

    def mongo_count_plan(self, collection, lon, lat, radius):
        plan = self.db.mongo.command(
            "explain",
            {
                "find": collection,
                "filter": self._within(lon, lat, radius),
            },
            verbosity="executionStats",
        )
        stats = plan["executionStats"]
        return dict(
            stages=_mongo_stages(plan["queryPlanner"]["winningPlan"]),
            keys_examined=stats["totalKeysExamined"],
            documents_examined=stats["totalDocsExamined"],
        )

    def sql_nearest(self, collection, lon, lat, radius):
        """The same question in SQL, nearest first."""
        distance = self._distance(lon, lat)
        return [
            (row.source_id, row.distance_metres)
            for row in self.connection.execute(
                select(
                    AMENITY_POINT.c.source_id,
                    distance.label("distance_metres"),
                )
                .where(*self._near(collection, lon, lat, radius))
                .order_by(distance, AMENITY_POINT.c.source_id)
            )
        ]

    def sql_count(self, collection, lon, lat, radius):
        return self.connection.scalar(
            select(func.count())
            .select_from(AMENITY_POINT)
            .where(*self._near(collection, lon, lat, radius))
        )

    def sql_count_plan(self, collection, lon, lat, radius):
        statement = (
            select(func.count())
            .select_from(AMENITY_POINT)
            .where(*self._near(collection, lon, lat, radius))
        )
        sql = statement.compile(
            self.connection, compile_kwargs={"literal_binds": True}
        )
        plan = self.connection.scalar(
            text(f"EXPLAIN (ANALYZE, FORMAT JSON) {sql}")
        )[0]
        return dict(stages=_sql_scans(plan["Plan"]))

    @staticmethod
    def _within(lon, lat, radius):
        return {
            "geometry": {
                "$geoWithin": {
                    "$centerSphere": [
                        [lon, lat],
                        radius / MONGO_EARTH_RADIUS_METRES,
                    ]
                }
            }
        }

    @staticmethod
    def _distance(lon, lat):
        return great_circle_metres(
            AMENITY_POINT.c.latitude,
            AMENITY_POINT.c.longitude,
            lat,
            lon,
            MONGO_EARTH_RADIUS_METRES,
        )

    def _near(self, collection, lon, lat, radius):
        """A bounding box the index can use, then the exact distance."""
        north = radius / METRES_PER_DEGREE
        east = north / math.cos(math.radians(lat))
        point = AMENITY_POINT.c
        return (
            point.collection == collection,
            point.latitude.between(lat - north, lat + north),
            point.longitude.between(lon - east, lon + east),
            self._distance(lon, lat) <= radius,
        )


def _mongo_stages(plan):
    stages = [plan["stage"]]
    if "inputStage" in plan:
        stages += _mongo_stages(plan["inputStage"])
    return stages


def _sql_scans(plan):
    scans = [plan["Node Type"]] if "Scan" in plan["Node Type"] else []
    for child in plan.get("Plans", []):
        scans += _sql_scans(child)
    return scans
