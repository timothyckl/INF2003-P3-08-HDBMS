"""A corrected source appends duplicates once without changing earlier IDs."""

import csv
import hashlib
import json
from collections import Counter
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from hdbms.config import ROOT
from hdbms.database.audit import AuditRepository
from hdbms.database.imports import ImportRepository
from hdbms.models.records import FILES
from hdbms.models.schema import Base, ImportRun, ResaleTransaction
from hdbms.services.audit import multiset_digest
from hdbms.services.imports import Importer
from hdbms.services.source_data import (
    example_record,
    missing_months,
    read_csv,
    read_json,
)
from hdbms.services.transaction_backfill import TransactionBackfill


def write_rows(path, rows, append=False):
    with path.open("a" if append else "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(
            f, fieldnames=list(rows[0]), lineterminator="\n"
        )
        if not append:
            writer.writeheader()
        writer.writerows(rows)


def test_project_source_has_all_declared_complete_months():
    directory = ROOT / "datasets"
    manifest = read_json(directory / "transactions_2022_correction.json")
    rows = read_csv(directory / FILES["transactions"])
    assert (
        missing_months(
            rows, manifest["first_month"], manifest["complete_through"]
        )
        == []
    )
    assert (
        dict(
            sorted(
                Counter(
                    r["month"] for r in rows if r["month"].startswith("2022-")
                ).items()
            )
        )
        == manifest["monthly_2022_counts"]
    )


def test_backfill_preserves_ids_and_duplicate_occurrences(
    tmp_path, transaction, school
):
    property_row = example_record("properties")
    property_row.update(
        blk_no="406", street="ANG MO KIO AVE 10", bldg_contract_town="AMK"
    )
    baseline = [dict(transaction), dict(transaction)]
    additions = [dict(transaction, month="2022-01")] * 2
    for kind, rows in {
        "properties": [property_row],
        "schools": [school],
        "transactions": baseline,
    }.items():
        write_rows(tmp_path / FILES[kind], rows)
    engine = create_engine("sqlite:///:memory:")
    try:
        Base.metadata.create_all(engine)
        db = SimpleNamespace(session=sessionmaker(engine))
        repository = ImportRepository(db)
        importer = Importer(repository, tmp_path)
        assert importer.relational() == "Relational import complete."
        with db.session() as session:
            old_ids = session.scalars(
                select(ResaleTransaction.resale_id)
            ).all()
        path = tmp_path / FILES["transactions"]
        original = path.read_bytes()
        write_rows(path, additions, append=True)
        manifest = {
            "baseline_sha256": hashlib.sha256(original).hexdigest(),
            "baseline_bytes": len(original),
            "baseline_rows": 2,
            "corrected_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "corrected_rows": 4,
            "added_2022_rows": 2,
            "added_2022_content_digest": multiset_digest(
                [tuple(row.values()) for row in additions]
            ),
            "monthly_2022_counts": {"2022-01": 2},
            "first_month": "2022-01",
            "complete_through": "2022-01",
        }
        (tmp_path / "transactions_2022_correction.json").write_text(
            json.dumps(manifest)
        )
        with pytest.raises(ValueError, match="Automatic replacement"):
            importer.relational()
        backfill = TransactionBackfill(
            repository, AuditRepository(db), tmp_path
        )
        assert backfill.run() == "Appended 2 historical transactions."
        assert "skipped" in backfill.run()
        assert "skipped" in importer.relational()
        with db.session() as session:
            records = session.execute(
                select(
                    ResaleTransaction.resale_id,
                    ResaleTransaction.registration_month,
                ).order_by(ResaleTransaction.resale_id)
            ).all()
            assert [row[0] for row in records[:2]] == old_ids
            assert [row[1] for row in records] == [
                "2017-01",
                "2017-01",
                "2022-01",
                "2022-01",
            ]
            assert (
                session.scalar(
                    select(func.count()).select_from(ResaleTransaction)
                )
                == 4
            )
            ledger = session.get(ImportRun, "transactions")
            assert (ledger.checksum, ledger.row_count) == (
                manifest["corrected_sha256"],
                4,
            )
    finally:
        engine.dispose()
