import logging

import pytest
import requests

from hdbms.services.amenities import distance_metres
from hdbms.services.geocoding import Geocoder, normalise_address


def school_candidate(
    name,
    longitude="103.8",
    postal="575954",
    block="1",
    road="RAFFLES INSTITUTION LANE",
):
    return dict(
        BUILDING=name,
        BLK_NO=block,
        ROAD_NAME=road,
        POSTAL=postal,
        LATITUDE="1.3",
        LONGITUDE=longitude,
    )


def block_candidate(
    longitude="103.8",
    postal="123456",
    block="1",
    road="TEST ROAD",
    address=None,
):
    return dict(
        BLK_NO=block,
        ROAD_NAME=road,
        POSTAL=postal,
        ADDRESS=address or f"{block} {road} SINGAPORE {postal}",
        LATITUDE="1.3",
        LONGITUDE=longitude,
    )


def test_geographical_distance():
    assert distance_metres(1.3, 103.8, 1.3, 103.8) == 0
    assert distance_metres(0, 0, 0, 1) == pytest.approx(111195, rel=0.001)


def test_abbreviated_road_matching():
    assert normalise_address("ANG MO KIO AVE 10") == normalise_address(
        "Ang Mo Kio Avenue 10"
    )


@pytest.mark.parametrize(
    "source,returned",
    [
        ("TENGAH GDN AVE", "TENGAH GARDEN AVENUE"),
        ("NEW MKT RD", "NEW MARKET ROAD"),
        ("WOODLANDS SQ", "WOODLANDS SQUARE"),
        ("WOODLANDS IND PK E3", "WOODLANDS INDUSTRIAL PARK E3"),
        ("TG PAGAR PLAZA", "TANJONG PAGAR PLAZA"),
        ("ST. GEORGE'S RD", "SAINT GEORGE'S ROAD"),
    ],
)
def test_supported_address_abbreviations_match(
    tmp_path, monkeypatch, source, returned
):
    geocoder = Geocoder("unused-test-token", tmp_path)
    candidate = block_candidate(road=returned)
    monkeypatch.setattr(geocoder, "search", lambda _, **kwargs: [candidate])

    assert geocoder.match("1 " + source, block="1", street=source) == dict(
        status="matched", latitude=1.3, longitude=103.8
    )


def test_saint_and_street_remain_distinct():
    assert normalise_address("ST. GEORGE'S RD") == normalise_address(
        "SAINT GEORGE'S ROAD"
    )
    assert normalise_address("ST. GEORGE'S RD") != normalise_address(
        "ST GEORGE'S RD"
    )
    assert normalise_address("TEST ST.") == normalise_address("TEST STREET")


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


def test_unique_postal_address_resolves_multiple_block_points(
    tmp_path, monkeypatch
):
    geocoder = Geocoder("unused-test-token", tmp_path)
    candidates = [
        block_candidate("103.9", postal="NIL"),
        block_candidate(),
        block_candidate(),
    ]
    monkeypatch.setattr(geocoder, "search", lambda _, **kwargs: candidates)

    assert geocoder.match("1 TEST RD", block="1", street="TEST RD") == dict(
        status="matched", latitude=1.3, longitude=103.8
    )


@pytest.mark.parametrize("second_postal", ["123456", "654321"])
def test_distinct_postal_block_points_remain_ambiguous(
    tmp_path, monkeypatch, second_postal
):
    geocoder = Geocoder("unused-test-token", tmp_path)
    candidates = [
        block_candidate(),
        block_candidate("103.9", postal=second_postal),
    ]
    monkeypatch.setattr(geocoder, "search", lambda _, **kwargs: candidates)

    result = geocoder.match("1 TEST RD", block="1", street="TEST RD")

    assert result["status"] == "ambiguous"
    assert result["latitude"] is None


@pytest.mark.parametrize(
    "candidate",
    [
        block_candidate(block="2"),
        block_candidate(road="OTHER ROAD"),
        block_candidate(address="1 OTHER ROAD SINGAPORE 123456"),
        block_candidate(address="1 TEST ROAD SINGAPORE 654321"),
    ],
)
def test_postal_code_does_not_override_incorrect_address(
    tmp_path, monkeypatch, candidate
):
    geocoder = Geocoder("unused-test-token", tmp_path)
    candidates = [
        block_candidate("103.9", postal="NIL"),
        block_candidate("103.7", postal="NIL"),
        candidate,
    ]
    monkeypatch.setattr(geocoder, "search", lambda _, **kwargs: candidates)

    result = geocoder.match("1 TEST RD", block="1", street="TEST RD")

    assert result["status"] == "ambiguous"
    assert result["latitude"] is None


def test_existing_single_block_point_stays_matched(tmp_path, monkeypatch):
    geocoder = Geocoder("unused-test-token", tmp_path)
    monkeypatch.setattr(
        geocoder,
        "search",
        lambda _, **kwargs: [block_candidate(postal="NIL")],
    )

    assert geocoder.match("1 TEST RD", block="1", street="TEST RD") == dict(
        status="matched", latitude=1.3, longitude=103.8
    )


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


@pytest.mark.parametrize(
    "name,address,postal",
    [
        ("ANGLICAN HIGH SCHOOL", "600 UPPER CHANGI ROAD", "487012"),
        ("ASSUMPTION ENGLISH SCHOOL", "622 UPPER BUKIT TIMAH ROAD", "678117"),
        ("CANOSSA CATHOLIC PRIMARY SCHOOL", "1 SALLIM ROAD", "387621"),
        ("CHRIST CHURCH SECONDARY SCHOOL", "20 WOODLANDS DRIVE 17", "737924"),
        ("HWA CHONG INSTITUTION", "661 BUKIT TIMAH ROAD", "269734"),
        ("RAFFLES INSTITUTION", "1 RAFFLES INSTITUTION LANE", "575954"),
        ("RIVER VALLEY HIGH SCHOOL", "6 BOON LAY AVENUE", "649961"),
    ],
)
def test_ambiguous_school_postal_selects_exact_name_and_address(
    tmp_path, monkeypatch, name, address, postal
):
    geocoder = Geocoder("unused-test-token", tmp_path)
    block, road = address.split(" ", 1)
    candidates = [
        school_candidate(name + " (AUDITORIUM)", "103.9", postal, block, road),
        school_candidate(
            "  " + name.lower() + "   ", "103.8", postal, block, road
        ),
    ]
    monkeypatch.setattr(geocoder, "search", lambda _, **kwargs: candidates)

    result = geocoder.match(
        postal, postal=postal, address=address, names=(name,)
    )

    assert result == dict(status="matched", latitude=1.3, longitude=103.8)


@pytest.mark.parametrize(
    "candidates",
    [
        [
            school_candidate("RAFFLES INSTITUTION (AUDITORIUM)"),
            school_candidate("OTHER SCHOOL", "103.9"),
        ],
        [
            school_candidate("RAFFLES INSTITUTION", block="2"),
            school_candidate("OTHER SCHOOL", "103.9"),
        ],
        [
            school_candidate("RAFFLES INSTITUTION", postal="999999"),
            school_candidate("OTHER SCHOOL", "103.9"),
            school_candidate("ANOTHER SCHOOL", "103.7"),
        ],
        [
            school_candidate("RAFFLES INSTITUTION"),
            school_candidate("RAFFLES INSTITUTION", "103.9"),
        ],
    ],
)
def test_school_remains_ambiguous_without_one_reliable_location(
    tmp_path, monkeypatch, candidates
):
    geocoder = Geocoder("unused-test-token", tmp_path)
    monkeypatch.setattr(geocoder, "search", lambda _, **kwargs: candidates)

    result = geocoder.match(
        "575954",
        postal="575954",
        address="1 RAFFLES INSTITUTION LANE",
        names=("RAFFLES INSTITUTION",),
    )

    assert result["status"] == "ambiguous"
    assert result["latitude"] is None


def test_duplicate_school_candidates_at_one_location_are_accepted(
    tmp_path, monkeypatch
):
    geocoder = Geocoder("unused-test-token", tmp_path)
    candidates = [
        school_candidate("RAFFLES INSTITUTION"),
        school_candidate("RAFFLES INSTITUTION"),
        school_candidate("RAFFLES INSTITUTION (AUDITORIUM)", "103.9"),
    ]
    monkeypatch.setattr(geocoder, "search", lambda _, **kwargs: candidates)

    result = geocoder.match(
        "575954",
        postal="575954",
        address="1 RAFFLES INSTITUTION LANE",
        names=("RAFFLES INSTITUTION",),
    )

    assert result == dict(status="matched", latitude=1.3, longitude=103.8)


def test_shared_school_location_keeps_one_target_and_both_names(
    db, tmp_path, monkeypatch
):
    from hdbms.database.locations import LocationRepository
    from hdbms.models.schema import School, SchoolLocation

    with db.session.begin() as session:
        location = SchoolLocation(
            postal_code="599986", address="11 BLACKMORE DRIVE"
        )
        session.add(location)
        session.flush()
        session.add_all(
            [
                School(
                    school_name="FIRST SCHOOL",
                    location_id=location.location_id,
                ),
                School(
                    school_name="SECOND SCHOOL",
                    location_id=location.location_id,
                ),
            ]
        )
    targets = LocationRepository(db).targets("schools")
    assert len(targets) == 1
    category, identifier, query, criteria = targets[0]
    assert category == "schools"
    assert identifier == location.location_id
    assert query == "599986"
    assert criteria["names"] == ("FIRST SCHOOL", "SECOND SCHOOL")

    geocoder = Geocoder("unused-test-token", tmp_path)
    candidates = [
        school_candidate(
            "SECOND SCHOOL", postal=query, block="11", road="BLACKMORE DRIVE"
        ),
        school_candidate(
            "OTHER BUILDING", "103.9", query, "11", "BLACKMORE DRIVE"
        ),
    ]
    monkeypatch.setattr(geocoder, "search", lambda _, **kwargs: candidates)
    assert geocoder.match(query, **criteria)["status"] == "matched"
    monkeypatch.setattr(
        geocoder,
        "search",
        lambda _, **kwargs: [
            school_candidate(
                "SHARED CAMPUS",
                postal=query,
                block="11",
                road="BLACKMORE DRIVE",
            )
        ],
    )
    assert geocoder.match(query, **criteria)["status"] == "matched"


def test_missing_token_fails_without_network(tmp_path):
    with pytest.raises(PermissionError):
        Geocoder("", tmp_path).search("1 TEST ROAD")


def test_onemap_request_failure_logs_safe_context(
    tmp_path, monkeypatch, caplog
):
    geocoder = Geocoder("hidden-token", tmp_path)
    calls = []

    def fail_request(*_args, **_kwargs):
        calls.append(1)
        raise requests.ConnectionError("token=hidden-token searchVal=private")

    monkeypatch.setattr(geocoder.http, "get", fail_request)
    monkeypatch.setattr("hdbms.services.geocoding.time.sleep", lambda _: None)

    with (
        caplog.at_level(logging.ERROR),
        pytest.raises(RuntimeError, match="OneMap lookup failed"),
    ):
        geocoder.search("private")

    assert len(calls) == 4
    assert "ConnectionError" in caplog.text
    assert "hidden-token" not in caplog.text
    assert "private" not in caplog.text
    assert all(record.exc_info is None for record in caplog.records)


@pytest.mark.parametrize("status", [401, 503])
def test_onemap_http_failure_logs_status_only(
    tmp_path, monkeypatch, caplog, status
):
    from types import SimpleNamespace

    geocoder = Geocoder("hidden-token", tmp_path)
    response = SimpleNamespace(status_code=status, text="hidden-token")
    monkeypatch.setattr(
        geocoder.http, "get", lambda *_args, **_kwargs: response
    )
    monkeypatch.setattr("hdbms.services.geocoding.time.sleep", lambda _: None)

    expected = PermissionError if status == 401 else RuntimeError
    with caplog.at_level(logging.ERROR), pytest.raises(expected):
        geocoder.search("private")

    assert f"HTTP {status}" in caplog.text
    assert "hidden-token" not in caplog.text
    assert "private" not in caplog.text


def test_failed_geocoding_target_keeps_failed_status(
    tmp_path, monkeypatch, caplog
):
    geocoder = Geocoder("hidden-token", tmp_path)

    def fail_request(*_args, **_kwargs):
        raise requests.ConnectionError("hidden-token")

    monkeypatch.setattr(geocoder.http, "get", fail_request)
    monkeypatch.setattr("hdbms.services.geocoding.time.sleep", lambda _: None)

    class Repository:
        saved = None

        def targets(self, _kind):
            return [("schools", 1, "123456", dict(postal="123456"))]

        def coordinate_status(self, _kind, _identifier):
            return None

        def save_coordinate(self, _kind, _identifier, _query, result):
            self.saved = result

    repository = Repository()
    with caplog.at_level(logging.ERROR):
        assert geocoder.prepare(repository, kind="schools") == {"failed": 1}

    assert repository.saved == dict(
        status="failed", latitude=None, longitude=None
    )
    assert "hidden-token" not in caplog.text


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
