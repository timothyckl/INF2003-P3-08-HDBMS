from hdbms.models.audit import AuditCheck, AuditReport
from types import SimpleNamespace

from hdbms.services.audit import (
    DataAuditService,
    expected_station_summary,
    multiset_digest,
)
from hdbms.services.source_data import missing_months


def test_multiset_digest_is_order_independent_and_duplicate_sensitive():
    assert multiset_digest([(1, "A"), (2, "B")]) == multiset_digest(
        [(2, "B"), (1, "A")]
    )
    assert multiset_digest([(1, "A"), (1, "A")]) != multiset_digest([(1, "A")])


def test_relation_comparison_reports_missing_rows():
    checks: list[AuditCheck] = []
    notes: list[str] = []
    DataAuditService._compare_relation(
        "example", [(1,), (1,)], [(1,)], checks, notes
    )
    assert not all(check.passed for check in checks)
    assert "missing sample" in notes[0]


def test_audit_report_has_clear_summary():
    report = AuditReport(
        (
            AuditCheck("one", "row count", 1, 1),
            AuditCheck("two", "row count", 2, 1),
        ),
        ("Coordinate status is available.",),
    )
    assert not report.passed
    assert report.lines()[-1] == "[FAIL] 1/2 checks passed."
    assert any(line.startswith("[INFO]") for line in report.lines())


def test_month_coverage_detects_gap_but_allows_partial_latest_month():
    rows = [{"month": "2022-01"}, {"month": "2022-03"}]
    assert missing_months(rows, "2022-01", "2022-03") == ["2022-02"]
    assert missing_months(rows[:1], "2022-01", "2022-01") == []


def exit_document(source_id, station, code, point):
    return dict(
        source_id=source_id,
        geometry=dict(type="Point", coordinates=point),
        properties=dict(STATION_NA=station, EXIT_CODE=code),
    )


def test_station_summary_check_catches_a_stale_summary():
    exits = [
        exit_document(2, "A STATION", "B", [103.81, 1.31]),
        exit_document(1, "A STATION", "A", [103.8, 1.3]),
        exit_document(3, "B STATION", "A", [103.9, 1.4]),
    ]
    summary = expected_station_summary(exits)
    assert summary[0] == dict(
        name="A STATION",
        exits=[
            dict(source_id=1, exit_code="A"),
            dict(source_id=2, exit_code="B"),
        ],
        geometry=dict(
            type="MultiPoint", coordinates=[[103.8, 1.3], [103.81, 1.31]]
        ),
    )
    index = {"geometry_2dsphere": {"key": [("geometry", "2dsphere")]}}

    def checks_for(stored):
        repository = SimpleNamespace(
            amenity_documents=lambda _name: stored,
            amenity_indexes=lambda _name: index,
        )
        checks: list[AuditCheck] = []
        DataAuditService(repository, None)._check_station_summary(
            exits, checks, []
        )
        return checks

    assert len(checks_for(summary)) == 3
    assert all(check.passed for check in checks_for(summary))
    assert not all(check.passed for check in checks_for(summary[:1]))
