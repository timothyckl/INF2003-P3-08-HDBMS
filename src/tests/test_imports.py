"""Exercise first import and rerun through preparation and persistence."""

import csv
import json
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from hdbms.database.imports import ImportRepository
from hdbms.models.records import FILES
from hdbms.models.schema import Base, ResaleTransaction, School
from hdbms.services.imports import Importer, prepare_amenities
from hdbms.services.source_data import example_record

from conftest import RecordingMongo


def test_small_snapshot_import_and_rerun(tmp_path, transaction, school):
    property_row = example_record("properties")
    property_row.update(
        blk_no="406", street="ANG MO KIO AVE 10", bldg_contract_town="AMK"
    )
    for kind, rows in {
        "properties": [property_row],
        "transactions": [transaction, transaction],
        "schools": [school],
    }.items():
        with (tmp_path / FILES[kind]).open("w", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    engine = create_engine("sqlite:///:memory:")
    try:
        Base.metadata.create_all(engine)
        db = SimpleNamespace(session=sessionmaker(engine))
        importer = Importer(ImportRepository(db), tmp_path)
        assert importer.relational() == "Relational import complete."
        assert "skipped" in importer.relational()
        with db.session() as session:
            assert (
                session.scalar(
                    select(func.count()).select_from(ResaleTransaction)
                )
                == 2
            )
            assert (
                session.scalar(select(func.count()).select_from(School)) == 1
            )
    finally:
        engine.dispose()


def test_amenity_import_rejects_invalid_geojson_container(tmp_path):
    path = tmp_path / FILES["hawker_centres"]
    path.write_text(json.dumps({"type": "FeatureCollection"}))
    importer = Importer(SimpleNamespace(), tmp_path)
    with pytest.raises(ValueError, match="FeatureCollection"):
        importer.amenities("hawker_centres")


def test_amenity_import_reads_utf8_text(tmp_path):
    feature = example_record("hawker_centres")
    feature["properties"]["NAME"] = "Market\N{NO-BREAK SPACE}Centre"
    path = tmp_path / FILES["hawker_centres"]
    content = {"type": "FeatureCollection", "features": [feature]}
    path.write_bytes(json.dumps(content, ensure_ascii=False).encode("utf-8"))

    documents = prepare_amenities(path, "hawker_centres")

    assert (
        documents[0]["properties"]["NAME"] == "Market\N{NO-BREAK SPACE}Centre"
    )


def test_exit_import_rebuilds_the_station_summary_before_completing():
    mongo = RecordingMongo()
    repository = ImportRepository(SimpleNamespace(mongo=mongo))

    repository.amenities("mrt_exits", "digest", [{"source_id": 1}])

    calls = [(name, method) for name, method, _ in mongo.calls]
    rebuild = calls.index(("mrt_exits", "aggregate"))
    assert calls[rebuild + 1] == ("station_summary", "create_index")
    assert calls[-1] == ("import_runs", "update_one")
    assert rebuild < len(calls) - 1
