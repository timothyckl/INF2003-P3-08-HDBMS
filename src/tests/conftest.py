"""Isolated relational fixtures; never alter imported application records."""

from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from hdbms.models.schema import (
    Base,
    ContractTown,
    HdbBlock,
    ResaleTown,
    Street,
)
from hdbms.services.auth import AuthService


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    sessions = sessionmaker(engine, expire_on_commit=False)
    with sessions.begin() as session:
        session.add(ContractTown(bldg_contract_town="AMK"))
        session.flush()
        session.add(ResaleTown(town="ANG MO KIO", bldg_contract_town="AMK"))
        session.add(
            Street(street_name="ANG MO KIO AVE 10", bldg_contract_town="AMK")
        )
        session.flush()
        session.add(HdbBlock(street_id=1, blk_no="406"))
    yield SimpleNamespace(engine=engine, session=sessions)
    engine.dispose()


@pytest.fixture
def auth():
    return AuthService("admin", "test-password-long")


@pytest.fixture
def signed_in(auth):
    return auth.login("admin", "test-password-long")


@pytest.fixture
def transaction():
    return dict(
        month="2017-01",
        town="ANG MO KIO",
        flat_type="2 ROOM",
        block="406",
        street_name="ANG MO KIO AVE 10",
        storey_range="10 TO 12",
        floor_area_sqm="44",
        flat_model="Improved",
        lease_commence_date="1979",
        remaining_lease="61 years 04 months",
        resale_price="232000",
    )


@pytest.fixture
def school():
    return dict(
        school_name="Test School",
        postal_code="88256",
        address="1 TEST ROAD",
        dgp_code="TEST",
        zone_code="NORTH",
        telephone_no="12345678",
        principal_name="Principal",
        mothertongue1_code="CHINESE",
        mothertongue2_code="MALAY",
    )
