"""Nearby endpoint contracts with isolated database fixtures."""

import gc
import weakref
from types import SimpleNamespace

import pytest
from sqlalchemy.exc import SQLAlchemyError

from hdbms.errors import DatabaseUnavailable
from hdbms.api import create_app
from hdbms.database.locations import LocationRepository
from hdbms.database.queries import Queries
from hdbms.models.schema import (
    BlockCoordinate,
    School,
    SchoolCoordinate,
    SchoolLocation,
)
from hdbms.services.amenities import AmenityService
from hdbms.services.analysis import AnalysisService

from conftest import AmenityCollection


Collection = AmenityCollection


@pytest.fixture
def nearby_data(db):
    with db.session.begin() as session:
        session.add_all(
            [
                BlockCoordinate(
                    block_id=1,
                    latitude=1.3,
                    longitude=103.8,
                    status="matched",
                    lookup_address="406 ANG MO KIO AVE 10",
                ),
                SchoolLocation(postal_code="123456", address="NEAR SCHOOL"),
                SchoolLocation(postal_code="123457", address="FAR SCHOOL"),
            ]
        )
        session.flush()
        session.add_all(
            [
                School(school_name="FIRST SCHOOL", location_id=1),
                School(school_name="SECOND SCHOOL", location_id=1),
                School(school_name="UNMAPPED SCHOOL", location_id=2),
                SchoolCoordinate(
                    location_id=1,
                    latitude=1.3,
                    longitude=103.8,
                    status="matched",
                    lookup_address="NEAR SCHOOL",
                ),
            ]
        )
    db.mongo = {
        "mrt_exits": Collection(
            [
                {
                    "source_id": source_id,
                    "geometry": {"coordinates": [103.8, 1.3]},
                    "properties": {
                        "STATION_NA": station,
                        "EXIT_CODE": f"Exit {source_id}",
                    },
                    "distance_metres": distance,
                }
                for source_id, station, distance in (
                    (11, "FIRST STATION", 200),
                    (12, "FIRST STATION", 100),
                    (13, "SECOND STATION", 400),
                )
            ]
        ),
        "hawker_centres": Collection(
            [
                {
                    "source_id": 21,
                    "geometry": {"coordinates": [103.8, 1.3]},
                    "properties": {"NAME": "TEST HAWKER"},
                    "distance_metres": 300,
                }
            ]
        ),
        # The stored summary measures each station by its nearest exit.
        "station_summary": Collection(
            [
                {"name": "FIRST STATION", "distance_metres": 100},
                {"name": "SECOND STATION", "distance_metres": 400},
            ]
        ),
    }
    return db


def client_for(db):
    return create_app(
        AnalysisService(Queries(db), AmenityService(LocationRepository(db)))
    ).test_client()


def test_nearby_counts_shared_schools_exits_and_stations(nearby_data):
    response = client_for(nearby_data).get(
        "/api/blocks/1/nearby?radius_m=5000"
    )
    data = response.json

    assert response.status_code == 200
    assert data["block"]["block_id"] == 1
    assert data["radius_m"] == 5000
    assert data["distance_type"] == "geographical"
    assert data["location"] == {"latitude": 1.3, "longitude": 103.8}
    assert data["school_coordinate_coverage"] == {
        "total": 3,
        "mapped": 2,
        "unmapped": 1,
    }
    assert data["summary"]["schools"] == {
        "status": "partial",
        "count": 2,
        "nearest_distance_metres": 0,
    }
    assert data["summary"]["mrt_exits"] == {
        "status": "complete",
        "count": 3,
        "nearest_distance_metres": 100,
    }
    assert data["summary"]["mrt_stations"] == {
        "status": "complete",
        "count": 2,
        "nearest_distance_metres": 100,
    }
    assert data["summary"]["hawker_centres"] == {
        "status": "complete",
        "count": 1,
        "nearest_distance_metres": 300,
    }
    assert [item["name"] for item in data["stations"]] == [
        "FIRST STATION",
        "SECOND STATION",
    ]
    assert data["stations"][0]["distance_metres"] == 100
    assert data["accessibility"] == {
        "thresholds_m": [500, 1000, 2000],
        "mrt_stations": {
            "status": "complete",
            "cumulative": [2, 2, 2],
            "bands": [2, 0, 0],
        },
        "hawker_centres": {
            "status": "complete",
            "cumulative": [1, 1, 1],
            "bands": [1, 0, 0],
        },
    }
    assert [item["distance_metres"] for item in data["amenities"]] == [
        0,
        0,
        100,
        200,
        300,
        400,
    ]
    assert (
        nearby_data.mongo["mrt_exits"].pipelines[0][0]["$geoNear"][
            "maxDistance"
        ]
        == 5000
    )
    assert nearby_data.mongo["mrt_exits"].pipelines[0][0]["$geoNear"]["near"][
        "coordinates"
    ] == [103.8, 1.3]


def test_complete_empty_results_are_zero(nearby_data):
    with nearby_data.session.begin() as session:
        coordinate = session.get(SchoolCoordinate, 1)
        coordinate.latitude = 1.4
        coordinate.longitude = 103.9
        session.add(
            SchoolCoordinate(
                location_id=2,
                latitude=1.4,
                longitude=103.9,
                status="matched",
                lookup_address="FAR SCHOOL",
            )
        )
    nearby_data.mongo = {
        "mrt_exits": Collection(),
        "hawker_centres": Collection(),
        "station_summary": Collection(),
    }
    response = client_for(nearby_data).get("/api/blocks/1/nearby")

    assert response.status_code == 200
    assert response.json["radius_m"] == 1000
    assert response.json["school_coordinate_coverage"]["mapped"] == 3
    assert response.json["amenities"] == []
    assert response.json["stations"] == []
    assert response.json["accessibility"]["mrt_stations"]["bands"] == [0, 0, 0]
    assert response.json["accessibility"]["hawker_centres"]["bands"] == [
        0,
        0,
        0,
    ]
    for summary in response.json["summary"].values():
        assert summary == {
            "status": "complete",
            "count": 0,
            "nearest_distance_metres": None,
        }


@pytest.mark.parametrize("radius", [1, 20000])
def test_public_radius_accepts_service_boundaries(nearby_data, radius):
    response = client_for(nearby_data).get(
        f"/api/blocks/1/nearby?radius_m={radius}"
    )

    assert response.status_code == 200
    assert response.json["radius_m"] == radius
    assert (
        nearby_data.mongo["mrt_exits"].pipelines[0][0]["$geoNear"][
            "maxDistance"
        ]
        == radius
    )
    assert response.json["summary"]["mrt_exits"]["count"] == (
        0 if radius == 1 else 3
    )


def test_missing_school_coordinates_are_unavailable_not_zero(nearby_data):
    with nearby_data.session.begin() as session:
        session.delete(session.get(SchoolCoordinate, 1))
    response = client_for(nearby_data).get("/api/blocks/1/nearby")
    schools = response.json["summary"]["schools"]

    assert response.status_code == 200
    assert response.json["school_coordinate_coverage"] == {
        "total": 3,
        "mapped": 0,
        "unmapped": 3,
    }
    assert schools == {
        "status": "unavailable",
        "count": None,
        "nearest_distance_metres": None,
    }


def test_valid_block_without_coordinates_is_unavailable(db):
    response = client_for(db).get("/api/blocks/1/nearby")

    assert response.status_code == 200
    assert response.json["block"]["block_id"] == 1
    assert response.json["location"] is None
    assert response.json["school_coordinate_coverage"] is None
    assert response.json["amenities"] == []
    assert response.json["stations"] == []
    assert (
        response.json["accessibility"]["mrt_stations"]["status"]
        == "unavailable"
    )
    assert response.json["accessibility"]["mrt_stations"]["bands"] is None
    assert response.json["notices"]
    for summary in response.json["summary"].values():
        assert summary == {
            "status": "unavailable",
            "count": None,
            "nearest_distance_metres": None,
        }


def test_nonexistent_block_is_404_before_proximity_call(db):
    def unexpected(*_args):
        pytest.fail("No proximity query should run for a nonexistent block.")

    service = AnalysisService(Queries(db), SimpleNamespace(nearby=unexpected))
    response = create_app(service).test_client().get("/api/blocks/999/nearby")

    assert response.status_code == 404
    assert response.json["error"]["code"] == "block_not_found"


@pytest.mark.parametrize("collection", ["mrt_exits", "hawker_centres"])
def test_one_mongo_failure_keeps_other_results(nearby_data, collection):
    nearby_data.mongo[collection].unavailable = True
    response = client_for(nearby_data).get("/api/blocks/1/nearby")
    summary = response.json["summary"]

    assert response.status_code == 200
    assert summary["schools"]["status"] == "partial"
    assert summary[collection]["status"] == "unavailable"
    assert summary[collection]["count"] is None
    assert summary[collection]["nearest_distance_metres"] is None
    other = "hawker_centres" if collection == "mrt_exits" else "mrt_exits"
    assert summary[other]["status"] == "complete"
    if collection == "mrt_exits":
        assert summary["mrt_stations"]["status"] == "unavailable"
        assert summary["mrt_stations"]["count"] is None
    assert "mongo-secret" not in str(response.json)


@pytest.mark.parametrize("identifier", ["abc", "0", "-1", str(2**63)])
def test_invalid_block_id_is_400(identifier):
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get(f"/api/blocks/{identifier}/nearby")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


@pytest.mark.parametrize(
    "query",
    [
        "radius_m=0",
        "radius_m=20001",
        "radius_m=-1",
        "radius_m=1.5",
        "radius_m=NaN",
        "radius_m=",
        "radius_m=1000&radius_m=2000",
        "radius_metres=1000",
        "unknown=x",
    ],
)
def test_invalid_radius_or_parameter_is_400(query):
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get(f"/api/blocks/1/nearby?{query}")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


def test_postgres_error_is_safe(caplog):
    def fail(*_args):
        raise DatabaseUnavailable("PostgreSQL") from SQLAlchemyError(
            "password=hidden"
        )

    response = (
        create_app(SimpleNamespace(nearby_block=fail))
        .test_client()
        .get("/api/blocks/1/nearby")
    )

    assert response.status_code == 503
    assert response.json["error"]["code"] == "database_unavailable"
    assert "hidden" not in str(response.json)
    assert "hidden" not in caplog.text


def test_factory_reuses_resources_for_nearby_requests(monkeypatch, db):
    created = []
    with db.session.begin() as session:
        session.add(
            BlockCoordinate(
                block_id=1,
                latitude=1.3,
                longitude=103.8,
                status="matched",
                lookup_address="406 ANG MO KIO AVE 10",
            )
        )

    class TestDatabase:
        def __init__(self, _settings):
            self.session = db.session
            self.mongo = {
                "mrt_exits": Collection(),
                "hawker_centres": Collection(),
                "station_summary": Collection(),
            }
            self.close_count = 0
            created.append(self)

        def close(self):
            self.close_count += 1

    monkeypatch.setattr("hdbms.database.connections.Database", TestDatabase)
    app = create_app()
    assert created == []
    client = app.test_client()
    first = client.get("/api/blocks/1/nearby")
    second = client.get("/api/blocks/1/nearby?radius_m=2000")

    assert first.status_code == second.status_code == 200
    assert len(created) == 1
    assert created[0].close_count == 0
    assert len(created[0].mongo["mrt_exits"].pipelines) == 2

    app_ref = weakref.ref(app)
    del client, app
    gc.collect()

    assert app_ref() is None
    assert created[0].close_count == 1
