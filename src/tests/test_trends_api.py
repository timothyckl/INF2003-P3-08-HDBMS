"""Monthly and town resale trend API contracts."""

from types import SimpleNamespace

import pytest
from sqlalchemy.exc import SQLAlchemyError

from hdbms.errors import DatabaseUnavailable
from hdbms.api import create_app
from hdbms.models.records import SearchFilters
from hdbms.services.analysis import AnalysisService


def test_default_month_group_and_search_filters_are_forwarded():
    calls = []
    rows = [
        {
            "month": "2017-01",
            "transactions": 2,
            "mean_price": 250000.0,
            "median_price": 250000.0,
            "mean_price_per_sqm": 5000.0,
        }
    ]

    def summaries(filters, by):
        calls.append((filters, by))
        return rows

    analysis = AnalysisService(SimpleNamespace(summaries=summaries), None)
    response = (
        create_app(analysis)
        .test_client()
        .get(
            "/api/trends?flat_type=4%20ROOM&lease_min_months=600"
            "&completed_from=1990&residential=false"
        )
    )

    assert response.status_code == 200
    assert response.json == {"by": "month", "items": rows}
    assert calls == [
        (
            SearchFilters(
                flat_type="4 ROOM",
                lease_min=600,
                completed_from=1990,
                residential=False,
            ),
            "month",
        )
    ]


def test_town_group_retains_null_town_and_numeric_json_types():
    rows = [
        {
            "town": "ANG MO KIO",
            "transactions": 2,
            "mean_price": 250000.0,
            "median_price": 250000.0,
            "mean_price_per_sqm": 5000.0,
        },
        {
            "town": None,
            "transactions": 1,
            "mean_price": 200000.0,
            "median_price": 200000.0,
            "mean_price_per_sqm": 4500.0,
        },
    ]
    calls = []

    def summaries(filters, by):
        calls.append((filters, by))
        return rows

    analysis = AnalysisService(SimpleNamespace(summaries=summaries), None)
    response = (
        create_app(analysis)
        .test_client()
        .get("/api/trends?by=town&month_from=2017-01&month_to=2017-12")
    )

    assert response.status_code == 200
    assert response.json["by"] == "town"
    assert response.json["items"] == rows
    assert response.json["items"][1]["town"] is None
    assert sum(item["transactions"] for item in response.json["items"]) == 3
    for item in response.json["items"]:
        assert type(item["transactions"]) is int
        for measure in (
            "mean_price",
            "median_price",
            "mean_price_per_sqm",
        ):
            assert type(item[measure]) is float
    assert calls == [
        (SearchFilters(month_from="2017-01", month_to="2017-12"), "town")
    ]


def test_no_matching_sales_returns_empty_items():
    analysis = AnalysisService(
        SimpleNamespace(summaries=lambda *_args, **_kwargs: []), None
    )
    response = (
        create_app(analysis)
        .test_client()
        .get("/api/trends?town=NO%20SUCH%20TOWN")
    )

    assert response.status_code == 200
    assert response.json == {"by": "month", "items": []}


@pytest.mark.parametrize(
    "query",
    [
        "by=year",
        "by=",
        "by=month&by=town",
        "unknown=x",
        "town=A&town=B",
        "month_from=2017-13",
        "residential=yes",
        "lease_min_months=1.5",
        "completed_from=-1",
        "price_min=NaN",
        "page=1",
        "page_size=50",
        "q=green%20secondary",
    ],
)
def test_invalid_parameters_are_400(query):
    response = (
        create_app(SimpleNamespace()).test_client().get(f"/api/trends?{query}")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


def test_inconsistent_filter_bounds_are_422():
    analysis = AnalysisService(
        SimpleNamespace(summaries=lambda *_args, **_kwargs: []), None
    )
    response = (
        create_app(analysis)
        .test_client()
        .get("/api/trends?month_from=2026-10&month_to=2026-01")
    )

    assert response.status_code == 422
    assert response.json["error"]["code"] == "invalid_filter"


def test_postgresql_failure_has_safe_response(caplog):
    def fail(*_args, **_kwargs):
        raise DatabaseUnavailable("PostgreSQL") from SQLAlchemyError(
            "password=hidden"
        )

    response = (
        create_app(SimpleNamespace(summaries=fail))
        .test_client()
        .get("/api/trends")
    )

    assert response.status_code == 503
    assert response.json["error"]["code"] == "database_unavailable"
    assert "hidden" not in str(response.json)
    assert "hidden" not in caplog.text
