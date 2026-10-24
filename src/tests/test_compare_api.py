"""Historical-sale comparison API contracts with isolated data."""

from types import SimpleNamespace
from unittest.mock import patch

import pytest
from pymongo.errors import ConnectionFailure
from sqlalchemy.exc import SQLAlchemyError

from hdbms.api import create_app
from hdbms.database.locations import LocationRepository
from hdbms.database.queries import Queries
from hdbms.database.records import RecordRepository
from hdbms.models.schema import (
    BlockCoordinate,
    PropertyInformation,
    School,
    SchoolCoordinate,
    SchoolLocation,
)
from hdbms.services.administration import AdministrationService
from hdbms.services.amenities import AmenityService
from hdbms.services.analysis import AnalysisService


def empty_nearby(_block_id, _radius):
    categories = (
        "schools",
        "mrt_exits",
        "mrt_stations",
        "hawker_centres",
    )
    return dict(
        location={"latitude": 1.3, "longitude": 103.8},
        amenities=[],
        stations=[],
        notices=[],
        collection_available={"hawker_centres": True, "mrt_exits": True},
        school_coordinates_available=True,
        school_coordinate_coverage={"total": 0, "mapped": 0, "unmapped": 0},
        summary={
            name: {
                "status": "complete",
                "count": 0,
                "nearest_distance_metres": None,
            }
            for name in categories
        },
    )


def test_comparison_preserves_order_sale_details_and_reuses_block_proximity(
    db, auth, signed_in, transaction
):
    admin = AdministrationService(RecordRepository(db), auth)
    identifiers = [admin.save("transactions", transaction) for _ in range(3)]
    other = admin.save("transactions", dict(transaction, block="407"))
    with db.session.begin() as session:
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
    calls = []

    def nearby(block_id, radius):
        calls.append((block_id, radius))
        return empty_nearby(block_id, radius)

    queries = Queries(db)
    selected = queries.selected
    selections = []

    def track_selected(ids):
        selections.append(ids)
        return selected(ids)

    analysis = AnalysisService(queries, SimpleNamespace(nearby=nearby))
    client = create_app(analysis).test_client()
    requested = [other, identifiers[2], identifiers[0], identifiers[1]]
    with patch.object(queries, "selected", side_effect=track_selected):
        response = client.get(
            "/api/compare?ids="
            + ",".join(str(identifier) for identifier in requested)
            + "&radius_m=5000"
        )

    assert response.status_code == 200
    assert response.json["radius_m"] == 5000
    assert response.json["distance_type"] == "geographical"
    assert [item["sale"]["resale_id"] for item in response.json["items"]] == (
        requested
    )
    assert selections == [requested]
    assert calls == [(2, 5000), (1, 5000)]
    assert response.json["items"][0]["property"] is None
    assert response.json["items"][1]["property"]["residential"] is False
    assert response.json["items"][1]["property"]["max_floor_lvl"] == 0
    for item in response.json["items"]:
        detail = client.get(f"/api/transactions/{item['sale']['resale_id']}")
        assert {key: item[key] for key in ("sale", "block", "property")} == (
            detail.json
        )
        assert item["proximity"]["summary"]["mrt_stations"]["count"] == 0


def test_missing_coordinates_keep_historical_sale(
    db, auth, signed_in, transaction
):
    identifier = AdministrationService(RecordRepository(db), auth).save(
        "transactions", transaction
    )
    analysis = AnalysisService(
        Queries(db), AmenityService(LocationRepository(db))
    )
    response = (
        create_app(analysis)
        .test_client()
        .get(f"/api/compare?ids={identifier}")
    )
    item = response.json["items"][0]

    assert response.status_code == 200
    assert response.json["radius_m"] == 1000
    assert item["sale"]["resale_id"] == identifier
    assert item["property"] is None
    assert item["proximity"]["location"] is None
    assert item["proximity"]["school_coordinate_coverage"] is None
    for summary in item["proximity"]["summary"].values():
        assert summary["status"] == "unavailable"
        assert summary["count"] is None


def test_one_mongo_outage_retains_other_proximity_data(
    db, auth, signed_in, transaction
):
    identifier = AdministrationService(RecordRepository(db), auth).save(
        "transactions", transaction
    )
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
                SchoolLocation(postal_code="123456", address="SCHOOL ROAD"),
                SchoolLocation(postal_code="123457", address="OTHER ROAD"),
            ]
        )
        session.flush()
        session.add_all(
            [
                School(school_name="MAPPED SCHOOL", location_id=1),
                School(school_name="UNMAPPED SCHOOL", location_id=2),
                SchoolCoordinate(
                    location_id=1,
                    latitude=1.3,
                    longitude=103.8,
                    status="matched",
                    lookup_address="SCHOOL ROAD",
                ),
            ]
        )

    class Collection:
        def __init__(self, unavailable=False):
            self.unavailable = unavailable

        def aggregate(self, _pipeline):
            if self.unavailable:
                raise ConnectionFailure("mongo-secret")
            return iter([])

    db.mongo = {
        "mrt_exits": Collection(unavailable=True),
        "hawker_centres": Collection(),
    }
    analysis = AnalysisService(
        Queries(db), AmenityService(LocationRepository(db))
    )
    response = (
        create_app(analysis)
        .test_client()
        .get(f"/api/compare?ids={identifier}")
    )
    proximity = response.json["items"][0]["proximity"]

    assert response.status_code == 200
    assert proximity["school_coordinate_coverage"] == {
        "total": 2,
        "mapped": 1,
        "unmapped": 1,
    }
    assert proximity["summary"]["schools"]["status"] == "partial"
    assert proximity["summary"]["mrt_exits"]["status"] == "unavailable"
    assert proximity["summary"]["mrt_exits"]["count"] is None
    assert proximity["summary"]["mrt_stations"]["count"] is None
    assert proximity["summary"]["hawker_centres"]["status"] == "complete"
    assert proximity["summary"]["hawker_centres"]["count"] == 0
    assert "mongo-secret" not in str(response.json)


def test_missing_selected_sale_returns_no_partial_comparison(
    db, auth, signed_in, transaction
):
    identifier = AdministrationService(RecordRepository(db), auth).save(
        "transactions", transaction
    )

    def unexpected(*_args):
        pytest.fail("No proximity query should run for a missing selection.")

    analysis = AnalysisService(Queries(db), SimpleNamespace(nearby=unexpected))
    response = (
        create_app(analysis)
        .test_client()
        .get(f"/api/compare?ids={identifier},999")
    )

    assert response.status_code == 404
    assert response.json["error"]["code"] == "sale_not_found"
    assert "items" not in response.json


@pytest.mark.parametrize(
    "query",
    [
        "",
        "ids=",
        "ids=abc",
        "ids=0",
        "ids=-1",
        f"ids={2**63}",
        "ids=1,1",
        "ids=1,,2",
        "ids=1,2,3,4,5",
        "ids=1&ids=2",
        "ids=1&radius_m=0",
        "ids=1&radius_m=20001",
        "ids=1&radius_m=NaN",
        "ids=1&radius_m=1.5",
        "ids=1&radius_m=1000&radius_m=2000",
        "ids=1&unknown=x",
    ],
)
def test_invalid_comparison_request_is_400(query):
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get(f"/api/compare?{query}")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


def test_postgres_error_is_safe(caplog):
    def fail(*_args):
        raise SQLAlchemyError("password=hidden")

    response = (
        create_app(SimpleNamespace(compare_selected=fail))
        .test_client()
        .get("/api/compare?ids=1")
    )

    assert response.status_code == 503
    assert response.json["error"]["code"] == "database_unavailable"
    assert "hidden" not in str(response.json)
    assert "hidden" not in caplog.text


def test_default_comparison_result_retains_streamlit_shape(
    db, auth, signed_in, transaction
):
    identifier = AdministrationService(RecordRepository(db), auth).save(
        "transactions", transaction
    )
    analysis = AnalysisService(
        Queries(db), SimpleNamespace(nearby=empty_nearby)
    )
    result = analysis.compare(analysis.selected([identifier]))[0]

    assert "nearby" not in result
    assert result["schools_within_radius"] == 0
    assert result["stations_within_radius"] == 0
    assert result["nearest_station_within_radius_m"] is None
