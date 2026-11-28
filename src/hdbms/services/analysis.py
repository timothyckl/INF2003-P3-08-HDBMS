"""Application search and comparison workflows."""

import math
from bisect import bisect_left, bisect_right
from dataclasses import replace
from itertools import groupby
from operator import itemgetter

from hdbms.errors import DatabaseUnavailable
from hdbms.models.keywords import Place
from hdbms.models.records import EXPLORE_SORTS, PRICE_BINS, SearchFilters
from hdbms.services.keywords import parse_keywords
from hdbms.services.validation import validate_filters

NAMED_AMENITIES = {
    "mrt_exits": "MRT station",
    "hawker_centres": "hawker centre",
}
INSIGHT_BANDS = (500, 1000, 2000, 5000)
INSIGHT_MINIMUM_SAMPLE = 30
INSIGHT_MINIMUM_BLOCKS = 5
PLACE_KINDS = ("school", "MRT station", "hawker centre")
# Best match scores blocks with enough matching sales, relative to the other
# blocks that match. Nearest distances are worked out per search, so the
# number of blocks it can score at once is capped.
BEST_MATCH_MINIMUM_SALES = 3
BEST_MATCH_MAXIMUM_BLOCKS = 2000
BEST_MATCH_TOP_BLOCKS = 5
BEST_MATCH_PRIORITIES = {
    "balanced": {
        "price": 30,
        "lease": 20,
        "mrt": 20,
        "school": 15,
        "hawker": 15,
    },
    "price": {
        "price": 60,
        "lease": 15,
        "mrt": 10,
        "school": 5,
        "hawker": 10,
    },
    "mrt": {
        "price": 20,
        "lease": 10,
        "mrt": 50,
        "school": 10,
        "hawker": 10,
    },
    "amenities": {
        "price": 20,
        "lease": 10,
        "mrt": 20,
        "school": 25,
        "hawker": 25,
    },
}


class AnalysisService:
    def __init__(self, queries, amenities, locations=None):
        self.queries = queries
        self.amenities = amenities
        self.locations = locations

    def choices(self):
        return self.queries.choices()

    def _prepare(self, filters):
        """Validate and parse once; use a named place if no address matches."""
        validate_filters(filters)
        if not filters.keywords:
            return filters, None
        filters = replace(filters, terms=parse_keywords(filters.keywords))
        place = self._named_place(filters)
        if place is not None:
            filters = replace(filters, near=place.points)
        return filters, place

    def _named_place(self, filters):
        words = filters.terms.words
        if not words or self.locations is None or self.queries.any(filters):
            return None
        places, _ = self._places_named(words)
        return self._closest_place_name(places)

    def _places_named(self, words):
        if self.locations is None:
            return [], False
        places = [
            Place(
                row["name"], "school", ((row["latitude"], row["longitude"]),)
            )
            for row in self.locations.schools_named(words)
        ]
        mongo_unavailable = False
        for collection, kind in NAMED_AMENITIES.items():
            try:
                rows = self.locations.amenities_named(collection, words)
            except DatabaseUnavailable:
                mongo_unavailable = True
                continue  # PostgreSQL schools still resolve without MongoDB.
            # A station keeps every exit as a point, so distance uses the
            # nearest one; hawker centres sharing a name join one place.
            rows.sort(key=itemgetter("name"))
            places += [
                Place(
                    name,
                    kind,
                    tuple(point for row in group for point in row["points"]),
                )
                for name, group in groupby(rows, key=itemgetter("name"))
            ]
        return places, mongo_unavailable

    def insight_places(self):
        """All mapped places that a viewer can select for analysis."""
        schools, _ = self.locations.schools()
        items = [
            {"name": row.school_name, "kind": "school"} for row in schools
        ]
        available = {"school": True}
        for collection, kind in NAMED_AMENITIES.items():
            try:
                names = self.locations.amenity_names(collection)
                available[kind] = True
                items.extend({"name": name, "kind": kind} for name in names)
            except DatabaseUnavailable:
                available[kind] = False
        order = {kind: index for index, kind in enumerate(PLACE_KINDS)}
        items.sort(
            key=lambda item: (order[item["kind"]], item["name"].upper())
        )
        return {"items": items, "available": available}

    @staticmethod
    def _closest_place_name(places):
        # The name with the fewest extra words is the closest match.
        return min(
            places,
            key=lambda place: (len(place.name.split()), place.name),
            default=None,
        )

    def proximity_insights(self, place_text, filters, kind=None):
        """Analyse filtered prices in bands around one named place."""
        validate_filters(filters)
        terms = parse_keywords(place_text)
        if not terms.words:
            return None
        places, mongo_unavailable = self._places_named(terms.words)
        if kind is not None:
            places = [
                place
                for place in places
                if place.kind == kind
                and place.name.casefold() == place_text.casefold()
            ]
        place = self._closest_place_name(places)
        if place is None:
            if mongo_unavailable:
                raise DatabaseUnavailable("MongoDB")
            return None
        result = self.queries.proximity_insights(
            filters, place.points, INSIGHT_BANDS
        )
        rows = {row["band"]: row for row in result["items"]}
        lower = 0
        items = []
        for index, upper in enumerate(INSIGHT_BANDS):
            row = rows.get(index, {})
            transactions = row.get("transactions", 0)
            blocks = row.get("blocks", 0)
            reliable = (
                transactions >= INSIGHT_MINIMUM_SAMPLE
                and blocks >= INSIGHT_MINIMUM_BLOCKS
            )
            items.append(
                dict(
                    distance_min_metres=lower,
                    distance_max_metres=upper,
                    transactions=transactions,
                    blocks=blocks,
                    median_price=row.get("median_price"),
                    median_price_per_sqm=row.get("median_price_per_sqm"),
                    reliable=reliable,
                )
            )
            lower = upper
        coverage = result["coverage"]
        coverage["unmapped"] = coverage["total"] - coverage["mapped"]
        reliable = [
            item
            for item in items
            if item["reliable"] and item["median_price_per_sqm"] is not None
        ]
        observed_difference = None
        if len(reliable) >= 2:
            near, far = reliable[0], reliable[-1]
            far_value = far["median_price_per_sqm"]
            observed_difference = dict(
                near_distance_min_metres=near["distance_min_metres"],
                near_distance_max_metres=near["distance_max_metres"],
                far_distance_min_metres=far["distance_min_metres"],
                far_distance_max_metres=far["distance_max_metres"],
                near_median_price_per_sqm=near["median_price_per_sqm"],
                far_median_price_per_sqm=far_value,
                percent=(
                    (near["median_price_per_sqm"] - far_value)
                    / far_value
                    * 100
                ),
            )
        return dict(
            place=place,
            radius_metres=INSIGHT_BANDS[-1],
            minimum_sample=INSIGHT_MINIMUM_SAMPLE,
            minimum_blocks=INSIGHT_MINIMUM_BLOCKS,
            items=items,
            observed_difference=observed_difference,
            correlation_price_per_sqm=result["correlation"],
            coverage=coverage,
        )

    def search_page(
        self, filters, page=1, page_size=50, sort=None, priority="balanced"
    ):
        if sort is not None and sort not in EXPLORE_SORTS:
            raise ValueError("Unknown sort order.")
        if priority not in BEST_MATCH_PRIORITIES:
            raise ValueError("Unknown best match priority.")
        filters, place = self._prepare(filters)
        total = self.queries.count(filters)
        # Best match needs at least one block to score, and not too many.
        available = bool(total) and (
            0
            < self.queries.scorable_blocks(
                filters, BEST_MATCH_MINIMUM_SALES, BEST_MATCH_MAXIMUM_BLOCKS
            )
            <= BEST_MATCH_MAXIMUM_BLOCKS
        )
        ranked = []
        if sort == "best_match":
            if available:
                ranked = self.ranked_blocks(
                    filters, BEST_MATCH_PRIORITIES[priority]
                )
            else:
                sort = None  # Too many blocks to score: newest first.
        ranks = {block["block_id"]: rank for rank, block in enumerate(ranked)}
        items = (
            self.queries.search(
                filters, page, page_size, sort=sort, ranks=ranks
            )
            if total
            else []
        )
        page_result = dict(
            total=total,
            items=items,
            place=place,
            best_match_available=available,
        )
        if sort == "best_match":
            scores = {block["block_id"]: block for block in ranked}
            for item in items:
                match = scores.get(item["block_id"], {})
                item["match_score"] = match.get("score")
                item["match_components"] = match.get("components")
            page_result["top_blocks"] = ranked[:BEST_MATCH_TOP_BLOCKS]
        return page_result

    def ranked_blocks(self, filters, weights):
        """Matching blocks with their weighted scores, best first.

        Equal scores put the lower median price per m² first.
        """
        candidates = self.queries.best_match_candidates(
            filters, BEST_MATCH_MINIMUM_SALES
        )
        if not candidates:
            return []

        points = self.locations.amenity_points()
        for candidate in candidates:
            latitude = candidate.pop("latitude")
            longitude = candidate.pop("longitude")
            candidate["distance_mrt_metres"] = self._nearest_distance(
                latitude, longitude, points["mrt"]
            )
            candidate["distance_school_metres"] = self._nearest_distance(
                latitude, longitude, points["school"]
            )
            candidate["distance_hawker_metres"] = self._nearest_distance(
                latitude, longitude, points["hawker"]
            )

        component_fields = {
            "price": ("median_price_per_sqm", True),
            "lease": ("median_remaining_lease_months", False),
            "mrt": ("distance_mrt_metres", True),
            "school": ("distance_school_metres", True),
            "hawker": ("distance_hawker_metres", True),
        }
        component_scores = {}
        for name, (field, lower_is_better) in component_fields.items():
            component_scores[name] = self._relative_scores(
                [candidate[field] for candidate in candidates],
                lower_is_better,
            )

        for index, candidate in enumerate(candidates):
            components = {
                name: scores[index]
                for name, scores in component_scores.items()
            }
            # A measure without data drops out instead of scoring zero.
            available_weight = sum(
                weights[name]
                for name, value in components.items()
                if value is not None
            )
            score = (
                sum(
                    value * weights[name]
                    for name, value in components.items()
                    if value is not None
                )
                / available_weight
                if available_weight
                else 0
            )
            candidate["score"] = round(score, 1)
            candidate["components"] = components
        return sorted(
            candidates,
            key=lambda block: (
                -block["score"],
                (
                    math.inf
                    if block["median_price_per_sqm"] is None
                    else block["median_price_per_sqm"]
                ),
                block["block_id"],
            ),
        )

    @staticmethod
    def _nearest_distance(latitude, longitude, points):
        if not points:
            return None
        latitude = float(latitude)
        longitude = float(longitude)

        def distance(point):
            other_latitude, other_longitude = point
            lat1, lat2 = map(math.radians, (latitude, other_latitude))
            north = math.sin((lat2 - lat1) / 2)
            east = math.sin(math.radians(other_longitude - longitude) / 2)
            half_chord = (
                north * north + math.cos(lat1) * math.cos(lat2) * east * east
            )
            return 2 * 6371008.8 * math.asin(math.sqrt(half_chord))

        return round(min(distance(point) for point in points), 1)

    @staticmethod
    def _relative_scores(values, lower_is_better):
        """Score each value by its percentile within the candidate set."""
        present = sorted(value for value in values if value is not None)
        if not present:
            return [None for _ in values]
        if len(present) == 1:
            return [100.0 if value is not None else None for value in values]
        scores: list[float | None] = []
        denominator = len(present) - 1
        for value in values:
            if value is None:
                scores.append(None)
                continue
            left = bisect_left(present, value)
            right = bisect_right(present, value)
            worse = len(present) - right if lower_is_better else left
            tied = right - left - 1
            scores.append(round((worse + tied / 2) / denominator * 100, 1))
        return scores

    def price_distribution(self, filters):
        """Price bands for the filters, ignoring the price range itself."""
        filters, _ = self._prepare(
            replace(filters, price_min=None, price_max=None)
        )
        return self.queries.price_distribution(filters, PRICE_BINS)

    def dwelling_mix(self, block_id):
        return self.queries.dwelling_mix(block_id)

    def selected(self, identifiers):
        return self.queries.selected(identifiers)

    def compare_selected(self, identifiers, radius=1000):
        if len(identifiers) > 4:
            raise ValueError("Select up to four transactions for comparison.")
        records = self.selected(identifiers)
        if len(records) != len(identifiers):
            return None
        nearby_by_block = {}
        selected = []
        for record in records:
            block_id = record["block_id"]
            if block_id not in nearby_by_block:
                nearby_by_block[block_id] = self.amenities.nearby(
                    block_id, radius
                )
            selected.append((record, nearby_by_block[block_id]))
        return selected

    def block_sales(self, block_id, filters, page=1, page_size=50):
        filters, _ = self._prepare(filters)
        block = self.queries.block(block_id)
        if block is None:
            return None
        total = self.queries.count(filters, block_id=block_id)
        rows = (
            self.queries.search(filters, page, page_size, block_id=block_id)
            if total
            else []
        )
        return dict(
            block=block,
            items=rows,
            total=total,
            page=page,
            page_size=page_size,
        )

    def nearby_block(self, block_id, radius=1000):
        block = self.queries.block(block_id)
        if block is None:
            return None
        return dict(block=block, **self.amenities.nearby(block_id, radius))

    def summaries(self, filters, by="month"):
        filters, _ = self._prepare(filters)
        return self.queries.summaries(filters, by)

    def map_points(self, filters, scope="matching"):
        if scope not in {"matching", "all"}:
            raise ValueError("Unknown map scope.")
        if scope == "all" and filters != SearchFilters():
            raise ValueError("All HDB blocks cannot use sale filters.")
        filters, _ = self._prepare(filters)
        rows = self.queries.map_blocks(filters, scope)
        mapped = [row for row in rows if row["coordinate_status"] == "matched"]
        transactions = sum(row["transactions_in_scope"] for row in rows)
        mapped_transactions = sum(
            row["transactions_in_scope"] for row in mapped
        )
        schools, total_schools = self.locations.schools()
        documents = {}
        available = {}
        notices = []
        for collection in ("mrt_exits", "hawker_centres"):
            try:
                documents[collection] = self.locations.map_documents(
                    collection
                )
                available[collection] = True
            except RuntimeError:
                documents[collection] = []
                available[collection] = False
                notices.append(
                    f"{collection.replace('_', ' ')} data is unavailable."
                )
        if len(mapped) < len(rows):
            unmapped_blocks = len(rows) - len(mapped)
            unmapped_sales = transactions - mapped_transactions
            one_block = unmapped_blocks == 1
            notice = (
                f"{unmapped_blocks} HDB block{'' if one_block else 's'} "
                "cannot appear on the map because "
                f"{'its location' if one_block else 'their locations'} "
                "could not be confirmed."
            )
            if unmapped_sales:
                one_sale = unmapped_sales == 1
                notice += (
                    f" {'Its' if one_block else 'Their'} {unmapped_sales} "
                    f"past sale{'' if one_sale else 's'} "
                    f"{'remains' if one_sale else 'remain'} available in "
                    "Explore search."
                )
            notices.append(notice)
        if len(schools) < total_schools:
            notices.append(
                f"{total_schools - len(schools)} schools lack mapped "
                "coordinates."
            )
        return dict(
            blocks=mapped,
            schools=schools,
            documents=documents,
            available=available,
            notices=notices,
            coverage=dict(
                hdb_blocks=dict(
                    total=len(rows),
                    mapped=len(mapped),
                    unmapped=len(rows) - len(mapped),
                ),
                transactions=dict(
                    total=transactions,
                    mapped=mapped_transactions,
                    unmapped=transactions - mapped_transactions,
                ),
                schools=dict(
                    total=total_schools,
                    mapped=len(schools),
                    unmapped=total_schools - len(schools),
                ),
            ),
        )
