"""Check MongoDB accessibility counts in an isolated live database."""

import json
import math
import os
import uuid

import pytest
from pymongo import MongoClient

from hdbms.config import Settings
from hdbms.database.locations import LocationRepository


pytestmark = pytest.mark.integration


@pytest.mark.skipif(
    os.getenv("HDBMS_INTEGRATION") != "1", reason="opt-in integration test"
)
def test_accessibility_uses_spatial_index_and_matches_reference():
    client = MongoClient(Settings.load().mongo_url)
    name = "hdbms_accessibility_test_" + uuid.uuid4().hex
    mongo = client[name]
    origin = (103.8, 1.3)

    def point(distance):
        degrees = math.degrees(
            distance / (6378100 * math.cos(math.radians(origin[1])))
        )
        return [origin[0] + degrees, origin[1]]

    try:
        mongo.station_summary.create_index([("geometry", "2dsphere")])
        mongo.hawker_centres.create_index([("geometry", "2dsphere")])
        mongo.station_summary.insert_many(
            [
                {
                    "_id": "A",
                    "geometry": {
                        "type": "MultiPoint",
                        "coordinates": [point(100), point(800)],
                    },
                },
                {
                    "_id": "B",
                    "geometry": {
                        "type": "MultiPoint",
                        "coordinates": [point(750)],
                    },
                },
                {
                    "_id": "C",
                    "geometry": {
                        "type": "MultiPoint",
                        "coordinates": [point(1500)],
                    },
                },
            ]
        )
        mongo.hawker_centres.insert_many(
            [
                {"geometry": {"type": "Point", "coordinates": point(distance)}}
                for distance in (400, 1200, 2500)
            ]
        )
        repository = LocationRepository(type("DB", (), {"mongo": mongo})())
        for collection in ("station_summary", "hawker_centres"):
            reference_pipeline = repository._nearby_pipeline(*origin, 2000)
            distances = [
                item["distance_metres"]
                for item in mongo[collection].aggregate(reference_pipeline)
            ]
            expected = [
                sum(distance <= limit for distance in distances)
                for limit in (500, 1000, 2000)
            ]
            assert (
                repository.accessibility_counts(collection, *origin)
                == expected
            )
            plan = mongo.command(
                "explain",
                {
                    "aggregate": collection,
                    "pipeline": repository._accessibility_pipeline(*origin),
                    "cursor": {},
                },
                verbosity="executionStats",
            )
            assert "GEO_NEAR_2DSPHERE" in json.dumps(plan)
        assert repository.accessibility_counts("station_summary", *origin) == [
            1,
            2,
            3,
        ]
        assert repository.accessibility_counts("hawker_centres", *origin) == [
            1,
            1,
            2,
        ]
    finally:
        client.drop_database(name)
        client.close()
