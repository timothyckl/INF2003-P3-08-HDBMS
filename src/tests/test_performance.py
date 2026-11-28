"""Read-only benchmark measurements and output."""

from itertools import count
from types import SimpleNamespace

import pytest

from hdbms.models.keywords import Place
from hdbms.models.records import SearchFilters
from hdbms.services.performance import BenchmarkService


class BenchmarkQueries:
    def count(self, _filters):
        return 240807

    def search(self, *_args):
        return []

    def summaries(self, *_args):
        return []

    def map_blocks(self, *_args):
        return []

    def explain_proximity(self, filters, points, bands):
        assert filters == SearchFilters(
            town="YISHUN", flat_type="4 ROOM", month_from="2020-01"
        )
        assert points == ((1.429, 103.835),)
        assert bands == (500, 1000, 2000, 5000)
        return {
            "planning_ms": 1.0,
            "execution_ms": 80.0,
            "scans": ["Index Scan on resale_transaction"],
        }


class BenchmarkLocations:
    def nearby_documents(self, *_args):
        return []

    def explain_nearby(self, collection, lon, lat, radius):
        assert (collection, lon, lat, radius) == (
            "hawker_centres",
            103.835,
            1.429,
            2000,
        )
        return {
            "stage": "GEO_NEAR_2DSPHERE",
            "returned": 3,
            "keys_examined": 17,
            "documents_examined": 4,
            "execution_ms": 0,
        }


class BenchmarkAnalysis:
    def proximity_insights(self, *_args):
        return {
            "place": Place(
                "YISHUN MRT STATION",
                "MRT station",
                ((1.429, 103.835),),
            )
        }


def test_benchmark_measures_each_workflow_and_reports_plan_evidence():
    ticks = count(step=0.001)
    service = BenchmarkService(
        BenchmarkQueries(),
        BenchmarkLocations(),
        BenchmarkAnalysis(),
        clock=lambda: next(ticks),
    )

    report = service.run(runs=2)
    lines = report.lines()

    assert report.sales == 240807
    assert len(report.timings) == 6
    assert all(
        timing.values == pytest.approx((1.0, 1.0)) for timing in report.timings
    )
    assert lines[0] == (
        "Read-only benchmark: 2 measured runs after one warm-up."
    )
    assert "Dataset: 240,807 resale sales." in lines
    assert any("Profile: Yishun 4-room sales" in line for line in lines)
    assert any("Index Scan on resale_transaction" in line for line in lines)
    assert any("GEO_NEAR_2DSPHERE" in line for line in lines)


@pytest.mark.parametrize("runs", [0, 21])
def test_benchmark_limits_run_count(runs):
    service = BenchmarkService(
        SimpleNamespace(), SimpleNamespace(), SimpleNamespace()
    )

    with pytest.raises(ValueError, match="between 1 and 20"):
        service.run(runs)


class BothDatabases:
    """Answers that agree, except a SQL count that disagrees at 5 km."""

    def __init__(self):
        self.open = False

    def __enter__(self):
        self.open = True
        return self

    def __exit__(self, *_):
        self.open = False

    def mongo_nearest(self, collection, lon, lat, radius):
        return [(1, 10.0), (2, 20.0)]

    def sql_nearest(self, collection, lon, lat, radius):
        return [(1, 10.0), (2, 20.0004)]

    def mongo_count(self, collection, lon, lat, radius):
        return 2

    def sql_count(self, collection, lon, lat, radius):
        return 2 if radius == 1000 else 3

    def mongo_count_plan(self, *_args):
        return {
            "stages": ["FETCH", "IXSCAN"],
            "keys_examined": 4,
            "documents_examined": 2,
        }

    def sql_count_plan(self, *_args):
        return {"stages": ["Bitmap Heap Scan", "Bitmap Index Scan"]}


def test_benchmark_compares_sql_and_nosql_answers():
    ticks = count(step=0.001)
    both = BothDatabases()
    report = BenchmarkService(
        BenchmarkQueries(),
        BenchmarkLocations(),
        BenchmarkAnalysis(),
        both,
        clock=lambda: next(ticks),
    ).run(runs=2)

    assert not both.open
    agreement = {
        (item.question, item.radius_metres): (item.rows, item.agree)
        for item in report.comparisons
    }
    assert agreement == {
        ("Amenities nearest first", 1000): (4, True),
        ("Amenity count", 1000): (4, True),
        ("Amenities nearest first", 5000): (4, True),
        ("Amenity count", 5000): (4, False),
    }
    lines = report.lines()
    assert any("RESULTS DIFFER" in line for line in lines)
    assert any("FETCH > IXSCAN" in line for line in lines)


def test_benchmark_reports_throughput_for_each_worker_count():
    ticks = count(step=0.001)
    report = BenchmarkService(
        BenchmarkQueries(),
        BenchmarkLocations(),
        BenchmarkAnalysis(),
        clock=lambda: next(ticks),
    ).run(runs=1, throughput_seconds=1)

    assert [(item.name[:7], item.workers) for item in report.throughput] == [
        ("Explore", 1),
        ("Explore", 4),
        ("Explore", 8),
        ("Nearby ", 1),
        ("Nearby ", 4),
        ("Nearby ", 8),
    ]
    assert all(item.latencies_ms for item in report.throughput)
    lines = report.lines()
    assert any("requests/s, p50" in line for line in lines)


def test_benchmark_limits_throughput_time():
    service = BenchmarkService(
        SimpleNamespace(), SimpleNamespace(), SimpleNamespace()
    )

    with pytest.raises(ValueError, match="0 to 60 seconds"):
        service.run(1, throughput_seconds=61)
