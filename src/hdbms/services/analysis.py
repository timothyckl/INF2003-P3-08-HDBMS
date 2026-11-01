"""Application search and comparison workflows."""

from dataclasses import replace
from itertools import groupby
from operator import itemgetter

from hdbms.models.keywords import Place
from hdbms.models.records import SearchFilters
from hdbms.services.keywords import parse_keywords
from hdbms.services.validation import validate_filters

NAMED_AMENITIES = {
    "mrt_exits": "MRT station",
    "hawker_centres": "hawker centre",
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
        places = [
            Place(
                row["name"], "school", ((row["latitude"], row["longitude"]),)
            )
            for row in self.locations.schools_named(words)
        ]
        for collection, kind in NAMED_AMENITIES.items():
            try:
                rows = self.locations.amenities_named(collection, words)
            except RuntimeError:
                continue  # PostgreSQL schools still resolve without MongoDB.
            # MRT exits stay separate points so distance uses the nearest one.
            rows.sort(key=itemgetter("name"))
            places += [
                Place(
                    name,
                    kind,
                    tuple(
                        (row["latitude"], row["longitude"]) for row in group
                    ),
                )
                for name, group in groupby(rows, key=itemgetter("name"))
            ]
        # The name with the fewest extra words is the closest match.
        return min(
            places,
            key=lambda place: (len(place.name.split()), place.name),
            default=None,
        )

    def search_page(self, filters, page=1, page_size=50):
        filters, place = self._prepare(filters)
        total = self.queries.count(filters)
        items = self.queries.search(filters, page, page_size) if total else []
        return dict(total=total, items=items, place=place)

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
