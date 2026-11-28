"""Append the verified 2022 source occurrences without replacing a snapshot."""

import hashlib
from collections import Counter

from hdbms.models.records import FILES
from hdbms.services.audit import expected_transactions, multiset_digest
from hdbms.services.imports import prepare_relational
from hdbms.services.source_data import (
    checksum,
    missing_months,
    read_csv,
    read_json,
)


class TransactionBackfill:
    def __init__(self, repository, audit_repository, directory):
        self.repository = repository
        self.audit_repository = audit_repository
        self.directory = directory

    def run(self):
        manifest = read_json(
            self.directory / "transactions_2022_correction.json"
        )
        path = self.directory / FILES["transactions"]
        if checksum(path) != manifest["corrected_sha256"]:
            raise ValueError("Corrected transaction source checksum differs.")
        prefix = path.read_bytes()[: manifest["baseline_bytes"]]
        if hashlib.sha256(prefix).hexdigest() != manifest["baseline_sha256"]:
            raise ValueError("The original transaction snapshot changed.")
        rows = read_csv(path)
        old_count = manifest["baseline_rows"]
        added = rows[old_count:]
        if (
            len(rows) != manifest["corrected_rows"]
            or len(added) != manifest["added_2022_rows"]
        ):
            raise ValueError("Corrected transaction row count differs.")
        if any(row["month"].startswith("2022-") for row in rows[:old_count]):
            raise ValueError("The original snapshot already contains 2022.")
        if any(not row["month"].startswith("2022-") for row in added):
            raise ValueError("The backfill includes a non-2022 transaction.")
        monthly = dict(sorted(Counter(r["month"] for r in added).items()))
        if monthly != manifest["monthly_2022_counts"]:
            raise ValueError("The 2022 monthly counts differ from the source.")
        if missing_months(
            rows, manifest["first_month"], manifest["complete_through"]
        ):
            raise ValueError("The corrected source has missing months.")
        fields = tuple(added[0])
        digest = multiset_digest(
            [tuple(row[field] for field in fields) for row in added]
        )
        if digest != manifest["added_2022_content_digest"]:
            raise ValueError("The 2022 source content differs.")
        new_state = (manifest["corrected_sha256"], len(rows))
        state = self.repository.transaction_import()
        if state == new_state:
            return "Transaction backfill already complete; skipped."
        if state != (
            manifest["baseline_sha256"],
            old_count,
        ):
            raise ValueError(
                "Transaction import ledger differs from baseline."
            )
        source = {
            name: read_csv(self.directory / FILES[name])
            for name in ("properties", "schools")
        }
        source["transactions"] = rows
        prepared = prepare_relational(source)
        baseline = dict(source, transactions=rows[:old_count])
        expected = expected_transactions(prepare_relational(baseline))
        actual = self.audit_repository.transaction_rows()
        if multiset_digest(expected) != multiset_digest(actual):
            raise ValueError(
                "Existing transaction records differ from source."
            )
        return self.repository.append_transactions(
            manifest["baseline_sha256"],
            old_count,
            manifest["corrected_sha256"],
            len(rows),
            prepared["transactions"][old_count:],
        )
