from hdbms.models.audit import AuditCheck, AuditReport
from hdbms.services.audit import DataAuditService, multiset_digest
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
