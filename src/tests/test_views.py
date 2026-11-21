"""The read-only views over the BCNF relations."""

from decimal import Decimal

from sqlalchemy import inspect, select

from hdbms.models.schema import (
    Base,
    DwellingStock,
    HdbBlock,
    PropertyInformation,
    ResaleTransaction,
    School,
    SchoolCoordinate,
    SchoolLocation,
    block_address,
    sale_details,
    school_profile,
)

VIEW_NAMES = {"block_address", "sale_details", "school_profile"}
FLAGS = dict(
    residential=True,
    commercial=False,
    market_hawker=False,
    miscellaneous=False,
    multistorey_carpark=False,
    precinct_pavilion=False,
)


def sale(block_id, price):
    return ResaleTransaction(
        block_id=block_id,
        registration_month="2017-01",
        flat_type="4 ROOM",
        storey_lower=10,
        storey_upper=12,
        floor_area_sqm=Decimal("80"),
        flat_model="Improved",
        lease_commence_year=1980,
        remaining_lease_months=700,
        resale_price=Decimal(price),
    )


def test_setup_creates_views_not_tables_and_can_run_again(db):
    Base.metadata.create_all(db.engine)
    database = inspect(db.engine)
    assert set(database.get_view_names()) == VIEW_NAMES
    assert not VIEW_NAMES & set(database.get_table_names())


def test_block_address_joins_the_street_and_town(db):
    with db.session() as session:
        row = session.execute(select(block_address)).one()
    assert (row.blk_no, row.street_name, row.bldg_contract_town, row.town) == (
        "406",
        "ANG MO KIO AVE 10",
        "AMK",
        "ANG MO KIO",
    )


def test_school_profile_keeps_schools_without_coordinates(db):
    with db.session.begin() as session:
        mapped = SchoolLocation(postal_code="560406", address="1 MAPPED RD")
        unmapped = SchoolLocation(postal_code="560407", address="2 OTHER RD")
        session.add_all([mapped, unmapped])
        session.flush()
        session.add_all(
            [
                School(school_name="MAPPED", location_id=mapped.location_id),
                School(
                    school_name="UNMAPPED", location_id=unmapped.location_id
                ),
                SchoolCoordinate(
                    location_id=mapped.location_id,
                    latitude=Decimal("1.36"),
                    longitude=Decimal("103.85"),
                    lookup_address="560406",
                    status="matched",
                ),
            ]
        )
    s = school_profile.c
    with db.session() as session:
        rows = session.execute(
            select(s.school_name, s.postal_code, s.coordinate_status).order_by(
                s.school_name
            )
        ).all()
    assert [tuple(row) for row in rows] == [
        ("MAPPED", "560406", "matched"),
        ("UNMAPPED", "560407", None),
    ]


def test_sale_details_adds_address_property_facts_and_measures(db):
    with db.session.begin() as session:
        session.add(HdbBlock(street_id=1, blk_no="82"))
        session.add(
            PropertyInformation(
                block_id=1, max_floor_lvl=12, year_completed=1979, **FLAGS
            )
        )
        session.flush()
        session.add_all(
            [
                DwellingStock(
                    block_id=1,
                    dwelling_type=kind,
                    tenure="sold",
                    unit_count=count,
                )
                for kind, count in (("3room", 40), ("4room", 60))
            ]
            + [sale(1, "400000"), sale(2, "320000")]
        )
    s = sale_details.c
    with db.session() as session:
        described, bare = session.execute(
            select(sale_details).order_by(s.resale_id)
        ).all()
    assert (described.blk_no, described.street_name, described.town) == (
        "406",
        "ANG MO KIO AVE 10",
        "ANG MO KIO",
    )
    assert described.property_block_id == 1
    assert described.year_completed == 1979
    assert described.total_dwelling_units == 100
    assert float(described.price_per_sqm) == 5000
    # A sold block without property information keeps its sale.
    assert bare.blk_no == "82"
    assert bare.property_block_id is None
    assert bare.total_dwelling_units is None
    assert float(bare.price_per_sqm) == 4000


def test_setup_adds_indexes_missing_from_an_existing_table(db):
    from hdbms.database.setup import initialise_relational

    name = "ix_resale_transaction_resale_price"
    with db.engine.begin() as connection:
        connection.exec_driver_sql(f"DROP INDEX {name}")
        initialise_relational(connection)
        indexes = inspect(connection).get_indexes("resale_transaction")
    assert name in {index["name"] for index in indexes}
