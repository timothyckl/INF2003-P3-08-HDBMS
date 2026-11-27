"""Filter option endpoint contracts."""

from types import SimpleNamespace

from sqlalchemy.exc import SQLAlchemyError

from hdbms.errors import DatabaseUnavailable
from hdbms.api import create_app
from hdbms.database.queries import Queries
from hdbms.services.analysis import AnalysisService


def test_filter_options_use_existing_service_and_omit_null_values():
    calls = []

    def choices():
        calls.append(True)
        return {
            "town": [None, "ANG MO KIO"],
            "flat_type": ["2 ROOM", "4 ROOM"],
            "flat_model": ["Improved"],
            "street_name": ["", "ANG MO KIO AVE 10"],
            "streets_by_town": {"ANG MO KIO": ["ANG MO KIO AVE 10"]},
        }

    response = (
        create_app(SimpleNamespace(choices=choices))
        .test_client()
        .get("/api/filter-options")
    )

    assert response.status_code == 200
    assert response.json == {
        "town": ["ANG MO KIO"],
        "flat_type": ["2 ROOM", "4 ROOM"],
        "flat_model": ["Improved"],
        "street_name": ["ANG MO KIO AVE 10"],
        "streets_by_town": {"ANG MO KIO": ["ANG MO KIO AVE 10"]},
    }
    assert calls == [True]


def test_filter_options_reject_query_parameters():
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get("/api/filter-options?town=ANG%20MO%20KIO")
    )
    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


def test_filter_options_work_without_mongo(db):
    analysis = AnalysisService(Queries(db), None)
    response = create_app(analysis).test_client().get("/api/filter-options")

    assert response.status_code == 200
    assert response.json["town"] == ["ANG MO KIO"]
    assert response.json["flat_type"] == []
    streets = response.json["streets_by_town"]
    assert set(streets) <= set(response.json["town"])
    assert {name for names in streets.values() for name in names} == set(
        response.json["street_name"]
    )


def test_filter_options_database_error_is_safe(caplog):
    def unavailable():
        raise DatabaseUnavailable("PostgreSQL") from SQLAlchemyError(
            "password=hidden"
        )

    response = (
        create_app(SimpleNamespace(choices=unavailable))
        .test_client()
        .get("/api/filter-options")
    )

    assert response.status_code == 503
    assert response.json["error"]["code"] == "database_unavailable"
    assert "hidden" not in str(response.json)
    assert "hidden" not in caplog.text
