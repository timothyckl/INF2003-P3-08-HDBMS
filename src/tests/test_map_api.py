"""Map endpoint contracts with isolated PostgreSQL and MongoDB fixtures."""

from types import SimpleNamespace

import pytest
from pymongo.errors import ConnectionFailure
from sqlalchemy.exc import SQLAlchemyError

from hdbms.errors import DatabaseUnavailable
from hdbms.api import create_app
from hdbms.database.locations import LocationRepository
from hdbms.database.queries import Queries
from hdbms.database.records import RecordRepository
from hdbms.models.schema import (
    BlockCoordinate,
    HdbBlock,
    PropertyInformation,
    School,
    SchoolCoordinate,
    SchoolLocation,
)
from hdbms.services.administration import AdministrationService
from hdbms.services.analysis import AnalysisService


class Collection:
    def __init__(self, documents=(), unavailable=False):
        self.documents = documents
        self.unavailable = unavailable

    def find(self, _filter, _projection):
        if self.unavailable:
            raise ConnectionFailure("mongo-secret")
        return self

    def sort(self, _field, _direction):
        return iter(sorted(self.documents, key=lambda doc: doc["source_id"]))


@pytest.fixture
def map_data(db, auth, signed_in, transaction):
    with db.session.begin() as session:
        session.add_all(
            [
                HdbBlock(street_id=1, blk_no="407"),
                HdbBlock(street_id=1, blk_no="408"),
            ]
        )
        session.flush()
        session.add_all(
            [
                BlockCoordinate(
                    block_id=1,
                    latitude=1.3,
                    longitude=103.8,
                    status="matched",
                    lookup_address="406 ANG MO KIO AVE 10",
                ),
                BlockCoordinate(
                    block_id=3,
                    latitude=1.31,
                    longitude=103.81,
                    status="matched",
                    lookup_address="408 ANG MO KIO AVE 10",
                ),
                SchoolLocation(postal_code="123456", address="SCHOOL ROAD"),
                SchoolLocation(postal_code="123457", address="OTHER ROAD"),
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
                    latitude=1.32,
                    longitude=103.82,
                    status="matched",
                    lookup_address="SCHOOL ROAD",
                ),
            ]
        )
    admin = AdministrationService(RecordRepository(db), auth)
    for block, flat_type in (
        ("406", "2 ROOM"),
        ("406", "2 ROOM"),
        ("407", "2 ROOM"),
        ("406", "4 ROOM"),
    ):
        admin.save(
            "transactions",
            dict(transaction, block=block, flat_type=flat_type),
        )
    db.mongo = {
        "mrt_exits": Collection(
            [
                {
                    "source_id": identifier,
                    "geometry": {"coordinates": [103.83, 1.33]},
                    "properties": {
                        "STATION_NA": "TEST STATION",
                        "EXIT_CODE": f"Exit {identifier}",
                    },
                }
                for identifier in (12, 11)
            ]
        ),
        "hawker_centres": Collection(
            [
                {
                    "source_id": 20,
                    "geometry": {"coordinates": [103.84, 1.34]},
                    "properties": {"NAME": "TEST HAWKER"},
                }
            ]
        ),
    }
    return db


def client_for(db):
    return create_app(
        AnalysisService(Queries(db), None, LocationRepository(db))
    ).test_client()


def test_matching_map_groups_all_filtered_sales_and_matches_search(map_data):
    client = client_for(map_data)
    query = "flat_type=2%20ROOM"
    response = client.get(f"/api/map/points?{query}")
    search = client.get(f"/api/transactions?{query}&page_size=1")
    data = response.json
    blocks = data["layers"]["hdb_blocks"]["geojson"]["features"]

    assert response.status_code == search.status_code == 200
    assert data["scope"] == "matching"
    assert data["coverage"]["transactions"] == {
        "total": search.json["total"],
        "mapped": 2,
        "unmapped": 1,
    }
    assert data["coverage"]["hdb_blocks"] == {
        "total": 2,
        "mapped": 1,
        "unmapped": 1,
    }
    assert len(blocks) == 1
    assert blocks[0]["properties"]["block_id"] == 1
    assert blocks[0]["properties"]["transactions_in_scope"] == 2
    assert blocks[0]["geometry"]["coordinates"] == [103.8, 1.3]
    assert data["layers"]["hdb_blocks"]["status"] == "partial"
    assert any(
        "1 HDB block cannot appear on the map" in note
        and "Their 1 past sale" in note
        and "remain available in Explore search" in note
        for note in data["notices"]
    )


@pytest.mark.parametrize("query", ["residential=false", "completed_from=2000"])
def test_property_filters_match_search_without_losing_unfiltered_sales(
    map_data, query
):
    with map_data.session.begin() as session:
        session.add(
            PropertyInformation(
                block_id=1,
                max_floor_lvl=0,
                year_completed=2000,
                residential=False,
                commercial=False,
                market_hawker=False,
                miscellaneous=False,
                multistorey_carpark=False,
                precinct_pavilion=False,
            )
        )
    client = client_for(map_data)
    filtered_map = client.get(f"/api/map/points?{query}")
    filtered_search = client.get(f"/api/transactions?{query}")
    unfiltered_map = client.get("/api/map/points")

    assert filtered_map.status_code == filtered_search.status_code == 200
    assert filtered_map.json["coverage"]["transactions"]["total"] == 3
    assert filtered_search.json["total"] == 3
    assert filtered_map.json["coverage"]["hdb_blocks"]["total"] == 1
    assert unfiltered_map.json["coverage"]["transactions"]["total"] == 4


def test_no_matching_sales_keeps_available_amenity_layers(map_data):
    response = client_for(map_data).get("/api/map/points?flat_type=EXECUTIVE")
    data = response.json

    assert response.status_code == 200
    assert data["coverage"]["hdb_blocks"]["total"] == 0
    assert data["coverage"]["transactions"]["total"] == 0
    assert data["layers"]["hdb_blocks"]["geojson"]["features"] == []
    assert len(data["layers"]["schools"]["geojson"]["features"]) == 2


def test_all_map_includes_zero_sale_block_and_distinct_sources(map_data):
    response = client_for(map_data).get("/api/map/points?scope=all")
    data = response.json
    layers = data["layers"]
    blocks = layers["hdb_blocks"]["geojson"]["features"]
    schools = layers["schools"]["geojson"]["features"]
    exits = layers["mrt_exits"]["geojson"]["features"]
    hawkers = layers["hawker_centres"]["geojson"]["features"]

    assert response.status_code == 200
    assert data["coverage"]["hdb_blocks"] == {
        "total": 3,
        "mapped": 2,
        "unmapped": 1,
    }
    assert data["coverage"]["transactions"] == {
        "total": 4,
        "mapped": 3,
        "unmapped": 1,
    }
    assert [item["properties"]["block_id"] for item in blocks] == [1, 3]
    assert blocks[1]["properties"]["transactions_in_scope"] == 0
    assert data["coverage"]["schools"] == {
        "total": 3,
        "mapped": 2,
        "unmapped": 1,
    }
    assert layers["schools"]["status"] == "partial"
    assert {item["properties"]["school_id"] for item in schools} == {1, 2}
    assert schools[0]["geometry"] == schools[1]["geometry"]
    assert [item["properties"]["source_id"] for item in exits] == [11, 12]
    assert all(
        item["properties"]["station_name"] == "TEST STATION" for item in exits
    )
    assert exits[0]["geometry"]["coordinates"] == [103.83, 1.33]
    assert hawkers[0]["properties"]["source_id"] == 20
    assert hawkers[0]["geometry"]["coordinates"] == [103.84, 1.34]


def test_one_mongo_failure_preserves_other_layers(map_data):
    map_data.mongo["mrt_exits"] = Collection(unavailable=True)
    response = client_for(map_data).get("/api/map/points")
    layers = response.json["layers"]

    assert response.status_code == 200
    assert layers["mrt_exits"]["status"] == "unavailable"
    assert layers["mrt_exits"]["geojson"]["features"] == []
    assert layers["hawker_centres"]["status"] == "complete"
    assert len(layers["hawker_centres"]["geojson"]["features"]) == 1
    assert len(layers["hdb_blocks"]["geojson"]["features"]) == 1
    assert "mongo-secret" not in str(response.json)


def test_empty_mongo_collection_is_available(map_data):
    map_data.mongo["hawker_centres"] = Collection()
    response = client_for(map_data).get("/api/map/points")
    hawkers = response.json["layers"]["hawker_centres"]

    assert response.status_code == 200
    assert hawkers["status"] == "complete"
    assert hawkers["geojson"]["features"] == []


@pytest.mark.parametrize(
    "query",
    [
        "scope=all&flat_type=2%20ROOM",
        "scope=other",
        "scope=all&scope=matching",
        "page=1",
        "page_size=50",
        "radius=1000",
        "month_from=2026-13",
    ],
)
def test_map_rejects_invalid_parameters_before_service(query):
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get(f"/api/map/points?{query}")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


def test_map_rejects_reversed_filter_bounds(map_data):
    response = client_for(map_data).get(
        "/api/map/points?month_from=2025-01&month_to=2024-01"
    )

    assert response.status_code == 422
    assert response.json["error"]["code"] == "invalid_filter"


def test_map_hides_postgres_errors(caplog):
    def fail(*_args):
        raise DatabaseUnavailable("PostgreSQL") from SQLAlchemyError(
            "password=hidden"
        )

    response = (
        create_app(SimpleNamespace(map_points=fail))
        .test_client()
        .get("/api/map/points")
    )

    assert response.status_code == 503
    assert response.json["error"]["code"] == "database_unavailable"
    assert "hidden" not in str(response.json)
    assert "hidden" not in caplog.text
