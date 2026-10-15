from types import SimpleNamespace

from pymongo.errors import ConnectionFailure

from hdbms.database.locations import LocationRepository
from hdbms.models.schema import BlockCoordinate
from hdbms.services.amenities import AmenityService


class Collection:
    def __init__(self, items):
        self.items = items

    def aggregate(self, _):
        return iter(self.items)


def test_station_grouping_uses_nearest_exit(db):
    with db.session.begin() as session:
        session.add(
            BlockCoordinate(
                block_id=1,
                latitude=1.3,
                longitude=103.8,
                status="matched",
                lookup_address="406 ANG MO KIO AVE 10",
            )
        )
    docs = [
        dict(
            source_id=i,
            geometry={"coordinates": [103.8, 1.3]},
            properties={
                "STATION_NA": "TEST STATION",
                "EXIT_CODE": f"Exit {i}",
            },
            distance_metres=distance,
        )
        for i, distance in [(1, 100), (2, 50)]
    ]
    db.mongo = {
        "hawker_centres": Collection([]),
        "mrt_exits": Collection(docs),
    }
    result = AmenityService(LocationRepository(db)).nearby(1)
    assert len(result["amenities"]) == 2
    assert result["stations"] == [
        {"name": "TEST STATION", "distance_metres": 50}
    ]


def test_missing_coordinates_are_distinct_from_empty_result(db):
    result = AmenityService(LocationRepository(db)).nearby(1)
    assert result["location"] is None
    assert result["notices"]


def test_mongo_outage_keeps_location_available(db):
    def fail(_):
        raise ConnectionFailure("test outage")

    with db.session.begin() as session:
        session.add(
            BlockCoordinate(
                block_id=1,
                latitude=1.3,
                longitude=103.8,
                status="matched",
                lookup_address="406 ANG MO KIO AVE 10",
            )
        )
    db.mongo = {
        key: SimpleNamespace(aggregate=fail)
        for key in ("hawker_centres", "mrt_exits")
    }
    result = AmenityService(LocationRepository(db)).nearby(1)
    assert result["location"]
    assert result["collection_available"] == {
        "hawker_centres": False,
        "mrt_exits": False,
    }
    assert len(result["notices"]) == 2
