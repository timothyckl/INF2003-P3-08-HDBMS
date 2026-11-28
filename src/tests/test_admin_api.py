"""Administrator HTTP contracts over isolated in-memory records."""

from types import SimpleNamespace

import pytest
from pymongo.errors import ConnectionFailure, DuplicateKeyError
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from hdbms.api import create_app
from hdbms.database.connections import translate_errors
from hdbms.database.records import RecordRepository
from hdbms.services.source_data import example_record

from conftest import RecordingMongo


@pytest.fixture
def app(db):
    return create_app(
        admin_repository=RecordRepository(db),
        admin_credentials=("admin", "test-password-long"),
        secret_key="isolated-test-secret",
    )


def sign_in(client):
    token = client.get("/api/admin/session").json["csrf_token"]
    response = client.post(
        "/api/admin/login",
        json={"username": "admin", "password": "test-password-long"},
        headers={"X-CSRF-Token": token},
    )
    assert response.status_code == 200
    return response.json["csrf_token"]


def test_login_session_and_csrf_are_per_browser(app, transaction):
    first = app.test_client()
    second = app.test_client()
    assert first.get("/api/admin/records/transactions").status_code == 401
    assert first.post("/api/admin/login", json={}).status_code == 403
    status = first.get("/api/admin/session")
    token = status.json["csrf_token"]
    assert "HttpOnly" in status.headers["Set-Cookie"]
    assert "SameSite=Lax" in status.headers["Set-Cookie"]
    rejected = first.post(
        "/api/admin/login",
        json={"username": "admin", "password": "wrong"},
        headers={"X-CSRF-Token": token},
    )
    assert rejected.status_code == 401
    assert "test-password-long" not in rejected.get_data(as_text=True)
    current = sign_in(first)
    assert current != token
    assert second.get("/api/admin/session").json["authenticated"] is False
    assert second.get("/api/admin/records/transactions").status_code == 401
    assert (
        first.post(
            "/api/admin/records/transactions", json=transaction
        ).status_code
        == 403
    )
    assert (
        first.post(
            "/api/admin/records/transactions",
            json=transaction,
            headers={"X-CSRF-Token": token},
        ).status_code
        == 403
    )
    assert (
        first.post(
            "/api/admin/records/transactions",
            json=transaction,
            headers={"X-CSRF-Token": current},
        ).status_code
        == 201
    )
    assert first.post("/api/admin/logout").status_code == 403
    assert (
        first.post(
            "/api/admin/logout", headers={"X-CSRF-Token": current}
        ).status_code
        == 200
    )
    assert first.get("/api/admin/records/transactions").status_code == 401


def test_transaction_crud_browse_and_validation(app, transaction):
    client = app.test_client()
    token = sign_in(client)
    path = "/api/admin/records/transactions"
    assert client.get(f"{path}/template").status_code == 200
    for _ in range(2):
        response = client.post(
            path, json=transaction, headers={"X-CSRF-Token": token}
        )
        assert response.status_code == 201
    first = client.get(f"{path}?q=406+ANG+MO+KIO&page_size=1").json
    assert first["has_more"] is True and len(first["items"]) == 1
    identifier = first["items"][0]["id"]
    assert (
        client.get(f"{path}/{identifier}").json["record"]["resale_price"]
        == "232000.00"
    )
    changed = dict(transaction, resale_price="250000")
    assert (
        client.put(
            f"{path}/{identifier}",
            json=changed,
            headers={"X-CSRF-Token": token},
        ).status_code
        == 200
    )
    assert (
        client.get(f"{path}/{identifier}").json["record"]["resale_price"]
        == "250000.00"
    )
    invalid = dict(transaction, town="WRONG TOWN")
    response = client.put(
        f"{path}/{identifier}", json=invalid, headers={"X-CSRF-Token": token}
    )
    assert response.status_code == 422
    assert (
        client.get(f"{path}/{identifier}").json["record"]["town"]
        == "ANG MO KIO"
    )
    assert (
        client.delete(
            f"{path}/{identifier}", json={}, headers={"X-CSRF-Token": token}
        ).status_code
        == 400
    )
    assert (
        client.delete(
            f"{path}/{identifier}",
            json={"confirmed": True},
            headers={"X-CSRF-Token": token},
        ).status_code
        == 200
    )
    assert client.get(f"{path}/{identifier}").status_code == 404
    assert client.get(f"{path}?page_size=1&page=2").json["has_more"] is False


def test_property_and_school_crud_use_existing_validation(app, school):
    client = app.test_client()
    token = sign_in(client)
    headers = {"X-CSRF-Token": token}
    property_record = example_record("properties")
    property_record.update(
        blk_no="406", street="ANG MO KIO AVE 10", bldg_contract_town="AMK"
    )
    for kind, record in (("properties", property_record), ("schools", school)):
        path = f"/api/admin/records/{kind}"
        created = client.post(path, json=record, headers=headers)
        assert created.status_code == 201
        identifier = created.json["id"]
        assert client.get(f"{path}/{identifier}").status_code == 200
        assert client.get(path).json["items"][0]["id"] == identifier
        assert (
            client.put(
                f"{path}/{identifier}", json=record, headers=headers
            ).status_code
            == 200
        )
        assert (
            client.delete(
                f"{path}/{identifier}",
                json={"confirmed": True},
                headers=headers,
            ).status_code
            == 200
        )
        assert client.get(f"{path}/{identifier}").status_code == 404


@pytest.mark.parametrize(
    "suffix",
    [
        "transactions/0",
        "transactions/-1",
        "transactions/999999999999999999999",
        "transactions/abc",
        "unknown/1",
    ],
)
def test_invalid_ids_and_kinds_do_not_reach_records(app, suffix):
    client = app.test_client()
    sign_in(client)
    assert client.get(f"/api/admin/records/{suffix}").status_code == 400


@pytest.mark.parametrize(
    "query",
    [
        "?page=0",
        "?page_size=201",
        "?page=1&page=2",
        "?unknown=x",
        "?sort=cheapest",
        "?sort=newest",
        "?order=down",
        "?month_from=Jan%202021",
        "?price_min=",
    ],
)
def test_browse_rejects_bad_query(app, query):
    client = app.test_client()
    sign_in(client)
    assert (
        client.get(f"/api/admin/records/transactions{query}").status_code
        == 400
    )


@pytest.mark.parametrize(
    "query", ["?sort=month", "?order=desc", "?town=ANG%20MO%20KIO"]
)
def test_only_transactions_accept_filters_and_sorts(app, query):
    client = app.test_client()
    sign_in(client)
    assert client.get(f"/api/admin/records/schools{query}").status_code == 400


def test_transactions_filter_search_and_sort(app, transaction):
    client = app.test_client()
    headers = {"X-CSRF-Token": sign_in(client)}
    path = "/api/admin/records/transactions"
    for month, price in (("2017-01", "232000"), ("2021-06", "300000")):
        record = dict(transaction, month=month, resale_price=price)
        response = client.post(path, json=record, headers=headers)
        assert response.status_code == 201
    ids = [row["id"] for row in client.get(path).json["items"]]

    def found(query):
        return [
            row["id"] for row in client.get(f"{path}?{query}").json["items"]
        ]

    assert found("sort=price&order=desc") == ids[::-1]
    assert found("sort=month") == ids
    assert found("order=desc") == ids[::-1]
    assert found("q=Ang+Mo+Kio+Avenue+10&price_min=250000") == ids[1:]
    assert found("q=Jun+2021&town=ANG%20MO%20KIO") == ids[1:]
    assert found("q=232%2C000&sort=month&order=desc") == ids[:1]
    assert found(f"q=%23{ids[1]}") == ids[1:]
    assert found(f"q=Sale+%23{ids[1]}+Jun+2021") == ids[1:]
    assert found(f"q=%23{ids[1]}+Jan+2017") == []
    too_large = client.get(f"{path}?q=%23" + "9" * 20)
    assert too_large.status_code == 422
    reversed_months = client.get(f"{path}?month_from=2021-06&month_to=2017-01")
    assert reversed_months.status_code == 422
    assert reversed_months.json["error"]["message"] == (
        "Minimum values must not exceed maximum values."
    )


def test_safe_database_and_conflict_errors(app):
    client = app.test_client()
    sign_in(client)
    for error, expected in (
        (SQLAlchemyError("password=hidden"), 503),
        (ConnectionFailure("password=hidden"), 503),
        (DuplicateKeyError("password=hidden"), 409),
        (IntegrityError("statement", {}, Exception("password=hidden")), 409),
    ):

        @translate_errors
        class FailingRepository:
            def browse(self, *_args, failure=error):
                raise failure

        app.extensions["hdbms_admin_repository"] = FailingRepository
        response = client.get("/api/admin/records/transactions")
        assert response.status_code == expected
        assert "password=hidden" not in response.get_data(as_text=True)


def test_admin_and_analysis_share_one_lazy_database(monkeypatch):
    from hdbms.database import connections

    created = []

    class FakeDatabase:
        def __init__(self, _settings):
            created.append(self)

        def close(self):
            pass

    monkeypatch.setattr(connections, "Database", FakeDatabase)
    app = create_app(admin_credentials=("admin", "test-password-long"))
    assert created == []
    assert app.test_client().get("/api/admin/session").status_code == 200
    assert created == []
    with app.app_context():
        repository = app.extensions["hdbms_admin_repository"]()
        analysis = app.extensions["hdbms_analysis"]()
        assert repository.db is analysis.queries.db
        assert app.extensions["hdbms_admin_repository"]() is repository
        assert app.extensions["hdbms_analysis"]() is analysis
    assert len(created) == 1


def test_exit_changes_report_a_stale_station_summary_as_saved():
    mongo = RecordingMongo(fail={"aggregate"})
    client = create_app(
        admin_repository=RecordRepository(SimpleNamespace(mongo=mongo)),
        admin_credentials=("admin", "test-password-long"),
        secret_key="isolated-test-secret",
    ).test_client()
    headers = {"X-CSRF-Token": sign_in(client)}
    feature = {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [103.8, 1.3]},
        "properties": {
            "OBJECTID": 987654321,
            "STATION_NA": "TEST STATION",
            "EXIT_CODE": "A",
        },
    }
    path = "/api/admin/records/mrt_exits"

    created = client.post(path, json=feature, headers=headers)
    updated = client.put(f"{path}/987654321", json=feature, headers=headers)
    deleted = client.delete(
        f"{path}/987654321", json={"confirmed": True}, headers=headers
    )

    assert [created.status_code, updated.status_code] == [201, 200]
    assert deleted.status_code == 200 and deleted.json["deleted"] is True
    for response in (created, updated, deleted):
        assert response.json["id"] == 987654321
        assert "station summary could not be refreshed" in (
            response.json["warning"]
        )
        assert "mongo-secret" not in response.get_data(as_text=True)
