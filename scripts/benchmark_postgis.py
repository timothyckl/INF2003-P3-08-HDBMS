"""Optional three-way spatial benchmark on the same amenity points.

Supply HDBMS_BENCHMARK_POSTGRES_URL, HDBMS_BENCHMARK_MONGO_URL, and
HDBMS_BENCHMARK_POSTGIS_URL. The PostGIS URL must name a separate database.
Only the PostGIS database receives CREATE EXTENSION; comparison tables are
temporary and disappear when their connections close.
"""

import os
from statistics import median
from time import perf_counter

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from hdbms.config import Settings
from hdbms.database.comparison import AmenityComparison, _sql_scans
from hdbms.database.connections import Database
from hdbms.models.records import AMENITIES
from hdbms.services.performance import COMPARISON_RADII, _agree, _rows


CREATE_POINTS = """
CREATE TEMP TABLE amenity_point (
    collection text NOT NULL,
    source_id bigint NOT NULL,
    geom geometry(Point, 4326) NOT NULL,
    geog geography(Point, 4326) NOT NULL
) ON COMMIT PRESERVE ROWS
"""
INSERT_POINT = """
INSERT INTO amenity_point (collection, source_id, geom, geog)
SELECT :collection, :source_id, point, point::geography
FROM (SELECT ST_SetSRID(ST_MakePoint(:lon, :lat), 4326) AS point) AS position
"""
WHERE_NEAR = """
collection = :collection
AND ST_DWithin(
    geog,
    ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
    :radius * 1.01,
    false
)
AND ST_DistanceSphere(
    geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326), 6378100
) <= :radius
"""
NEAREST = (
    "SELECT source_id, ST_DistanceSphere(geom, "
    "ST_SetSRID(ST_MakePoint(:lon, :lat), 4326), 6378100) AS distance "
    f"FROM amenity_point WHERE {WHERE_NEAR} "
    "ORDER BY distance, source_id"
)
COUNT = f"SELECT count(*) FROM amenity_point WHERE {WHERE_NEAR}"


def _required_url(name):
    value = os.getenv(name)
    if not value:
        raise ValueError(f"Set {name} before running this opt-in benchmark.")
    return value


def _measure(call, runs):
    call()
    samples = []
    for _ in range(runs):
        started = perf_counter()
        call()
        samples.append((perf_counter() - started) * 1000)
    return median(samples)


def _postgis_answer(connection, statement, collection, lon, lat, radius):
    parameters = dict(collection=collection, lon=lon, lat=lat, radius=radius)
    result = connection.execute(text(statement), parameters)
    if statement == COUNT:
        return result.scalar_one()
    return [(row.source_id, row.distance) for row in result]


def run(runs=5):
    if not 1 <= runs <= 20:
        raise ValueError("Runs must be between 1 and 20.")
    postgres_url = _required_url("HDBMS_BENCHMARK_POSTGRES_URL")
    mongo_url = _required_url("HDBMS_BENCHMARK_MONGO_URL")
    postgis_url = _required_url("HDBMS_BENCHMARK_POSTGIS_URL")
    source = make_url(postgres_url)
    spatial_target = make_url(postgis_url)
    if (source.host, source.port, source.database) == (
        spatial_target.host,
        spatial_target.port,
        spatial_target.database,
    ):
        raise ValueError("PostGIS must use a separate database URL.")
    settings = Settings(postgres_url, mongo_url, "", "", "")
    db = Database(settings)
    postgis = create_engine(postgis_url, pool_pre_ping=True)
    try:
        station = db.mongo["station_summary"].find_one(
            {"name": "YISHUN MRT STATION"}, {"geometry": 1}
        )
        if station is None:
            raise ValueError("Yishun MRT station summary is missing.")
        lon, lat = station["geometry"]["coordinates"][0]
        points = [
            dict(
                collection=name,
                source_id=row["source_id"],
                lon=row["geometry"]["coordinates"][0],
                lat=row["geometry"]["coordinates"][1],
            )
            for name in AMENITIES
            for row in db.mongo[name].find({}, {"source_id": 1, "geometry": 1})
        ]
        with postgis.connect() as spatial, AmenityComparison(db) as baseline:
            spatial.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
            spatial.execute(text(CREATE_POINTS))
            spatial.execute(text(INSERT_POINT), points)
            spatial.execute(
                text("CREATE INDEX ON amenity_point USING gist (geog)")
            )
            spatial.execute(text("ANALYZE amenity_point"))
            print(f"Points: {len(points)}; {runs} runs after warm-up.")
            for radius in COMPARISON_RADII:
                for label, statement, mongo, sql in (
                    (
                        "nearest",
                        NEAREST,
                        baseline.mongo_nearest,
                        baseline.sql_nearest,
                    ),
                    (
                        "count",
                        COUNT,
                        baseline.mongo_count,
                        baseline.sql_count,
                    ),
                ):

                    def ask(call):
                        return [
                            call(name, lon, lat, radius) for name in AMENITIES
                        ]

                    def ask_spatial():
                        return [
                            _postgis_answer(
                                spatial, statement, name, lon, lat, radius
                            )
                            for name in AMENITIES
                        ]

                    mongo_answer = ask(mongo)
                    sql_answer = ask(sql)
                    spatial_answer = ask_spatial()
                    if not _agree(mongo_answer, sql_answer) or not _agree(
                        mongo_answer, spatial_answer
                    ):
                        raise AssertionError(
                            f"The {radius} m {label} answers differ."
                        )
                    timings = (
                        _measure(lambda: ask(mongo), runs),
                        _measure(lambda: ask(sql), runs),
                        _measure(ask_spatial, runs),
                    )
                    print(
                        f"{radius} m {label}: {_rows(mongo_answer)} rows, "
                        "answers agree; median ms MongoDB/SQL/PostGIS "
                        + "/".join(f"{value:.2f}" for value in timings)
                    )
            plan = spatial.scalar(
                text("EXPLAIN (ANALYZE, FORMAT JSON) " + COUNT),
                dict(
                    collection="mrt_exits",
                    lon=lon,
                    lat=lat,
                    radius=1000,
                ),
            )[0]
            print(
                "PostGIS count scans: " + ", ".join(_sql_scans(plan["Plan"]))
            )
            spatial.rollback()
    finally:
        postgis.dispose()
        db.close()


if __name__ == "__main__":
    run()
