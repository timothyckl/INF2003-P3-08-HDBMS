"""Read the supplied source snapshots."""

import csv
import hashlib
import json

from hdbms.config import ROOT
from hdbms.models.records import FILES


def checksum(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def example_record(kind):
    path = ROOT / "datasets" / FILES[kind]
    if path.suffix == ".csv":
        with path.open(encoding="utf-8-sig", newline="") as stream:
            return next(csv.DictReader(stream))
    return read_json(path)["features"][0]
