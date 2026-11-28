from types import SimpleNamespace

import pytest
from pymongo.errors import ConnectionFailure
from sqlalchemy import literal, select

from hdbms.database.locations import LocationRepository, great_circle_metres
from hdbms.models.schema import BlockCoordinate
from hdbms.services.amenities import AmenityService

from conftest import AmenityCollection


Collection = AmenityCollection


def test_stations_come_from_the_stored_summary(db):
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
    station = {"name": "TEST STATION", "distance_metres": 50}
    db.mongo = {
        "hawker_centres": Collection([]),
        "mrt_exits": Collection(docs),
        "station_summary": Collection([station]),
    }
    result = AmenityService(LocationRepository(db)).nearby(1)
    assert len(result["amenities"]) == 2
    assert result["stations"] == [station]
    stages = db.mongo["station_summary"].pipelines[0]
    assert stages[0]["$geoNear"]["maxDistance"] == 1000
    assert stages[0]["$geoNear"]["key"] == "geometry"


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
        for key in ("hawker_centres", "mrt_exits", "station_summary")
    }
    result = AmenityService(LocationRepository(db)).nearby(1)
    assert result["location"]
    assert result["collection_available"] == {
        "hawker_centres": False,
        "mrt_exits": False,
    }
    assert len(result["notices"]) == 2
    assert result["accessibility"]["mrt_stations"]["status"] == "unavailable"
    assert result["accessibility"]["hawker_centres"]["status"] == "unavailable"


def test_accessibility_exact_boundaries_and_station_count(db):
    station = Collection(
        [
            {"distance_metres": distance}
            for distance in (0, 500, 1000, 2000, 2001)
        ]
    )
    db.mongo = {"station_summary": station}
    counts = LocationRepository(db).accessibility_counts(
        "station_summary", 103.8, 1.3
    )
    assert counts == [2, 3, 4]
    pipeline = station.pipelines[0]
    assert pipeline[0]["$geoNear"]["maxDistance"] == 2000
    assert pipeline[0]["$geoNear"]["key"] == "geometry"
    assert pipeline[1]["$group"]["within_500m"]["$sum"]["$cond"][0] == {
        "$lte": ["$distance_metres", 500]
    }


@pytest.mark.parametrize(
    "point,expected",
    [((1.3, 103.8), 0), ((0, 1), 111195), ((1.31, 103.8), 1112)],
)
def test_database_measures_great_circle_metres(db, point, expected):
    origin = (0, 0) if point == (0, 1) else (1.3, 103.8)
    distance = great_circle_metres(
        literal(point[0]), literal(point[1]), *origin
    )
    with db.engine.connect() as connection:
        measured = connection.scalar(select(distance))
    assert measured == pytest.approx(expected, rel=0.001, abs=0.01)
