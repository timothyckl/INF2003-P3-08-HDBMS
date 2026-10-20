"""Data reconciliation results shared by the service and CLI."""

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class AuditCheck:
    dataset: str
    fact: str
    expected: Any
    actual: Any

    @property
    def passed(self):
        return self.expected == self.actual


@dataclass(frozen=True)
class AuditReport:
    checks: tuple[AuditCheck, ...]
    notes: tuple[str, ...]

    @property
    def passed(self):
        return all(check.passed for check in self.checks)

    def lines(self):
        rows = []
        for check in self.checks:
            status = "PASS" if check.passed else "FAIL"
            if check.passed:
                detail = f"value {display(check.actual)}"
            else:
                detail = (
                    f"expected {display(check.expected)}, "
                    f"actual {display(check.actual)}"
                )
            rows.append(f"[{status}] {check.dataset}: {check.fact} ({detail})")
        rows.extend(f"[INFO] {note}" for note in self.notes)
        passed = sum(check.passed for check in self.checks)
        result = "PASS" if self.passed else "FAIL"
        rows.append(f"[{result}] {passed}/{len(self.checks)} checks passed.")
        return rows


def display(value):
    if (
        isinstance(value, str)
        and len(value) == 64
        and all(character in "0123456789abcdef" for character in value)
    ):
        return value[:12] + "..."
    return value
