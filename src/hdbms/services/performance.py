"""Repeatable read-only measurements for the main database workflows."""

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from statistics import median, quantiles
from time import perf_counter

from hdbms.models.records import AMENITIES, SearchFilters
from hdbms.services.analysis import INSIGHT_BANDS

# Radii for the SQL versus NoSQL comparison: short range and town range.
COMPARISON_RADII = (1000, 5000)
# Concurrent workers for the throughput runs: one viewer, then several.
THROUGHPUT_WORKERS = (1, 4, 8)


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
class Comparison:
    """One proximity question answered by both databases."""

    question: str
    radius_metres: int
    rows: int
    agree: bool
    mongo: Timing
    sql: Timing


@dataclass(frozen=True)
class Throughput:
    """Requests completed by concurrent workers in a fixed time."""

    name: str
    workers: int
    seconds: float
    latencies_ms: tuple[float, ...]

    @property
    def requests_per_second(self):
        return len(self.latencies_ms) / self.seconds

    def percentile_ms(self, percent):
        if len(self.latencies_ms) < 2:
            return self.latencies_ms[0]
        return quantiles(self.latencies_ms, n=100)[percent - 1]


@dataclass(frozen=True)
class BenchmarkReport:
    runs: int
    sales: int
    profile: BenchmarkProfile
    timings: tuple[Timing, ...]
    postgres_plan: dict
    mongo_plan: dict
    comparisons: tuple[Comparison, ...] = ()
    comparison_plans: dict | None = None
    throughput: tuple[Throughput, ...] = ()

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
        if self.comparisons:
            lines.extend(self._comparison_lines())
        if self.throughput:
            lines.append(
                "Throughput: concurrent workers repeat one request for "
                f"{self.throughput[0].seconds:.0f} s."
            )
            lines.extend(
                f"{item.name}, {item.workers} worker"
                f"{'' if item.workers == 1 else 's'}: "
                f"{item.requests_per_second:.1f} requests/s, "
                f"p50 {item.percentile_ms(50):.1f} ms, "
                f"p95 {item.percentile_ms(95):.1f} ms "
                f"({len(item.latencies_ms)} requests)."
                for item in self.throughput
            )
        return lines

    def _comparison_lines(self):
        lines = [
            "SQL versus NoSQL: the same hawker-centre and MRT-exit points in "
            "MongoDB (2dsphere index) and a PostgreSQL temporary copy "
            f"(B-tree position index), around {self.profile.place}."
        ]
        for item in self.comparisons:
            agreement = "results agree" if item.agree else "RESULTS DIFFER"
            lines.append(
                f"{item.question} within {item.radius_metres:,} m: "
                f"{item.rows} rows, {agreement}. "
                f"MongoDB median {item.mongo.median_ms:.1f} ms, "
                f"PostgreSQL median {item.sql.median_ms:.1f} ms."
            )
        plans = self.comparison_plans or {}
        mongo, sql = plans.get("mongo", {}), plans.get("sql", {})
        lines.append(
            "Count plans: MongoDB "
            f"{' > '.join(mongo.get('stages', []))} "
            f"({mongo.get('keys_examined')} keys, "
            f"{mongo.get('documents_examined')} documents); PostgreSQL "
            f"{' > '.join(sql.get('stages', []))}."
        )
        return lines


class BenchmarkService:
    """Measure representative calls without changing stored data."""

    def __init__(
        self,
        queries,
        locations,
        analysis,
        comparison=None,
        clock=perf_counter,
        profile=STANDARD_PROFILE,
    ):
        self.queries = queries
        self.locations = locations
        self.analysis = analysis
        self.comparison = comparison
        self.clock = clock
        self.profile = profile

    def run(self, runs=5, throughput_seconds=0):
        if not 1 <= runs <= 20:
            raise ValueError("Benchmark runs must be between 1 and 20.")
        if not 0 <= throughput_seconds <= 60:
            raise ValueError("Throughput time must be 0 to 60 seconds.")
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
        loads = (
            (
                "Explore results page (PostgreSQL)",
                lambda: self.queries.search(filters, 1, 50),
            ),
            (
                "Nearby hawker centres (MongoDB)",
                lambda: self.locations.nearby_documents(
                    "hawker_centres",
                    longitude,
                    latitude,
                    self.profile.nearby_radius_metres,
                ),
            ),
        )
        throughput = tuple(
            self._throughput(name, call, workers, throughput_seconds)
            for name, call in (loads if throughput_seconds else ())
            for workers in THROUGHPUT_WORKERS
        )
        comparisons, comparison_plans = (
            self._compare(longitude, latitude, runs)
            if self.comparison is not None
            else ((), None)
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
            comparisons=comparisons,
            comparison_plans=comparison_plans,
            throughput=throughput,
        )

    def _throughput(self, name, call, workers, seconds):
        """Run the call on several threads until the time is up."""
        started = self.clock()
        deadline = started + seconds

        def repeat():
            latencies = []
            while (begun := self.clock()) < deadline:
                call()
                latencies.append((self.clock() - begun) * 1000)
            return latencies

        with ThreadPoolExecutor(workers) as pool:
            runs = [pool.submit(repeat) for _ in range(workers)]
            latencies = tuple(value for run in runs for value in run.result())
        return Throughput(name, workers, self.clock() - started, latencies)

    def _compare(self, lon, lat, runs):
        """Ask both databases the same questions and check the answers."""
        results = []
        with self.comparison as both:
            for radius in COMPARISON_RADII:
                for question, mongo, sql in (
                    (
                        "Amenities nearest first",
                        both.mongo_nearest,
                        both.sql_nearest,
                    ),
                    ("Amenity count", both.mongo_count, both.sql_count),
                ):

                    def ask(query, radius=radius):
                        return [
                            query(name, lon, lat, radius) for name in AMENITIES
                        ]

                    mongo_answer, sql_answer = ask(mongo), ask(sql)
                    results.append(
                        Comparison(
                            question,
                            radius,
                            _rows(mongo_answer),
                            _agree(mongo_answer, sql_answer),
                            self._measure("MongoDB", lambda: ask(mongo), runs),
                            self._measure(
                                "PostgreSQL", lambda: ask(sql), runs
                            ),
                        )
                    )
            radius = COMPARISON_RADII[0]
            plans = dict(
                mongo=both.mongo_count_plan("mrt_exits", lon, lat, radius),
                sql=both.sql_count_plan("mrt_exits", lon, lat, radius),
            )
        return tuple(results), plans

    def _measure(self, name, call, runs):
        call()
        values = []
        for _ in range(runs):
            started = self.clock()
            call()
            values.append((self.clock() - started) * 1000)
        return Timing(name, tuple(values))


def _rows(answers):
    return sum(
        len(answer) if isinstance(answer, list) else answer
        for answer in answers
    )


def _agree(mongo_answers, sql_answers):
    """Counts match exactly; lists match in order and to the millimetre."""
    for mongo, sql in zip(mongo_answers, sql_answers):
        if not isinstance(mongo, list):
            if mongo != sql:
                return False
            continue
        if [key for key, _ in mongo] != [key for key, _ in sql]:
            return False
        if any(abs(a - b) > 0.001 for (_, a), (_, b) in zip(mongo, sql)):
            return False
    return True
