"""Opt-in integration tests; restrict write tests to isolated databases.

HDBMS_INTEGRATION enables these tests but does not redirect database writes.
The documented project-database command excludes every write-capable test.
"""

import os
import statistics
import time
import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from hdbms.config import ROOT, Settings
from hdbms.database.audit import AuditRepository
from hdbms.database.connections import Database
from hdbms.database.imports import ImportRepository
from hdbms.services.imports import Importer
from hdbms.services.audit import DataAuditService
from hdbms.services.source_data import read_json
from hdbms.database.queries import Queries
from hdbms.database.locations import LocationRepository
from hdbms.api import create_app
from hdbms.services.amenities import AmenityService
from hdbms.services.analysis import AnalysisService
from hdbms.models.records import SearchFilters
from hdbms.models.schema import (
    BlockCoordinate,
    HdbBlock,
    Language,
    PropertyInformation,
    ResaleTown,
    ResaleTransaction,
    School,
    SchoolLanguage,
    Street,
    block_address,
    sale_details,
    school_profile,
)
from hdbms.database.records import RecordRepository
from hdbms.services.administration import AdministrationService

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(
        os.getenv("HDBMS_INTEGRATION") != "1",
        reason="Local integration checks are opt-in.",
    ),
]

TRANSACTION_COUNT = read_json(
    ROOT / "datasets/transactions_2022_correction.json"
)["corrected_rows"]


@pytest.fixture(scope="module")
def database():
    settings = Settings.load()
    db = Database(settings)
    yield db
    db.close()


def test_import_counts_and_rerun(database):
    with database.session() as session:
        for model, expected in [
            (ResaleTransaction, TRANSACTION_COUNT),
            (PropertyInformation, 13357),
            (School, 337),
        ]:
            assert (
                session.scalar(select(func.count()).select_from(model))
                == expected
            )
    assert database.mongo.hawker_centres.count_documents({}) == 129
    assert database.mongo.mrt_exits.count_documents({}) == 613
    importer = Importer(ImportRepository(database), ROOT / "datasets")
    assert "skipped" in importer.relational()
    assert "skipped" in importer.amenities("hawker_centres")
    assert "skipped" in importer.amenities("mrt_exits")


def test_full_source_snapshot_reconciles(database):
    report = DataAuditService(
        AuditRepository(database), ROOT / "datasets"
    ).run()
    assert report.passed, "\n".join(report.lines())
    assert len(report.checks) == 53
    assert any("required source values" in note for note in report.notes)
    assert any("Optional source null counts" in note for note in report.notes)


def test_queries_and_source_exceptions(database):
    queries = Queries(database)
    start = time.monotonic()
    count = queries.count(SearchFilters())
    rows = queries.search(SearchFilters())
    assert count == TRANSACTION_COUNT and len(rows) == 50
    assert rows[0]["registration_month"] == "2026-09"
    missing = queries.search(
        SearchFilters(street_name="MACPHERSON LANE"), page_size=200
    )
    missing = [r for r in missing if r["blk_no"] == "82"]
    assert missing and all(r["property_block_id"] is None for r in missing)
    assert queries.summaries(SearchFilters(), by="town")
    months = queries.summaries(SearchFilters())
    # LAG() OVER: each month compares its median with the previous one.
    assert months[0]["median_change_percent"] is None
    for before, after in zip(months, months[1:]):
        expected = (
            (after["median_price"] - before["median_price"])
            / before["median_price"]
            * 100
        )
        assert after["median_change_percent"] == pytest.approx(
            expected, abs=0.01
        )
    with database.session() as session:
        years = session.scalars(
            select(ResaleTransaction.lease_commence_year)
            .distinct()
            .join(HdbBlock)
            .join(Street)
            .where(
                HdbBlock.blk_no == "37", Street.street_name == "TEBAN GDNS RD"
            )
        ).all()
        assert set(years) == {1966, 1981}
    print(f"Full search and summaries: {time.monotonic() - start:.2f}s")


def test_filter_options_api_uses_imported_postgres_choices(database):
    analysis = AnalysisService(Queries(database), None)
    response = create_app(analysis).test_client().get("/api/filter-options")

    assert response.status_code == 200
    choices = analysis.choices()
    streets_by_town = choices.pop("streets_by_town")
    assert response.json == {
        name: [value for value in values if value is not None and value != ""]
        for name, values in choices.items()
    } | {"streets_by_town": streets_by_town}
    assert "ANG MO KIO" in response.json["town"]
    assert "4 ROOM" in response.json["flat_type"]
    # Each town lists only its own streets.
    assert "YISHUN RING RD" in streets_by_town["YISHUN"]
    assert "ANCHORVALE DR" not in streets_by_town["YISHUN"]
    assert set(response.json["town"]) == set(streets_by_town)


def test_views_cover_every_base_row(database):
    """Each view keeps one row per block, sale, or school in PostgreSQL."""
    with database.session() as session:
        for view, table in (
            (block_address, HdbBlock),
            (sale_details, ResaleTransaction),
            (school_profile, School),
        ):
            counts = [
                session.scalar(select(func.count()).select_from(source))
                for source in (view, table)
            ]
            assert counts[0] == counts[1] > 0, view.name


def test_viewer_service_cannot_write(database, auth, transaction):
    admin = AdministrationService(RecordRepository(database), auth)
    with pytest.raises(PermissionError):
        admin.save("transactions", transaction)
    with pytest.raises(PermissionError):
        admin.remove("hawker_centres", -1, confirmed=True)


def test_mongo_nearby_queries(database):
    point = database.mongo.mrt_exits.find_one()["geometry"]
    results = list(
        database.mongo.mrt_exits.aggregate(
            [
                {
                    "$geoNear": {
                        "near": point,
                        "key": "geometry",
                        "distanceField": "distance",
                        "maxDistance": 1000,
                        "spherical": True,
                    }
                }
            ]
        )
    )
    distances = [r["distance"] for r in results]
    assert distances[0] == pytest.approx(0, abs=0.01)
    assert distances == sorted(distances)
    assert max(distances) <= 1000


def test_stored_stations_sit_at_their_nearest_exit(database):
    lon, lat = database.mongo.mrt_exits.find_one()["geometry"]["coordinates"]
    locations = LocationRepository(database)
    exits = locations.nearby_documents("mrt_exits", lon, lat, 2000)
    stations = locations.nearby_stations(lon, lat, 2000)
    nearest: dict[str, float] = {}
    for item in exits:
        name = item["properties"]["STATION_NA"]
        nearest[name] = min(
            nearest.get(name, item["distance_metres"]),
            item["distance_metres"],
        )
    assert exits and len(stations) == len(nearest) <= len(exits)
    assert {row["name"]: row["distance_metres"] for row in stations} == (
        pytest.approx(nearest)
    )
    distances = [row["distance_metres"] for row in stations]
    assert distances == sorted(distances)


def test_sql_and_nosql_answer_the_same_proximity_question(database):
    from sqlalchemy import text

    from hdbms.database.comparison import AmenityComparison

    lon, lat = database.mongo.mrt_exits.find_one()["geometry"]["coordinates"]
    with AmenityComparison(database) as both:
        for name in ("hawker_centres", "mrt_exits"):
            mongo = both.mongo_nearest(name, lon, lat, 3000)
            sql = both.sql_nearest(name, lon, lat, 3000)
            assert [key for key, _ in mongo] == [key for key, _ in sql]
            assert [value for _, value in mongo] == pytest.approx(
                [value for _, value in sql], abs=0.001
            )
            assert both.mongo_count(name, lon, lat, 3000) == len(mongo)
            assert both.sql_count(name, lon, lat, 3000) == len(sql)
    with database.engine.connect() as connection:
        assert not connection.scalar(
            text("SELECT to_regclass('pg_temp.amenity_point') IS NOT NULL")
        )


def test_nearby_api_combines_existing_postgres_and_mongo_data(database):
    with database.session() as session:
        block_id = session.scalar(
            select(BlockCoordinate.block_id)
            .where(BlockCoordinate.status == "matched")
            .order_by(BlockCoordinate.block_id)
            .limit(1)
        )
    locations = LocationRepository(database)
    analysis = AnalysisService(Queries(database), AmenityService(locations))
    response = (
        create_app(analysis)
        .test_client()
        .get(f"/api/blocks/{block_id}/nearby?radius_m=1000")
    )

    assert response.status_code == 200
    data = response.json
    assert data["block"]["block_id"] == block_id
    assert data["location"] is not None
    assert data["summary"]["mrt_exits"]["status"] == "complete"
    assert data["summary"]["hawker_centres"]["status"] == "complete"
    assert data["summary"]["mrt_stations"]["count"] == len(data["stations"])
    coverage = data["school_coordinate_coverage"]
    assert coverage["mapped"] + coverage["unmapped"] == coverage["total"]
    assert (
        data["summary"]["mrt_stations"]["count"]
        <= data["summary"]["mrt_exits"]["count"]
    )


def test_compare_api_combines_existing_postgres_and_mongo_data(database):
    with database.session() as session:
        identifiers = session.scalars(
            select(ResaleTransaction.resale_id)
            .join(
                BlockCoordinate,
                ResaleTransaction.block_id == BlockCoordinate.block_id,
            )
            .where(BlockCoordinate.status == "matched")
            .order_by(ResaleTransaction.resale_id.desc())
            .limit(2)
        ).all()
    assert len(identifiers) == 2
    locations = LocationRepository(database)
    analysis = AnalysisService(Queries(database), AmenityService(locations))
    client = create_app(analysis).test_client()
    response = client.get(
        "/api/compare?ids="
        + ",".join(str(identifier) for identifier in identifiers)
        + "&radius_m=1000"
    )

    assert response.status_code == 200
    assert [item["sale"]["resale_id"] for item in response.json["items"]] == (
        identifiers
    )
    for item in response.json["items"]:
        detail = client.get(
            f"/api/transactions/{item['sale']['resale_id']}"
        ).json
        # Sale details also list the block's unit mix; Compare does not.
        if detail["property"] is not None:
            detail["property"].pop("dwelling_mix")
        assert {key: item[key] for key in ("sale", "block", "property")} == (
            detail
        )
        summary = item["proximity"]["summary"]
        assert summary["mrt_exits"]["status"] == "complete"
        assert summary["hawker_centres"]["status"] == "complete"
        assert (
            summary["mrt_stations"]["count"] <= summary["mrt_exits"]["count"]
        )


def test_trends_api_reconciles_filtered_totals_and_missing_towns(database):
    class UnavailableMongo:
        def __getattr__(self, _name):
            raise AssertionError("Trends must not query MongoDB.")

    analysis = AnalysisService(Queries(database), UnavailableMongo())
    client = create_app(analysis).test_client()
    for query in (
        "by=month",
        "by=town",
        "by=month&completed_from=1990&residential=true",
        "by=town&completed_from=1990&residential=true",
        "by=town&residential=false",
        "by=month&lease_min_months=600",
        "by=month&street_name=MACPHERSON%20LANE",
    ):
        response = client.get(f"/api/trends?{query}")
        filters = query.partition("&")[2]
        search = client.get(f"/api/transactions?{filters}")
        assert response.status_code == search.status_code == 200
        assert sum(row["transactions"] for row in response.json["items"]) == (
            search.json["total"]
        )

    empty = client.get("/api/trends?town=NO%20SUCH%20TOWN")
    assert empty.status_code == 200
    assert empty.json == {"by": "month", "items": []}

    town_groups = client.get("/api/trends?by=town").json["items"]
    with database.session() as session:
        missing_towns = session.scalar(
            select(func.count())
            .select_from(ResaleTransaction)
            .join(HdbBlock)
            .join(Street)
            .outerjoin(
                ResaleTown,
                Street.bldg_contract_town == ResaleTown.bldg_contract_town,
            )
            .where(ResaleTown.town.is_(None))
        )
    assert (
        sum(row["transactions"] for row in town_groups if row["town"] is None)
        == missing_towns
    )


def test_trends_api_median_matches_recorded_postgres_prices(database):
    filters = (
        "by=month&town=ANG%20MO%20KIO" "&month_from=2017-01&month_to=2017-01"
    )
    analysis = AnalysisService(Queries(database), None)
    response = create_app(analysis).test_client().get(f"/api/trends?{filters}")
    with database.session() as session:
        prices = session.scalars(
            select(ResaleTransaction.resale_price)
            .join(HdbBlock)
            .join(Street)
            .join(
                ResaleTown,
                Street.bldg_contract_town == ResaleTown.bldg_contract_town,
            )
            .where(
                ResaleTown.town == "ANG MO KIO",
                ResaleTransaction.registration_month == "2017-01",
            )
            .order_by(ResaleTransaction.resale_price)
        ).all()

    assert response.status_code == 200
    assert len(response.json["items"]) == 1
    item = response.json["items"][0]
    assert len(prices) == item["transactions"]
    assert type(item["transactions"]) is int
    for measure in ("mean_price", "median_price", "mean_price_per_sqm"):
        assert type(item[measure]) is float
    assert item["median_price"] == pytest.approx(
        float(statistics.median(prices))
    )


def test_insights_api_combines_named_amenity_and_postgres_prices(database):
    locations = LocationRepository(database)
    analysis = AnalysisService(Queries(database), None, locations)
    client = create_app(analysis).test_client()
    choices = client.get("/api/insights/places")

    assert choices.status_code == 200
    yishun_mrt = {
        "name": "YISHUN MRT STATION",
        "kind": "MRT station",
    }
    assert yishun_mrt in choices.json["items"]

    response = client.get(
        "/api/insights",
        query_string={
            "place": yishun_mrt["name"],
            "kind": yishun_mrt["kind"],
            "flat_type": "4 ROOM",
            "month_from": "2020-01",
        },
    )

    assert response.status_code == 200
    data = response.json
    assert data["place"]["kind"] == "MRT station"
    assert data["radius_metres"] == 5000
    assert len(data["items"]) == 4
    assert data["coverage"]["total"] >= data["coverage"]["mapped"]
    assert data["coverage"]["mapped"] >= data["coverage"]["within_radius"]
    assert sum(item["transactions"] for item in data["items"]) == (
        data["coverage"]["within_radius"]
    )
    for item in data["items"]:
        assert item["distance_min_metres"] < item["distance_max_metres"]
        assert item["transactions"] >= item["blocks"]


def test_best_match_combines_postgres_and_mongo_scores(database):
    locations = LocationRepository(database)
    analysis = AnalysisService(Queries(database), None, locations)

    response = (
        create_app(analysis)
        .test_client()
        .get(
            "/api/transactions",
            query_string={
                "sort": "best_match",
                "priority": "balanced",
                "town": "BEDOK",
                "flat_type": "4 ROOM",
                "month_from": "2024-01",
                "page_size": 50,
            },
        )
    )

    assert response.status_code == 200
    data = response.json
    assert data["best_match_available"] is True
    scores = [item["match_score"] for item in data["items"]]
    scored = [score for score in scores if score is not None]
    assert scored
    # Scored blocks come first, best first; unscored sales follow.
    assert scores[: len(scored)] == sorted(scored, reverse=True)
    top = data["top_blocks"]
    assert 0 < len(top) <= 5
    assert top[0]["score"] == scores[0]
    assert top[0]["transactions"] >= 3
    # Within a block, the cheapest sale comes first.
    first_block = [
        item["resale_price"]
        for item in data["items"]
        if item["block_id"] == top[0]["block_id"]
    ]
    assert first_block == sorted(first_block)
    for item in data["items"][: len(scored)]:
        assert set(item["match_components"]) == {
            "price",
            "lease",
            "mrt",
            "school",
            "hawker",
        }


def test_best_match_is_unavailable_for_an_unfiltered_search(database):
    analysis = AnalysisService(
        Queries(database), None, LocationRepository(database)
    )

    response = (
        create_app(analysis)
        .test_client()
        .get("/api/transactions?sort=best_match&page_size=5")
    )

    assert response.status_code == 200
    assert response.json["best_match_available"] is False
    assert "match_score" not in response.json["items"][0]


def test_postgres_crud_rollback(database, auth, signed_in, transaction):
    with database.engine.connect() as connection:
        outer = connection.begin()
        db = SimpleNamespace(
            session=sessionmaker(
                bind=connection,
                join_transaction_mode="create_savepoint",
                expire_on_commit=False,
            )
        )
        try:
            admin = AdministrationService(RecordRepository(db), auth)
            identifier = admin.save("transactions", transaction)
            assert (
                admin.read("transactions", identifier)["town"] == "ANG MO KIO"
            )
            transaction["resale_price"] = "240000"
            admin.save("transactions", transaction, identifier)
            assert (
                admin.read("transactions", identifier)["resale_price"]
                == "240000.00"
            )
            admin.remove("transactions", identifier, True)
            code = f"ROLLBACK-{uuid.uuid4().hex}"
            with pytest.raises(IntegrityError):
                with db.session.begin() as session:
                    session.add(Language(language_code=code))
                    session.flush()
                    session.add(
                        SchoolLanguage(school_id=-1, language_code=code)
                    )
                    session.flush()
            with db.session() as session:
                assert session.get(Language, code) is None
        finally:
            outer.rollback()


def test_mongo_crud_only_generated_record(database, auth, signed_in):
    identifier = 1_000_000_000 + (uuid.uuid4().int % 1_000_000_000)
    feature: dict = {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [103.8, 1.3]},
        "properties": {"OBJECTID": identifier, "NAME": f"TEST-{uuid.uuid4()}"},
    }
    admin = AdministrationService(RecordRepository(database), auth)
    assert (
        database.mongo.hawker_centres.find_one({"source_id": identifier})
        is None
    )
    created = False
    try:
        admin.save("hawker_centres", feature)
        created = True
        original_name = feature["properties"]["NAME"]
        feature["properties"]["NAME"] = 123
        with pytest.raises(ValueError, match="must be text"):
            admin.save("hawker_centres", feature, identifier)
        assert (
            admin.read("hawker_centres", identifier)["properties"]["NAME"]
            == original_name
        )
        from pymongo.errors import OperationFailure

        with pytest.raises(OperationFailure):
            database.mongo.hawker_centres.update_one(
                {"source_id": identifier}, {"$set": {"properties.NAME": 123}}
            )
        assert (
            admin.read("hawker_centres", identifier)["properties"]["NAME"]
            == original_name
        )
        feature["properties"]["NAME"] = "Updated integration test record"
        admin.save("hawker_centres", feature, identifier)
        assert admin.read("hawker_centres", identifier)["properties"][
            "NAME"
        ].startswith("Updated")
        admin.remove("hawker_centres", identifier, True)
        created = False
    finally:
        if created:
            database.mongo.hawker_centres.delete_one(
                {"source_id": identifier, "properties.OBJECTID": identifier}
            )


def test_initial_setup_in_rolled_back_schema(database):
    from sqlalchemy import inspect
    from hdbms.database.setup import initialise_relational

    name = "setup_test_" + uuid.uuid4().hex
    with database.engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.exec_driver_sql(f"CREATE SCHEMA {name}")
            connection.exec_driver_sql(f"SET LOCAL search_path TO {name}")
            initialise_relational(connection)
            initialise_relational(connection)
            inspector = inspect(connection)
            assert len(inspector.get_table_names(schema=name)) == 16
            assert set(inspector.get_view_names(schema=name)) == {
                "block_address",
                "sale_details",
                "school_profile",
            }
            constraints = inspector.get_check_constraints(
                "school_location", schema=name
            )
            assert any(c["name"] == "valid_postal" for c in constraints)
            constraints = inspector.get_check_constraints(
                "resale_transaction", schema=name
            )
            assert any(c["name"] == "valid_month" for c in constraints)
        finally:
            transaction.rollback()


@pytest.mark.parametrize(
    "kind,total",
    [
        ("transactions", TRANSACTION_COUNT),
        ("properties", 13357),
        ("schools", 337),
        ("hawker_centres", 129),
        ("mrt_exits", 613),
    ],
)
def test_admin_pagination_across_all_datasets(
    database, auth, signed_in, kind, total
):
    admin = AdministrationService(RecordRepository(database), auth)
    first, more = admin.browse(kind)
    assert more and len(first) == 50
    second, more = admin.browse(kind, page=2)
    assert more and len(second) == 50
    first_ids, second_ids = [r["id"] for r in first], [r["id"] for r in second]
    assert first_ids == sorted(first_ids)
    assert second_ids == sorted(second_ids)
    assert max(first_ids) < min(second_ids)
    last, more = admin.browse(kind, page=(total + 49) // 50)
    assert not more
    assert len(last) == (total % 50 or 50)
