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
