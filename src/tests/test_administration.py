from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

from hdbms.models.schema import (
    Language,
    ResaleTransaction,
    School,
    SchoolContact,
    SchoolCoordinate,
    SchoolLanguage,
    SchoolLocation,
)
from hdbms.database.records import RecordRepository
from hdbms.errors import StaleSummary
from hdbms.models.records import SearchFilters
from hdbms.services.administration import AdministrationService
from hdbms.services.source_data import example_record

from conftest import RecordingMongo


@pytest.mark.parametrize(
    "kind,field",
    [
        ("transactions", "flat_type"),
        ("transactions", "flat_model"),
        ("transactions", "block"),
        ("properties", "street"),
        ("properties", "bldg_contract_town"),
        ("schools", "school_name"),
        ("schools", "address"),
        ("schools", "url_address"),
        ("schools", "telephone_no"),
        ("schools", "principal_name"),
        ("schools", "mothertongue1_code"),
    ],
)
@pytest.mark.parametrize(
    "value", [{"invalid": "object"}, ["array"], 123, True]
)
def test_invalid_text_cannot_create_or_update_records(
    db, auth, signed_in, transaction, school, kind, field, value
):
    admin = AdministrationService(RecordRepository(db), auth)
    if kind == "properties":
        payload = example_record(kind)
        payload.update(
            blk_no="406", street="ANG MO KIO AVE 10", bldg_contract_town="AMK"
        )
    else:
        payload = transaction if kind == "transactions" else school
    invalid = dict(payload, **{field: value})
    with pytest.raises(ValueError, match="Expected text"):
        admin.save(kind, invalid)
    assert admin.browse(kind) == ([], False)

    identifier = admin.save(kind, payload)
    original = admin.read(kind, identifier)
    with pytest.raises(ValueError, match="Expected text"):
        admin.save(kind, invalid, identifier)
    assert admin.read(kind, identifier) == original
    assert len(admin.browse(kind)[0]) == 1


def test_unauthorised_writes_never_reach_database(db, auth, transaction):
    admin = AdministrationService(RecordRepository(db), auth)
    with pytest.raises(PermissionError):
        admin.save("transactions", transaction)
    with pytest.raises(PermissionError):
        admin.remove("transactions", 1, True)
    with db.session() as session:
        assert (
            session.scalar(select(func.count()).select_from(ResaleTransaction))
            == 0
        )


def test_transaction_crud_and_duplicate_preservation(
    db, auth, signed_in, transaction
):
    admin = AdministrationService(RecordRepository(db), auth)
    first = admin.save("transactions", transaction)
    second = admin.save("transactions", transaction)
    assert first != second
    changed = admin.read("transactions", first)
    changed["resale_price"] = "250000"
    admin.save("transactions", changed, first)
    assert admin.read("transactions", first)["resale_price"] == "250000.00"
    assert admin.read("transactions", second)["resale_price"] == "232000.00"
    with pytest.raises(ValueError, match="Confirm"):
        admin.remove("transactions", first)
    admin.remove("transactions", first, confirmed=True)
    with pytest.raises(ValueError, match="not found"):
        admin.read("transactions", first)


def test_invalid_edit_preserves_original(db, auth, signed_in, transaction):
    admin = AdministrationService(RecordRepository(db), auth)
    identifier = admin.save("transactions", transaction)
    transaction["town"] = "WRONG TOWN"
    with pytest.raises(ValueError):
        admin.save("transactions", transaction, identifier)
    assert admin.read("transactions", identifier)["town"] == "ANG MO KIO"


def test_school_update_invalidates_coordinates_and_cascades_owned_rows(
    db, auth, signed_in, school
):
    admin = AdministrationService(RecordRepository(db), auth)
    identifier = admin.save("schools", school)
    with db.session.begin() as session:
        school_row = session.get(School, identifier)
        session.add(
            SchoolCoordinate(
                location_id=school_row.location_id,
                latitude=1.3,
                longitude=103.8,
                status="matched",
                lookup_address="088256",
            )
        )
    school["address"] = "2 TEST ROAD"
    admin.save("schools", school, identifier)
    with db.session() as session:
        coord = session.scalar(select(SchoolCoordinate))
        assert coord.status == "pending" and coord.latitude is None
    admin.remove("schools", identifier, True)
    with db.session() as session:
        assert not session.scalars(select(SchoolContact)).all()
        assert not session.scalars(select(SchoolLanguage)).all()
        assert (
            session.scalar(select(func.count()).select_from(SchoolLocation))
            == 1
        )


def test_shared_school_location_is_protected(db, auth, signed_in, school):
    admin = AdministrationService(RecordRepository(db), auth)
    first = admin.save("schools", school)
    school["school_name"] = "Another School"
    admin.save("schools", school)
    school["address"] = "3 TEST ROAD"
    with pytest.raises(ValueError, match="Shared"):
        admin.save("schools", school, first)
    assert admin.read("schools", first)["address"] == "1 TEST ROAD"


def test_logout_revokes_write_access(auth, signed_in):
    auth.require()
    auth.logout()
    with pytest.raises(PermissionError):
        auth.require()


def test_property_crud_preserves_block_and_transactions(
    db, auth, signed_in, transaction
):
    from hdbms.config import ROOT
    from hdbms.models.records import FILES
    from hdbms.services.source_data import read_csv
    from hdbms.models.schema import DwellingStock, HdbBlock

    admin = AdministrationService(RecordRepository(db), auth)
    resale_id = admin.save("transactions", transaction)
    payload = read_csv(ROOT / "datasets" / FILES["properties"])[0]
    payload.update(
        blk_no="406", street="ANG MO KIO AVE 10", bldg_contract_town="AMK"
    )
    identifier = admin.save("properties", payload)
    original = admin.read("properties", identifier)
    assert original["total_dwelling_units"] == 142
    payload["total_dwelling_units"] = "143"
    with pytest.raises(ValueError):
        admin.save("properties", payload, identifier)
    assert admin.read("properties", identifier)["total_dwelling_units"] == 142
    admin.remove("properties", identifier, True)
    with db.session() as session:
        assert session.get(HdbBlock, identifier) is not None
        assert not session.scalars(select(DwellingStock)).all()
        assert session.get(ResaleTransaction, resale_id) is not None


def test_school_postal_correction_keeps_location_and_invalidates_coordinates(
    db, auth, signed_in, school
):
    admin = AdministrationService(RecordRepository(db), auth)
    identifier = admin.save("schools", school)
    with db.session.begin() as session:
        location_id = session.get(School, identifier).location_id
        session.add(
            SchoolCoordinate(
                location_id=location_id,
                latitude=1.3,
                longitude=103.8,
                status="matched",
                lookup_address="088256",
            )
        )
    school["postal_code"] = "088257"
    admin.save("schools", school, identifier)
    assert admin.read("schools", identifier)["postal_code"] == "088257"
    with db.session() as session:
        assert session.get(School, identifier).location_id == location_id
        coordinate = session.get(SchoolCoordinate, location_id)
        assert coordinate.status == "pending"
        assert coordinate.latitude is None and coordinate.longitude is None
        assert len(session.scalars(select(SchoolLocation)).all()) == 1
        assert (
            session.scalar(select(func.count()).select_from(SchoolContact))
            == 1
        )


def test_shared_school_postal_correction_is_rejected(
    db, auth, signed_in, school
):
    admin = AdministrationService(RecordRepository(db), auth)
    first = admin.save("schools", school)
    second = admin.save("schools", dict(school, school_name="Second School"))
    with pytest.raises(ValueError, match="Shared"):
        admin.save("schools", dict(school, postal_code="088257"), first)
    assert admin.read("schools", first)["postal_code"] == "088256"
    assert admin.read("schools", second)["postal_code"] == "088256"


def test_admin_browsing_reaches_all_matching_transactions(
    db, auth, signed_in, transaction
):
    admin = AdministrationService(RecordRepository(db), auth)
    identifiers = [admin.save("transactions", transaction) for _ in range(51)]
    first, more = admin.browse("transactions", "406 ANG MO KIO")
    assert more and len(first) == 50
    second, more = admin.browse("transactions", "406 ANG MO KIO", page=2)
    assert not more and len(second) == 1
    assert [row["id"] for row in first + second] == identifiers
    assert admin.browse("transactions", "NO MATCH") == ([], False)
    with pytest.raises(ValueError, match="pagination"):
        admin.browse("transactions", page=0)
    auth.logout()
    with pytest.raises(PermissionError):
        admin.browse("transactions", page=2)


def test_admin_search_matches_road_words_prices_and_months(
    db, auth, signed_in, transaction
):
    admin = AdministrationService(RecordRepository(db), auth)
    cheap = admin.save("transactions", transaction)
    dear = admin.save(
        "transactions",
        dict(transaction, month="2021-06", resale_price="300000"),
    )

    def found(text, **options):
        return [
            row["id"]
            for row in admin.browse("transactions", text, **options)[0]
        ]

    assert found("406 Ang Mo Kio Avenue 10") == [cheap, dear]
    assert found("300,000") == found("300000") == [dear]
    assert found("Jun 2021") == found("june 2021") == [dear]
    assert found("2021-06") == []
    assert found("Jan 2017 232,000") == [cheap]
    assert found("Jun 2021 232,000") == []
    assert found("", sort="price", order="desc") == [dear, cheap]
    assert found("", sort="price") == [cheap, dear]
    assert found("", sort="month", order="desc") == [dear, cheap]
    assert found("", sort="month") == [cheap, dear]
    assert found("", order="desc") == [dear, cheap]
    assert found("", filters=SearchFilters(price_min=250000)) == [dear]
    assert found("", filters=SearchFilters(month_to="2020-12")) == [cheap]
    with pytest.raises(ValueError, match="Minimum values"):
        found("", filters=SearchFilters(price_min=3e5, price_max=2e5))


def test_only_transactions_take_filters_and_sorts(db, auth, signed_in):
    admin = AdministrationService(RecordRepository(db), auth)
    for options in ({"sort": "cheapest"}, {"order": "down"}):
        with pytest.raises(ValueError, match="sort"):
            admin.browse("transactions", **options)
    for options in (
        {"sort": "month"},
        {"order": "desc"},
        {"filters": SearchFilters()},
    ):
        with pytest.raises(ValueError, match="Only resale"):
            admin.browse("schools", **options)


def test_school_search_matches_word_starts(db, auth, signed_in, school):
    admin = AdministrationService(RecordRepository(db), auth)
    identifier = admin.save("schools", school)
    name = school["school_name"].split()
    assert admin.browse("schools", name[0][:3])[0][0]["id"] == identifier
    assert admin.browse("schools", "NOSUCHSCHOOL") == ([], False)


def test_school_languages_fill_the_lookup_once(db, auth, signed_in, school):
    admin = AdministrationService(RecordRepository(db), auth)
    identifier = admin.save("schools", school)
    school["mothertongue2_code"] = "TAMIL"
    admin.save("schools", school, identifier)
    admin.remove("schools", identifier, True)
    with db.session() as session:
        assert set(session.scalars(select(Language.language_code))) == {
            "CHINESE",
            "MALAY",
            "TAMIL",
        }


@pytest.mark.parametrize(
    "kind,rebuilds", [("mrt_exits", 3), ("hawker_centres", 0)]
)
def test_admin_exit_changes_rebuild_the_station_summary(kind, rebuilds):
    mongo = RecordingMongo()
    repository = RecordRepository(SimpleNamespace(mongo=mongo))

    repository.save(kind, None, {"source_id": 7})
    repository.save(kind, None, {"source_id": 7}, 7)
    repository.remove(kind, 7)

    rebuilt = [
        args[0]
        for name, method, args in mongo.calls
        if (name, method) == ("mrt_exits", "aggregate")
    ]
    assert len(rebuilt) == rebuilds
    assert all(stages[-1] == {"$out": "station_summary"} for stages in rebuilt)


def test_a_failed_summary_rebuild_keeps_the_saved_exit():
    mongo = RecordingMongo(fail={"aggregate"})
    repository = RecordRepository(SimpleNamespace(mongo=mongo))

    with pytest.raises(StaleSummary) as raised:
        repository.save("mrt_exits", None, {"source_id": 7})

    assert raised.value.identifier == 7
    assert ("mrt_exits", "insert_one", ({"source_id": 7},)) in mongo.calls
