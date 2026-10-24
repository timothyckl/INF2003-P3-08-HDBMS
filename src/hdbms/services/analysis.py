"""Application search and comparison workflows."""

from hdbms.services.validation import validate_filters


class AnalysisService:
    def __init__(self, queries, amenities):
        self.queries = queries
        self.amenities = amenities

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

    def summaries(self, filters, by="month"):
        validate_filters(filters)
        return self.queries.summaries(filters, by)

    def mapped_transactions(self, filters):
        validate_filters(filters)
        return self.queries.mapped_transactions(filters)

    def compare(self, records, radius=1000):
        if len(records) > 4:
            raise ValueError("Select up to four transactions for comparison.")
        rows = []
        for record in records:
            nearby = self.amenities.nearby(record["block_id"], radius)
            row = {
                key: record[key]
                for key in (
                    "resale_id",
                    "registration_month",
                    "town",
                    "blk_no",
                    "street_name",
                    "flat_type",
                    "floor_area_sqm",
                    "resale_price",
                    "price_per_sqm",
                    "remaining_lease_months",
                    "year_completed",
                )
            }
            for kind, label in [
                ("School", "schools"),
                ("Hawker centre", "hawker_centres"),
            ]:
                items = [a for a in nearby["amenities"] if a["kind"] == kind]
                available = nearby["location"] is not None and (
                    nearby["school_coordinates_available"]
                    if kind == "School"
                    else nearby["collection_available"]["hawker_centres"]
                )
                row[f"{label}_within_radius"] = (
                    len(items) if available else None
                )
                row[f"nearest_{label}_within_radius_m"] = (
                    round(items[0]["distance_metres"]) if items else None
                )
            row["stations_within_radius"] = (
                len(nearby["stations"])
                if nearby["location"]
                and nearby["collection_available"]["mrt_exits"]
                else None
            )
            row["nearest_station_within_radius_m"] = (
                round(nearby["stations"][0]["distance_metres"])
                if nearby["stations"]
                else None
            )
            row["proximity_notes"] = "; ".join(nearby["notices"])
            rows.append(row)
        return rows
