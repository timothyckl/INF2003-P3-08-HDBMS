"""Portable coordinates preserve source identity and existing changes."""

import hashlib
import json
from decimal import Decimal

import pytest
from sqlalchemy import select

from hdbms.database.coordinate_snapshot import CoordinateSnapshotRepository
from hdbms.models.schema import (
    BlockCoordinate,
    SchoolCoordinate,
    SchoolLocation,
)
from hdbms.services.coordinate_snapshot import (
    SOURCE_FILES,
    CoordinateSnapshot,
    _digest,
)


@pytest.fixture
def prepared(db, tmp_path):
    datasets = tmp_path / "datasets"
    datasets.mkdir()
    for name in SOURCE_FILES:
        (datasets / name).write_text(name, encoding="utf-8")
    with db.session.begin() as session:
        session.add(
            SchoolLocation(postal_code="123456", address="1 SCHOOL ROAD")
        )
        session.add(
            BlockCoordinate(
                block_id=1,
                latitude="1.31234567",
                longitude="103.81234567",
                source="OneMap",
                lookup_address="406 ANG MO KIO AVE 10",
                status="matched",
            )
        )
        session.flush()
        session.add(
            SchoolCoordinate(
                location_id=1,
                latitude=None,
                longitude=None,
                source="OneMap",
                lookup_address="123456",
                status="ambiguous",
            )
        )
    snapshot = CoordinateSnapshot(CoordinateSnapshotRepository(db), datasets)
    path = tmp_path / "coordinates.json"
    assert snapshot.export(path) == 2
    return snapshot, path, db, datasets


def test_restore_is_idempotent_and_preserves_unresolved(prepared):
    snapshot, path, db, _ = prepared
    assert snapshot.restore(path) == 0
    with db.session.begin() as session:
        session.delete(session.get(BlockCoordinate, 1))
        session.delete(session.get(SchoolCoordinate, 1))
    assert snapshot.restore(path) == 2
    assert snapshot.restore(path) == 0
    with db.session() as session:
        assert session.get(BlockCoordinate, 1).latitude == Decimal(
            "1.31234567"
        )
        assert session.get(SchoolCoordinate, 1).status == "ambiguous"


def test_restore_rejects_changed_dataset_without_writes(prepared):
    snapshot, path, db, datasets = prepared
    with db.session.begin() as session:
        session.delete(session.get(BlockCoordinate, 1))
    (datasets / SOURCE_FILES[0]).write_text("changed", encoding="utf-8")
    with pytest.raises(ValueError, match="does not match"):
        snapshot.restore(path)
    with db.session() as session:
        assert session.get(BlockCoordinate, 1) is None


@pytest.mark.parametrize("name", SOURCE_FILES)
@pytest.mark.parametrize("snapshot_newline", [b"\n", b"\r\n"])
def test_restore_accepts_equivalent_csv_line_endings(
    prepared, name, snapshot_newline
):
    snapshot, path, _, datasets = prepared
    source = datasets / name
    source.write_bytes(
        b"header\nfirst\nsecond\n".replace(b"\n", snapshot_newline)
    )
    payload = json.loads(path.read_text(encoding="utf-8"))
    payload["sources_sha256"][name] = hashlib.sha256(
        source.read_bytes()
    ).hexdigest()
    path.write_text(json.dumps(payload), encoding="utf-8")
    other_newline = b"\r\n" if snapshot_newline == b"\n" else b"\n"
    source.write_bytes(
        b"header\nfirst\nsecond\n".replace(b"\n", other_newline)
    )
    assert snapshot.restore(path) == 0


def test_restore_rejects_modified_csv_with_newline_change(prepared):
    snapshot, path, _, datasets = prepared
    source = datasets / SOURCE_FILES[0]
    source.write_bytes(b"changed\r\n")
    with pytest.raises(ValueError, match="does not match"):
        snapshot.restore(path)


def test_restore_rejects_corrupted_source_hash_manifest(prepared):
    snapshot, path, _, _ = prepared
    payload = json.loads(path.read_text(encoding="utf-8"))
    del payload["sources_sha256"][SOURCE_FILES[0]]
    path.write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ValueError, match="does not match"):
        snapshot.restore(path)


def test_restore_rejects_conflict_and_rolls_back(prepared):
    snapshot, path, db, _ = prepared
    with db.session.begin() as session:
        session.get(SchoolCoordinate, 1).status = "missing"
        session.delete(session.get(BlockCoordinate, 1))
    with pytest.raises(ValueError, match="will not overwrite"):
        snapshot.restore(path)
    with db.session() as session:
        assert session.get(BlockCoordinate, 1) is None
        assert session.scalar(select(SchoolCoordinate.status)) == "missing"


def test_restore_rejects_tampered_rows(prepared):
    snapshot, path, _, _ = prepared
    payload = json.loads(path.read_text(encoding="utf-8"))
    payload["rows"][0]["latitude"] = "91"
    path.write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ValueError, match="checksum"):
        snapshot.restore(path)


def test_export_refuses_existing_path(prepared):
    snapshot, path, _, _ = prepared
    original = path.read_bytes()
    with pytest.raises(ValueError, match="already exists"):
        snapshot.export(path)
    assert path.read_bytes() == original


@pytest.mark.parametrize(
    "change,reason", [("duplicate", "repeats"), ("range", "outside")]
)
def test_restore_rejects_invalid_rows_even_with_updated_checksum(
    prepared, change, reason
):
    snapshot, path, _, _ = prepared
    payload = json.loads(path.read_text(encoding="utf-8"))
    if change == "duplicate":
        payload["rows"].append(dict(payload["rows"][0]))
    else:
        payload["rows"][0]["latitude"] = "91"
    payload["row_count"] = len(payload["rows"])
    payload["rows_sha256"] = _digest(payload["rows"])
    path.write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ValueError, match=reason):
        snapshot.restore(path)


def test_export_requires_complete_preparation(prepared, tmp_path):
    snapshot, _, db, _ = prepared
    with db.session.begin() as session:
        session.delete(session.get(SchoolCoordinate, 1))
    with pytest.raises(ValueError, match="every block and school"):
        snapshot.export(tmp_path / "partial.json")
