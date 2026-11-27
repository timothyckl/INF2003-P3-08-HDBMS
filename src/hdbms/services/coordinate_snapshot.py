"""Portable, source-checked coordinate snapshot for offline installation."""

import hashlib
import json
from decimal import Decimal, InvalidOperation
from pathlib import Path

SOURCE_FILES = (
    "Generalinformationofschools.csv",
    "HDBPropertyInformation.csv",
    "ResaleflatpricesbasedonregistrationdatefromJan2017onwards.csv",
)
STATUSES = {"matched", "missing", "ambiguous", "failed", "pending"}


def _digest(data):
    return hashlib.sha256(
        json.dumps(data, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def _source_hashes(directory):
    return {
        name: hashlib.sha256((directory / name).read_bytes()).hexdigest()
        for name in SOURCE_FILES
    }


def _source_matches(path, expected):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() == expected:
        return True
    lf_data = data.replace(b"\r\n", b"\n")
    return expected in {
        hashlib.sha256(lf_data).hexdigest(),
        hashlib.sha256(lf_data.replace(b"\n", b"\r\n")).hexdigest(),
    }


def _validate_row(row):
    if set(row) != {
        "kind",
        "identity",
        "latitude",
        "longitude",
        "status",
        "source",
        "lookup_address",
    }:
        raise ValueError("Coordinate snapshot has unexpected fields.")
    if row["kind"] not in {"blocks", "schools"}:
        raise ValueError("Coordinate snapshot has an unknown category.")
    if (
        not isinstance(row["identity"], list)
        or len(row["identity"]) != 2
        or any(
            not isinstance(value, str) or not value
            for value in row["identity"]
        )
    ):
        raise ValueError("Coordinate snapshot has an invalid identity.")
    if row["status"] not in STATUSES:
        raise ValueError("Coordinate snapshot has an invalid status.")
    if any(
        not isinstance(row[key], str) or not row[key]
        for key in ("source", "lookup_address")
    ):
        raise ValueError("Coordinate snapshot lacks provenance.")
    matched = row["status"] == "matched"
    for key, limit in (("latitude", 90), ("longitude", 180)):
        value = row[key]
        if not matched:
            if value is not None:
                raise ValueError("Unresolved coordinates must have no point.")
            continue
        if not isinstance(value, str):
            raise ValueError("Matched coordinates require decimal values.")
        try:
            number = Decimal(value)
        except InvalidOperation:
            raise ValueError("Invalid coordinate value.") from None
        if not number.is_finite() or abs(number) > limit:
            raise ValueError("Coordinate is outside its valid range.")


class CoordinateSnapshot:
    def __init__(self, repository, datasets):
        self.repository = repository
        self.datasets = Path(datasets)

    def export(self, path):
        path = Path(path)
        rows = self.repository.export()
        if not rows:
            raise ValueError("No prepared coordinates are available.")
        for row in rows:
            _validate_row(row)
        payload = {
            "format_version": 1,
            "sources_sha256": _source_hashes(self.datasets),
            "row_count": len(rows),
            "rows_sha256": _digest(rows),
            "rows": rows,
        }
        try:
            with path.open("x", encoding="utf-8") as output:
                json.dump(payload, output, indent=2)
                output.write("\n")
        except FileExistsError:
            raise ValueError("Coordinate snapshot already exists.") from None
        return len(rows)

    def restore(self, path):
        payload = json.loads(Path(path).read_text(encoding="utf-8"))
        if (
            not isinstance(payload, dict)
            or set(payload)
            != {
                "format_version",
                "sources_sha256",
                "row_count",
                "rows_sha256",
                "rows",
            }
            or payload["format_version"] != 1
        ):
            raise ValueError("Unsupported coordinate snapshot format.")
        sources = payload["sources_sha256"]
        if (
            not isinstance(sources, dict)
            or set(sources) != set(SOURCE_FILES)
            or any(
                not isinstance(sources[name], str)
                or not _source_matches(self.datasets / name, sources[name])
                for name in SOURCE_FILES
            )
        ):
            raise ValueError(
                "Coordinate snapshot does not match the supplied datasets."
            )
        rows = payload["rows"]
        if not isinstance(rows, list) or payload["row_count"] != len(rows):
            raise ValueError("Coordinate snapshot row count differs.")
        if payload["rows_sha256"] != _digest(rows):
            raise ValueError("Coordinate snapshot checksum differs.")
        identities = set()
        for row in rows:
            if not isinstance(row, dict):
                raise ValueError("Coordinate snapshot has an invalid row.")
            _validate_row(row)
            key = (row["kind"], tuple(row["identity"]))
            if key in identities:
                raise ValueError("Coordinate snapshot repeats an identity.")
            identities.add(key)
        return self.repository.restore(rows)
