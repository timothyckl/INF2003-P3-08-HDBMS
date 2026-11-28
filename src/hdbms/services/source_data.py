"""Read the supplied source snapshots."""

import csv
import hashlib
import json
from collections import Counter

from hdbms.config import ROOT
from hdbms.models.records import FILES


def checksum(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def missing_months(rows, first_month, complete_through):
    """Report absent months in the declared complete part of a snapshot."""
    observed = Counter(row["month"] for row in rows)
    year, month = map(int, first_month.split("-"))
    end_year, end_month = map(int, complete_through.split("-"))
    missing = []
    while (year, month) <= (end_year, end_month):
        value = f"{year:04d}-{month:02d}"
        if not observed[value]:
            missing.append(value)
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
    return missing


def example_record(kind):
    path = ROOT / "datasets" / FILES[kind]
    if path.suffix == ".csv":
        with path.open(encoding="utf-8-sig", newline="") as stream:
            return next(csv.DictReader(stream))
    return read_json(path)["features"][0]
