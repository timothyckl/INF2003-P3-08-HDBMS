"""Flask transaction-search contract tests with isolated data."""

import gc
import weakref
from types import SimpleNamespace

import pytest
from sqlalchemy.exc import SQLAlchemyError

from hdbms.errors import DatabaseUnavailable
from hdbms.api import create_app
from hdbms.database.queries import Queries
from hdbms.database.records import RecordRepository
from hdbms.models.schema import PropertyInformation
from hdbms.services.administration import AdministrationService
from hdbms.services.analysis import AnalysisService


def recording_service(seen):
    """A service stub that records the filters it is given."""
    return SimpleNamespace(
        search_page=lambda filters, page, page_size, *_: seen.append(filters)
        or dict(total=0, items=[], place=None, best_match_available=False)
    )


def test_factory_is_lazy_and_accepts_injected_service(monkeypatch):
    def unexpected_database(_settings):
        raise AssertionError("The factory should not open a database.")

    monkeypatch.setattr(
        "hdbms.database.connections.Database", unexpected_database
    )
    app = create_app()
    assert app.test_client().get("/api/missing").status_code == 404

    seen = []
    response = (
        create_app(recording_service(seen))
        .test_client()
        .get(
            "/api/transactions?flat_type=4%20ROOM&lease_min_months=600"
            "&residential=false&page=2&page_size=25"
        )
    )

    assert response.status_code == 200
    assert response.json == {
        "items": [],
        "total": 0,
        "page": 2,
        "page_size": 25,
        "place": None,
        "best_match_available": False,
    }
    assert seen[0].flat_type == "4 ROOM"
    assert seen[0].lease_min == 600
    assert seen[0].residential is False


def test_explicit_filter_types_are_forwarded():
    seen = []
    response = (
        create_app(recording_service(seen))
        .test_client()
        .get(
            "/api/transactions?month_from=2025-01&month_to=2025-12"
            "&price_min=100000.50&area_max=120.5&storey_min=5"
            "&residential=true"
        )
    )

    assert response.status_code == 200
    assert seen[0].month_from == "2025-01"
    assert seen[0].month_to == "2025-12"
    assert seen[0].price_min == 100000.5
    assert seen[0].area_max == 120.5
    assert seen[0].storey_min == 5
    assert seen[0].residential is True


def test_search_paginates_and_retains_missing_property(
    db, auth, signed_in, transaction
):
    admin = AdministrationService(RecordRepository(db), auth)
    older = admin.save("transactions", transaction)
    same_month = admin.save("transactions", transaction)
    newest = admin.save(
        "transactions",
        dict(transaction, month="2018-01", remaining_lease="40 years"),
    )
    client = create_app(AnalysisService(Queries(db), None)).test_client()

    first = client.get("/api/transactions?page_size=2")
    second = client.get("/api/transactions?page=2&page_size=2")
    filtered = client.get("/api/transactions?lease_min_months=600")
    beyond = client.get("/api/transactions?page=3&page_size=2")

    assert (
        first.status_code == second.status_code == filtered.status_code == 200
    )
    assert first.json["total"] == second.json["total"] == 3
    assert [item["resale_id"] for item in first.json["items"]] == [
        newest,
        same_month,
    ]
    assert [item["resale_id"] for item in second.json["items"]] == [older]
    assert filtered.json["total"] == 2
    assert all(
        item["property_information_available"] is False
        and item["year_completed"] is None
        for item in first.json["items"] + second.json["items"]
    )
    assert beyond.json == {
        "best_match_available": False,
        "items": [],
        "total": 3,
        "page": 3,
        "page_size": 2,
        "place": None,
    }


def test_sale_detail_distinguishes_identical_transactions_and_missing_property(
    db, auth, signed_in, transaction
):
    admin = AdministrationService(RecordRepository(db), auth)
    first = admin.save("transactions", transaction)
    second = admin.save("transactions", transaction)
    client = create_app(AnalysisService(Queries(db), None)).test_client()

    first_response = client.get(f"/api/transactions/{first}")
    second_response = client.get(f"/api/transactions/{second}")

    assert first_response.status_code == second_response.status_code == 200
    assert first_response.json["sale"]["resale_id"] == first
    assert second_response.json["sale"]["resale_id"] == second
    assert first_response.json["sale"]["resale_price"] == 232000
    assert first_response.json["sale"]["storey_lower"] == 10
    assert first_response.json["block"] == {
        "block_id": 1,
        "blk_no": "406",
        "street_name": "ANG MO KIO AVE 10",
        "town": "ANG MO KIO",
    }
    assert first_response.json["property"] is None


def test_sale_detail_uses_property_identity_not_false_fields(
    db, auth, signed_in, transaction
):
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
    identifier = AdministrationService(RecordRepository(db), auth).save(
        "transactions", transaction
    )
    response = (
        create_app(AnalysisService(Queries(db), None))
        .test_client()
        .get(f"/api/transactions/{identifier}")
    )

    assert response.status_code == 200
    assert response.json["property"] is not None
    assert response.json["property"]["max_floor_lvl"] == 0
    assert response.json["property"]["residential"] is False


def test_block_sales_scope_filters_pagination_and_ordinary_search(
    db, auth, signed_in, transaction
):
    admin = AdministrationService(RecordRepository(db), auth)
    older = admin.save("transactions", transaction)
    same_month = admin.save("transactions", transaction)
    newest = admin.save(
        "transactions", dict(transaction, month="2018-01", flat_type="4 ROOM")
    )
    admin.save("transactions", dict(transaction, block="407"))
    client = create_app(AnalysisService(Queries(db), None)).test_client()

    first = client.get("/api/blocks/1/sales?page_size=2")
    second = client.get("/api/blocks/1/sales?page=2&page_size=2")
    filtered = client.get("/api/blocks/1/sales?flat_type=4%20ROOM")
    no_match = client.get("/api/blocks/1/sales?flat_type=EXECUTIVE")
    all_sales = client.get("/api/blocks/1/sales?scope=all")
    beyond = client.get("/api/blocks/1/sales?page=3&page_size=2")
    ordinary = client.get("/api/transactions?page_size=10")

    assert (
        first.status_code == second.status_code == filtered.status_code == 200
    )
    assert first.json["scope"] == "matching"
    assert first.json["block"]["block_id"] == 1
    assert first.json["total"] == second.json["total"] == 3
    assert [item["resale_id"] for item in first.json["items"]] == [
        newest,
        same_month,
    ]
    assert [item["resale_id"] for item in second.json["items"]] == [older]
    assert filtered.json["total"] == 1
    assert filtered.json["items"][0]["resale_id"] == newest
    assert no_match.status_code == 200
    assert no_match.json["total"] == 0
    assert no_match.json["items"] == []
    assert all_sales.json["scope"] == "all"
    assert all_sales.json["total"] == 3
    assert beyond.json["items"] == []
    assert beyond.json["total"] == 3
    assert ordinary.json["total"] == 4


def test_existing_block_with_no_sales_is_not_not_found(db):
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
    client = create_app(AnalysisService(Queries(db), None)).test_client()
    matching = client.get("/api/blocks/1/sales")
    all_sales = client.get("/api/blocks/1/sales?scope=all")

    assert matching.status_code == all_sales.status_code == 200
    assert matching.json["block"]["blk_no"] == "406"
    assert matching.json["items"] == all_sales.json["items"] == []
    assert matching.json["total"] == all_sales.json["total"] == 0


@pytest.mark.parametrize("identifier", ["abc", "0", "-1", str(2**63)])
@pytest.mark.parametrize("path", ["transactions", "blocks"])
def test_invalid_sale_and_block_ids_return_400(path, identifier):
    suffix = "" if path == "transactions" else "/sales"
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get(f"/api/{path}/{identifier}{suffix}")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


def test_nonexistent_sale_and_block_have_distinct_404_errors(db):
    client = create_app(AnalysisService(Queries(db), None)).test_client()
    sale = client.get("/api/transactions/999")
    block = client.get("/api/blocks/999/sales")

    assert sale.status_code == block.status_code == 404
    assert sale.json["error"]["code"] == "sale_not_found"
    assert block.json["error"]["code"] == "block_not_found"


@pytest.mark.parametrize(
    "query",
    [
        "scope=all&flat_type=4%20ROOM",
        "scope=other",
        "scope=all&scope=matching",
        "page=0",
        "page_size=201",
    ],
)
def test_block_sales_rejects_invalid_scope_and_pagination(query):
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get(f"/api/blocks/1/sales?{query}")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


@pytest.mark.parametrize("path", ["transactions/1", "blocks/1/sales"])
def test_detail_and_block_sales_hide_database_errors(path, caplog):
    def fail(*_args):
        raise DatabaseUnavailable("PostgreSQL") from SQLAlchemyError(
            "password=hidden-value"
        )

    service = SimpleNamespace(selected=fail, block_sales=fail)
    response = create_app(service).test_client().get(f"/api/{path}")

    assert response.status_code == 503
    assert response.json["error"]["code"] == "database_unavailable"
    assert "hidden-value" not in str(response.json)
    assert "hidden-value" not in caplog.text


def test_search_does_not_access_mongo_when_it_is_unavailable(
    monkeypatch, db, auth, signed_in, transaction
):
    identifier = AdministrationService(RecordRepository(db), auth).save(
        "transactions", transaction
    )

    created = []

    class PostgresOnlyDatabase:
        def __init__(self):
            self.session = db.session
            self.close_count = 0
            created.append(self)

        @property
        def mongo(self):
            raise AssertionError(
                "Past-sale endpoints must not access MongoDB."
            )

        def close(self):
            self.close_count += 1

    monkeypatch.setattr(
        "hdbms.database.connections.Database",
        lambda _settings: PostgresOnlyDatabase(),
    )
    app = create_app()
    client = app.test_client()
    response = client.get("/api/transactions")
    again = client.get("/api/transactions?page_size=1")
    detail = client.get(f"/api/transactions/{identifier}")
    sales = client.get("/api/blocks/1/sales")

    assert response.status_code == 200
    assert again.status_code == 200
    assert detail.status_code == 200
    assert sales.status_code == 200
    assert sales.json["total"] == 1
    assert response.json["total"] == 1
    assert len(created) == 1
    assert created[0].close_count == 0

    app_ref = weakref.ref(app)
    del client, app
    gc.collect()

    assert app_ref() is None
    assert created[0].close_count == 1


@pytest.mark.parametrize(
    "query",
    [
        "unknown=value",
        "town=ANG%20MO%20KIO&town=BEDOK",
        "page=0",
        "page_size=201",
        "page=" + "9" * 5000,
        "lease_min_months=-1",
        "price_min=NaN",
        "price_min=Infinity",
        "price_min=1e309",
        "price_min=1e-9999",
        "residential=yes",
        "month_from=2026-13",
    ],
)
def test_malformed_parameters_are_rejected_before_service(query):
    service = SimpleNamespace(
        search_page=lambda *_: pytest.fail(
            "Invalid input reached the service."
        ),
    )
    response = (
        create_app(service).test_client().get(f"/api/transactions?{query}")
    )
    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


def test_reversed_filter_bounds_return_safe_validation_error():
    client = create_app(AnalysisService(None, None)).test_client()
    response = client.get(
        "/api/transactions?month_from=2026-10&month_to=2026-01"
    )
    assert response.status_code == 422
    assert response.json == {
        "error": {
            "code": "invalid_filter",
            "message": "Minimum values must not exceed maximum values.",
        }
    }


def test_database_failure_has_no_sensitive_details(caplog):
    def fail(*_):
        raise DatabaseUnavailable("PostgreSQL") from SQLAlchemyError(
            "password=hidden-value"
        )

    client = create_app(SimpleNamespace(search_page=fail)).test_client()
    response = client.get("/api/transactions")
    assert response.status_code == 503
    assert response.json["error"]["code"] == "database_unavailable"
    assert "hidden-value" not in str(response.json)
    assert "hidden-value" not in caplog.text
