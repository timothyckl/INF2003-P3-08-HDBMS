"""Coordinate storage and geographical database queries."""

import re
from decimal import Decimal
from itertools import groupby

from sqlalchemy import func, select

from hdbms.database.connections import translate_errors
from hdbms.database.queries import searchable, word_match
from hdbms.models.records import ACCESSIBILITY_THRESHOLDS, STATION_SUMMARY
from hdbms.models.schema import (
    BlockCoordinate,
    HdbBlock,
    ResaleTransaction,
    School,
    SchoolCoordinate,
    SchoolLocation,
    Street,
    block_address,
    school_profile,
)


EARTH_RADIUS_METRES = 6371008.8
# One document per MRT station: its exits, and all their points as one
# MultiPoint, so $geoNear measures a station by its nearest exit (MI-10).
STATION_SUMMARY_PIPELINE = [
    {"$sort": {"source_id": 1}},
    {
        "$group": {
            "_id": "$properties.STATION_NA",
            "exits": {
                "$push": {
                    "source_id": "$source_id",
                    "exit_code": "$properties.EXIT_CODE",
                }
            },
            "coordinates": {"$push": "$geometry.coordinates"},
        }
    },
    {
        "$project": {
            "name": "$_id",
            "exits": 1,
            "geometry": {"type": "MultiPoint", "coordinates": "$coordinates"},
        }
    },
    {"$out": STATION_SUMMARY},
]


def refresh_station_summary(mongo):
    """Rebuild the stored station summary from the MRT exits.

    Refresh rule: run after setup, after an MRT exit import, and after every
    admin change to an exit. $out swaps in the whole new collection at once,
    so a station whose last exit is removed disappears and readers never see
    a half-built summary.
    """
    mongo["mrt_exits"].aggregate(STATION_SUMMARY_PIPELINE)
    mongo[STATION_SUMMARY].create_index([("geometry", "2dsphere")])


def great_circle_metres(
    latitude_column,
    longitude_column,
    latitude,
    longitude,
    earth_radius=EARTH_RADIUS_METRES,
):
    """The haversine distance from a point to stored coordinates, in SQL."""
    lat1, lat2 = func.radians(latitude), func.radians(latitude_column)
    north = func.sin((lat2 - lat1) / 2)
    east = func.sin(func.radians(longitude_column - longitude) / 2)
    half_chord = north * north + func.cos(lat1) * func.cos(lat2) * east * east
    return 2 * earth_radius * func.asin(func.sqrt(half_chord))


@translate_errors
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
        s = school_profile.c
        with self.db.session() as session:
            schools = session.execute(
                select(
                    s.school_id, s.school_name, s.latitude, s.longitude
                ).where(s.coordinate_status == "matched")
            ).all()
            total_schools = session.scalar(
                select(func.count()).select_from(School)
            )
        return schools, total_schools

    def schools_within(self, latitude, longitude, radius):
        """Mapped schools within the radius, nearest first, with distances.

        The database measures and filters, so only nearby schools return.
        """
        s = school_profile.c
        distance = great_circle_metres(
            s.latitude, s.longitude, latitude, longitude
        )
        with self.db.session() as session:
            return session.execute(
                select(
                    s.school_id,
                    s.school_name,
                    s.latitude,
                    s.longitude,
                    distance.label("distance_metres"),
                )
                .where(s.coordinate_status == "matched", distance <= radius)
                .order_by(distance, s.school_id)
            ).all()

    def school_coverage(self):
        """How many schools there are and how many have a coordinate."""
        with self.db.session() as session:
            mapped = session.scalar(
                select(func.count())
                .select_from(school_profile)
                .where(school_profile.c.coordinate_status == "matched")
            )
            total = session.scalar(select(func.count()).select_from(School))
        return mapped, total

    @staticmethod
    def name_filter(field, words):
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
        s = school_profile.c
        name = searchable((s.school_name,))
        with self.db.session() as session:
            rows = session.execute(
                select(s.school_name, s.latitude, s.longitude).where(
                    s.coordinate_status == "matched",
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
        """Stations or hawker centres by name, each with its map points.

        A station comes from the stored summary with every exit as a point,
        so a distance to it is the distance to its nearest exit.
        """
        source, field = {
            "mrt_exits": (STATION_SUMMARY, "name"),
            "hawker_centres": ("hawker_centres", "properties.NAME"),
        }[collection]
        documents = self.db.mongo[source].aggregate(
            [
                {"$match": self.name_filter(field, words)},
                {"$project": {"_id": 0, "name": f"${field}", "geometry": 1}},
            ]
        )
        rows = []
        for document in documents:
            geometry = document["geometry"]
            points = (
                [geometry["coordinates"]]
                if geometry["type"] == "Point"
                else geometry["coordinates"]
            )
            rows.append(
                dict(
                    name=document["name"],
                    points=[(lat, lon) for lon, lat in points],
                )
            )
        return rows

    def amenity_names(self, collection):
        """Distinct MRT station or hawker-centre names for selection."""
        field = {"mrt_exits": "STATION_NA", "hawker_centres": "NAME"}.get(
            collection
        )
        if field is None:
            raise ValueError("Unknown amenity collection.")
        names = self.db.mongo[collection].distinct(f"properties.{field}")
        return sorted(
            (name for name in names if isinstance(name, str) and name.strip()),
            key=str.upper,
        )

    def nearby_documents(self, collection, lon, lat, radius):
        return list(
            self.db.mongo[collection].aggregate(
                self._nearby_pipeline(lon, lat, radius)
            )
        )

    def nearby_stations(self, lon, lat, radius):
        """Stations with an exit within the radius, nearest first.

        $geoNear on each station's MultiPoint measures to its nearest exit,
        so exits stay distinct records while stations count once (MI-10).
        """
        pipeline = self._nearby_pipeline(lon, lat, radius) + [
            {"$sort": {"distance_metres": 1, "_id": 1}},
            {"$project": {"_id": 0, "name": 1, "distance_metres": 1}},
        ]
        return list(self.db.mongo[STATION_SUMMARY].aggregate(pipeline))

    def accessibility_counts(self, collection, lon, lat):
        """Count distinct places within fixed radii in MongoDB."""
        if collection not in (STATION_SUMMARY, "hawker_centres"):
            raise ValueError("Unknown accessibility collection.")
        pipeline = self._accessibility_pipeline(lon, lat)
        result: dict[str, int] = next(
            iter(self.db.mongo[collection].aggregate(pipeline)), {}
        )
        return [
            result.get(f"within_{radius}m", 0)
            for radius in ACCESSIBILITY_THRESHOLDS
        ]

    @classmethod
    def _accessibility_pipeline(cls, lon, lat):
        counts = {
            f"within_{radius}m": {
                "$sum": {
                    "$cond": [
                        {"$lte": ["$distance_metres", radius]},
                        1,
                        0,
                    ]
                }
            }
            for radius in ACCESSIBILITY_THRESHOLDS
        }
        return cls._nearby_pipeline(lon, lat, ACCESSIBILITY_THRESHOLDS[-1]) + [
            {"$group": {"_id": None, **counts}}
        ]

    def explain_nearby(self, collection, lon, lat, radius):
        """Return safe summary values from the MongoDB execution plan."""
        plan = self.db.mongo.command(
            "explain",
            {
                "aggregate": collection,
                "pipeline": self._nearby_pipeline(lon, lat, radius),
                "cursor": {},
            },
            verbosity="executionStats",
        )
        cursor = plan["stages"][0]["$geoNearCursor"]
        stats = cursor["executionStats"]
        return {
            "stage": cursor["queryPlanner"]["winningPlan"]["stage"],
            "returned": stats["nReturned"],
            "keys_examined": stats["totalKeysExamined"],
            "documents_examined": stats["totalDocsExamined"],
            "execution_ms": stats["executionTimeMillis"],
        }

    @staticmethod
    def _nearby_pipeline(lon, lat, radius):
        return [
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
        return list(
            self.db.mongo[collection].find({}, projection).sort("source_id", 1)
        )

    def amenity_points(self):
        """Return mapped school, station-exit and hawker coordinates."""
        schools, _ = self.schools()
        school_points = [
            (float(row.latitude), float(row.longitude)) for row in schools
        ]

        station_points: list[tuple[float, float]] = []
        for document in self.db.mongo[STATION_SUMMARY].find(
            {}, {"_id": 0, "geometry.coordinates": 1}
        ):
            station_points.extend(
                (float(lat), float(lon))
                for lon, lat in document.get("geometry", {}).get(
                    "coordinates", []
                )
            )

        hawker_points: list[tuple[float, float]] = []
        for document in self.db.mongo["hawker_centres"].find(
            {}, {"_id": 0, "geometry.coordinates": 1}
        ):
            coordinates = document.get("geometry", {}).get("coordinates")
            if coordinates and len(coordinates) == 2:
                lon, lat = coordinates
                hawker_points.append((float(lat), float(lon)))

        return {
            "school": school_points,
            "mrt": station_points,
            "hawker": hawker_points,
        }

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
                            block_address.c.block_id,
                            block_address.c.blk_no,
                            block_address.c.street_name,
                        ).order_by(block_address.c.block_id)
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
        a, c = block_address.c, BlockCoordinate
        columns = (c.block_id, a.blk_no, a.street_name, c.lookup_address)
        with self.db.session() as session:
            rows = session.execute(
                select(*columns, func.count().label("sales"))
                .join(block_address, a.block_id == c.block_id)
                .join(
                    ResaleTransaction,
                    ResaleTransaction.block_id == c.block_id,
                )
                .where(c.status == "ambiguous")
                .group_by(*columns)
                .order_by(c.block_id)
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
