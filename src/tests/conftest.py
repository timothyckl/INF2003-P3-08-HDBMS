"""Isolated relational fixtures; never alter imported application records."""

from types import SimpleNamespace

import pytest
from pymongo.errors import ConnectionFailure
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


class RecordingMongo(dict):
    """Stands in for a MongoDB database and records every collection call.

    Calls return an empty lookup and an acknowledged one-document write;
    methods named in ``fail`` raise a connection failure instead.
    """

    def __init__(self, fail=()):
        super().__init__()
        self.calls = []
        self.fail = set(fail)

    def __missing__(self, name):
        return _RecordingCollection(self, name)


class _RecordingCollection:
    RESULTS = {"find_one": None, "estimated_document_count": 0}

    def __init__(self, mongo, name):
        self.mongo = mongo
        self.name = name

    def __getattr__(self, method):
        def call(*args, **_):
            self.mongo.calls.append((self.name, method, args))
            if method in self.mongo.fail:
                raise ConnectionFailure("mongo-secret")
            return self.RESULTS.get(
                method, SimpleNamespace(matched_count=1, deleted_count=1)
            )

        return call


class AmenityCollection:
    """Stands in for a MongoDB collection in the nearby pipelines.

    Items carry their distance; $geoNear's radius keeps the near ones.
    """

    def __init__(self, items=(), unavailable=False):
        self.items = items
        self.unavailable = unavailable
        self.pipelines = []

    def aggregate(self, pipeline):
        self.pipelines.append(pipeline)
        if self.unavailable:
            raise ConnectionFailure("mongo-secret")
        radius = pipeline[0]["$geoNear"]["maxDistance"]
        nearby = sorted(
            (item for item in self.items if item["distance_metres"] <= radius),
            key=lambda item: item["distance_metres"],
        )
        if len(pipeline) > 1 and "$group" in pipeline[1]:
            if not nearby:
                return iter([])
            group = pipeline[1]["$group"]
            return iter(
                [
                    {
                        key: sum(
                            item["distance_metres"]
                            <= expression["$sum"]["$cond"][0]["$lte"][1]
                            for item in nearby
                        )
                        for key, expression in group.items()
                        if key != "_id"
                    }
                ]
            )
        return iter(nearby)
