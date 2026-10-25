"""Application search and comparison workflows."""

from hdbms.models.records import SearchFilters
from hdbms.services.validation import validate_filters


class AnalysisService:
    def __init__(self, queries, amenities, locations=None):
        self.queries = queries
        self.amenities = amenities
        self.locations = locations

    def choices(self):
        return self.queries.choices()

    def count(self, filters):
        validate_filters(filters)
        return self.queries.count(filters)

    def search(self, filters, page=1, page_size=50):
        validate_filters(filters)
        return self.queries.search(filters, page, page_size)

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
        validate_filters(filters)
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
        validate_filters(filters)
        return self.queries.summaries(filters, by)

    def mapped_transactions(self, filters):
        validate_filters(filters)
        return self.queries.mapped_transactions(filters)

    def map_points(self, filters, scope="matching"):
        validate_filters(filters)
        if scope not in {"matching", "all"}:
            raise ValueError("Unknown map scope.")
        if scope == "all" and filters != SearchFilters():
            raise ValueError("All HDB blocks cannot use sale filters.")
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
            notice = (
                f"{unmapped_blocks} HDB block"
                f"{'s' if unmapped_blocks != 1 else ''} cannot appear on "
                "the map because their locations could not be confirmed."
            )
            if unmapped_sales:
                notice += (
                    f" Their {unmapped_sales} past sale"
                    f"{'s' if unmapped_sales != 1 else ''} remain available "
                    "in Explore search."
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
