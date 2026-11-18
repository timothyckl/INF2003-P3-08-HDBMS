"""Repeatable read-only measurements for the main database workflows."""

from dataclasses import dataclass
from statistics import median
from time import perf_counter

from hdbms.models.records import SearchFilters
from hdbms.services.analysis import INSIGHT_BANDS


@dataclass(frozen=True)
class BenchmarkProfile:
    """Fixed inputs that keep measurements comparable between runs."""

    name: str
    place: str
    place_kind: str
    filters: SearchFilters
    nearby_radius_metres: int


STANDARD_PROFILE = BenchmarkProfile(
    name="Yishun 4-room sales from January 2020 near Yishun MRT",
    place="YISHUN MRT STATION",
    place_kind="MRT station",
    filters=SearchFilters(
        town="YISHUN",
        flat_type="4 ROOM",
        month_from="2020-01",
    ),
    nearby_radius_metres=2000,
)


@dataclass(frozen=True)
class Timing:
    name: str
    values: tuple[float, ...]

    @property
    def median_ms(self):
        return median(self.values)

    @property
    def minimum_ms(self):
        return min(self.values)

    @property
    def maximum_ms(self):
        return max(self.values)


@dataclass(frozen=True)
class BenchmarkReport:
    runs: int
    sales: int
    profile: BenchmarkProfile
    timings: tuple[Timing, ...]
    postgres_plan: dict
    mongo_plan: dict

    def lines(self):
        lines = [
            f"Read-only benchmark: {self.runs} measured runs after one "
            "warm-up.",
            f"Dataset: {self.sales:,} resale sales.",
            f"Profile: {self.profile.name}.",
        ]
        lines.extend(
            f"{timing.name}: median {timing.median_ms:.1f} ms, "
            f"minimum {timing.minimum_ms:.1f} ms, "
            f"maximum {timing.maximum_ms:.1f} ms."
            for timing in self.timings
        )
        scans = ", ".join(self.postgres_plan["scans"])
        lines.append(
            "PostgreSQL insights plan: "
            f"{self.postgres_plan['execution_ms']:.1f} ms. Scans: {scans}."
        )
        lines.append(
            "MongoDB proximity plan: "
            f"{self.mongo_plan['stage']}. "
            f"Examined {self.mongo_plan['keys_examined']} keys and "
            f"{self.mongo_plan['documents_examined']} documents."
        )
        return lines


class BenchmarkService:
    """Measure representative calls without changing stored data."""

    def __init__(
        self,
        queries,
        locations,
        analysis,
        clock=perf_counter,
        profile=STANDARD_PROFILE,
    ):
        self.queries = queries
        self.locations = locations
        self.analysis = analysis
        self.clock = clock
        self.profile = profile

    def run(self, runs=5):
        if not 1 <= runs <= 20:
            raise ValueError("Benchmark runs must be between 1 and 20.")
        filters = self.profile.filters
        insight = self.analysis.proximity_insights(
            self.profile.place, filters, self.profile.place_kind
        )
        if insight is None:
            raise ValueError("The benchmark place is not available.")
        latitude, longitude = insight["place"].points[0]
        cases = (
            ("Filtered sale count", lambda: self.queries.count(filters)),
            (
                "Filtered results page",
                lambda: self.queries.search(filters, 1, 50),
            ),
            (
                "Monthly price trends",
                lambda: self.queries.summaries(filters, "month"),
            ),
            (
                "Matching map blocks",
                lambda: self.queries.map_blocks(filters, "matching"),
            ),
            (
                "Amenity price insights",
                lambda: self.analysis.proximity_insights(
                    self.profile.place, filters, self.profile.place_kind
                ),
            ),
            (
                "Nearby hawker centres",
                lambda: self.locations.nearby_documents(
                    "hawker_centres",
                    longitude,
                    latitude,
                    self.profile.nearby_radius_metres,
                ),
            ),
        )
        timings = tuple(
            self._measure(name, call, runs) for name, call in cases
        )
        return BenchmarkReport(
            runs=runs,
            sales=self.queries.count(SearchFilters()),
            profile=self.profile,
            timings=timings,
            postgres_plan=self.queries.explain_proximity(
                filters, insight["place"].points, INSIGHT_BANDS
            ),
            mongo_plan=self.locations.explain_nearby(
                "hawker_centres",
                longitude,
                latitude,
                self.profile.nearby_radius_metres,
            ),
        )

    def _measure(self, name, call, runs):
        call()
        values = []
        for _ in range(runs):
            started = self.clock()
            call()
            values.append((self.clock() - started) * 1000)
        return Timing(name, tuple(values))
