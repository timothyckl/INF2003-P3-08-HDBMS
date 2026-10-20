import pytest

from hdbms.services.amenities import distance_metres
from hdbms.services.geocoding import Geocoder, normalise_address


def test_geographical_distance():
    assert distance_metres(1.3, 103.8, 1.3, 103.8) == 0
    assert distance_metres(0, 0, 0, 1) == pytest.approx(111195, rel=0.001)


def test_abbreviated_road_matching():
    assert normalise_address("ANG MO KIO AVE 10") == normalise_address(
        "Ang Mo Kio Avenue 10"
    )


def test_ambiguous_matches_are_not_guessed(tmp_path, monkeypatch):
    geocoder = Geocoder("unused-test-token", tmp_path)
    candidates = [
        {
            "BLK_NO": "1",
            "ROAD_NAME": "TEST ROAD",
            "LATITUDE": "1.3",
            "LONGITUDE": str(lon),
        }
        for lon in (103.8, 103.9)
    ]
    monkeypatch.setattr(geocoder, "search", lambda _, **kwargs: candidates)
    result = geocoder.match("1 TEST RD", block="1", street="TEST RD")
    assert result["status"] == "ambiguous"
    assert result["latitude"] is None


def test_postal_match(tmp_path, monkeypatch):
    geocoder = Geocoder("unused-test-token", tmp_path)
    monkeypatch.setattr(
        geocoder,
        "search",
        lambda _, **kwargs: [
            {"POSTAL": "088256", "LATITUDE": "1.3", "LONGITUDE": "103.8"}
        ],
    )
    assert geocoder.match("088256", postal="088256")["status"] == "matched"


def test_missing_token_fails_without_network(tmp_path):
    with pytest.raises(PermissionError):
        Geocoder("", tmp_path).search("1 TEST ROAD")


def test_preparation_resumes_and_retries_via_repository(db, tmp_path):
    from hdbms.database.locations import LocationRepository

    repository = LocationRepository(db)
    geocoder = Geocoder("unused-test-token", tmp_path)
    calls = []

    def match(query, **criteria):
        calls.append(query)
        return dict(status="missing", latitude=None, longitude=None)

    monkeypatch = pytest.MonkeyPatch()
    monkeypatch.setattr(geocoder, "match", match)
    assert geocoder.prepare(repository, kind="blocks") == {"missing": 1}
    assert geocoder.prepare(repository, kind="blocks") == {}
    assert len(calls) == 1
    assert geocoder.prepare(repository, kind="blocks", retry=True) == {
        "missing": 1
    }
    assert len(calls) == 2
    monkeypatch.undo()


def test_unrelated_candidates_are_missing(tmp_path, monkeypatch):
    geocoder = Geocoder("unused-test-token", tmp_path)
    monkeypatch.setattr(
        geocoder,
        "search",
        lambda *_args, **_kwargs: [
            {
                "BLK_NO": "2",
                "ROAD_NAME": "OTHER ROAD",
                "LATITUDE": "1.3",
                "LONGITUDE": "103.8",
            }
        ],
    )
    result = geocoder.match("1 TEST ROAD", block="1", street="TEST ROAD")
    assert result["status"] == "missing"


@pytest.mark.parametrize("kind", ["blocks", "schools", "all"])
def test_targets_query_only_requested_category(db, kind):
    from sqlalchemy import event
    from hdbms.database.locations import LocationRepository
    from hdbms.models.schema import SchoolLocation

    with db.session.begin() as session:
        session.add(SchoolLocation(postal_code="088256", address="1 TEST RD"))
    statements = []

    def capture(connection, cursor, statement, parameters, context, many):
        statements.append(statement)

    event.listen(db.engine, "before_cursor_execute", capture)
    try:
        targets = LocationRepository(db).targets(kind)
    finally:
        event.remove(db.engine, "before_cursor_execute", capture)
    expected = {"blocks", "schools"} if kind == "all" else {kind}
    assert {target[0] for target in targets} == expected
    assert len(statements) == len(expected)
    if kind == "blocks":
        assert "school_location" not in statements[0]
    elif kind == "schools":
        assert "hdb_block" not in statements[0]


def test_default_preparation_prioritises_school_locations(db):
    from hdbms.database.locations import LocationRepository
    from hdbms.models.schema import SchoolLocation

    with db.session.begin() as session:
        session.add(SchoolLocation(postal_code="088256", address="1 TEST RD"))
    targets = LocationRepository(db).targets()
    assert targets[0][0] == "schools"


@pytest.mark.parametrize("initial_status", ["missing", "ambiguous"])
def test_retry_refreshes_cached_results_and_keeps_matched_locations(
    db, tmp_path, monkeypatch, initial_status
):
    from types import SimpleNamespace
    from unittest.mock import Mock
    from hdbms.database.locations import LocationRepository

    candidate = dict(
        BLK_NO="406",
        ROAD_NAME="ANG MO KIO AVENUE 10",
        LATITUDE="1.3",
        LONGITUDE="103.8",
    )
    initial = (
        []
        if initial_status == "missing"
        else [candidate, dict(candidate, LONGITUDE="103.9")]
    )

    def response(results):
        return SimpleNamespace(
            status_code=200,
            raise_for_status=lambda: None,
            json=lambda: dict(results=results, totalNumPages=1),
        )

    geocoder = Geocoder("unused-test-token", tmp_path)
    get = Mock(side_effect=[response(initial), response([candidate])])
    monkeypatch.setattr(geocoder.http, "get", get)
    monkeypatch.setattr("hdbms.services.geocoding.time.sleep", lambda _: None)
    repository = LocationRepository(db)
    assert geocoder.prepare(repository, kind="blocks") == {initial_status: 1}
    assert geocoder.prepare(repository, kind="blocks") == {}
    assert get.call_count == 1
    assert geocoder.prepare(repository, kind="blocks", retry=True) == {
        "matched": 1
    }
    assert get.call_count == 2
    assert repository.block_coordinate(1) == dict(
        latitude=1.3, longitude=103.8
    )
    assert geocoder.search("406 ANG MO KIO AVE 10") == [candidate]
    assert geocoder.prepare(repository, kind="blocks", retry=True) == {}
    assert get.call_count == 2
