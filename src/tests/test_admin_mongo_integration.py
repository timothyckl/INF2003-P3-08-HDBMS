"""MongoDB administrator writes use a disposable database only."""

import os
import uuid
from types import SimpleNamespace

import pytest
from pymongo import MongoClient
from pymongo.errors import WriteError

from hdbms.api import create_app
from hdbms.config import Settings
from hdbms.database.records import RecordRepository
from hdbms.database.setup import configure_databases


pytestmark = pytest.mark.integration


@pytest.mark.skipif(
    os.getenv("HDBMS_INTEGRATION") != "1", reason="opt-in integration test"
)
@pytest.mark.parametrize(
    "kind,name_fields",
    [
        ("hawker_centres", {"NAME": "TEST HAWKER"}),
        (
            "mrt_exits",
            {"STATION_NA": "TEST STATION", "EXIT_CODE": "A"},
        ),
    ],
)
def test_admin_mongo_crud_in_disposable_database(db, kind, name_fields):
    client = MongoClient(Settings.load().mongo_url)
    database_name = "hdbms_admin_test_" + uuid.uuid4().hex
    temporary = client[database_name]
    try:
        isolated = SimpleNamespace(engine=db.engine, mongo=temporary)
        configure_databases(isolated)
        # The summary keeps its validator through every $out rebuild.
        with pytest.raises(WriteError):
            temporary.station_summary.insert_one({"_id": "X", "name": ""})
        app = create_app(
            admin_repository=RecordRepository(isolated),
            admin_credentials=("admin", "test-password-long"),
            secret_key="isolated-test-secret",
        )
        browser = app.test_client()
        csrf = browser.get("/api/admin/session").json["csrf_token"]
        signed_in = browser.post(
            "/api/admin/login",
            json={"username": "admin", "password": "test-password-long"},
            headers={"X-CSRF-Token": csrf},
        )
        csrf = signed_in.json["csrf_token"]
        headers = {"X-CSRF-Token": csrf}
        feature = {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [103.8, 1.3]},
            "properties": {"OBJECTID": 987654321, **name_fields},
        }
        path = f"/api/admin/records/{kind}"

        def stations():
            return sorted(temporary.station_summary.distinct("name"))

        assert (
            browser.post(path, json=feature, headers=headers).status_code
            == 201
        )
        if kind == "mrt_exits":
            assert stations() == ["TEST STATION"]
        assert (
            browser.get(f"{path}?q=TEST").json["items"][0]["id"] == 987654321
        )
        assert (
            browser.get(f"{path}/987654321").json["record"]["properties"]
            == feature["properties"]
        )
        assert (
            browser.post(path, json=feature, headers=headers).status_code
            == 409
        )
        feature["properties"][
            "NAME" if kind == "hawker_centres" else "STATION_NA"
        ] = "UPDATED"
        assert (
            browser.put(
                f"{path}/987654321", json=feature, headers=headers
            ).status_code
            == 200
        )
        assert (
            browser.get(f"{path}/987654321").json["record"]["properties"]
            == feature["properties"]
        )
        if kind == "mrt_exits":
            assert stations() == ["UPDATED"]
        feature["geometry"]["coordinates"] = [999, 1.3]
        assert (
            browser.put(
                f"{path}/987654321", json=feature, headers=headers
            ).status_code
            == 422
        )
        assert (
            browser.delete(
                f"{path}/987654321", json={"confirmed": True}, headers=headers
            ).status_code
            == 200
        )
        assert browser.get(f"{path}/987654321").status_code == 404
        assert stations() == []
        assert "validator" in temporary.station_summary.options()
    finally:
        client.drop_database(database_name)
        client.close()
