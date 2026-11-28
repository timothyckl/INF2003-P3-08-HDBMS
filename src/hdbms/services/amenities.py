"""Combine relational locations and MongoDB proximity results."""

from typing import Any

from hdbms.models.records import (
    ACCESSIBILITY_THRESHOLDS,
    AMENITIES,
    STATION_SUMMARY,
)


COLLECTIONS = (
    ("hawker_centres", "Hawker centre", "NAME"),
    ("mrt_exits", "MRT exit", "STATION_NA"),
)


def _school_amenities(schools):
    return [
        dict(
            kind="School",
            identifier=row.school_id,
            name=row.school_name,
            latitude=float(row.latitude),
            longitude=float(row.longitude),
            distance_metres=float(row.distance_metres),
        )
        for row in schools
    ]


class AmenityService:
    def __init__(self, repository):
        self.repository = repository

    def nearby(self, block_id, radius=1000):
        if not 1 <= radius <= 20000:
            raise ValueError("Radius must be between 1 and 20,000 metres.")
        result: dict[str, Any] = dict(
            location=None,
            amenities=[],
            stations=[],
            notices=[],
            collection_available={name: False for name in AMENITIES},
            school_coordinates_available=False,
            school_coordinate_coverage=None,
            accessibility=self._empty_accessibility(),
        )
        coordinate = self.repository.block_coordinate(block_id)
        if coordinate is None:
            result["notices"].append("Block coordinates are unavailable.")
            result["summary"] = self._summary(result)
            return result
        result["location"] = coordinate
        lat, lon = coordinate["latitude"], coordinate["longitude"]
        mapped_schools, total_schools = self.repository.school_coverage()
        result["school_coordinate_coverage"] = dict(
            total=total_schools,
            mapped=mapped_schools,
            unmapped=total_schools - mapped_schools,
        )
        result["school_coordinates_available"] = bool(mapped_schools) or not (
            total_schools
        )
        result["amenities"].extend(
            _school_amenities(self.repository.schools_within(lat, lon, radius))
        )
        if mapped_schools < total_schools:
            result["notices"].append(
                f"{total_schools - mapped_schools} schools lack "
                "coordinates; "
                "school proximity results are incomplete."
            )
        for collection, kind, name_field in COLLECTIONS:
            try:
                docs = self.repository.nearby_documents(
                    collection, lon, lat, radius
                )
                if collection == "mrt_exits":
                    result["stations"] = self.repository.nearby_stations(
                        lon, lat, radius
                    )
                result["amenities"].extend(
                    self._document_items(docs, kind, name_field)
                )
                result["collection_available"][collection] = True
            except RuntimeError:
                result["notices"].append(
                    f"{kind} data is temporarily unavailable."
                )
        for name, collection in (
            ("mrt_stations", STATION_SUMMARY),
            ("hawker_centres", "hawker_centres"),
        ):
            try:
                cumulative = self.repository.accessibility_counts(
                    collection, lon, lat
                )
                result["accessibility"][name] = dict(
                    status="complete",
                    cumulative=cumulative,
                    bands=[
                        cumulative[0],
                        cumulative[1] - cumulative[0],
                        cumulative[2] - cumulative[1],
                    ],
                )
            except RuntimeError:
                pass
        result["amenities"].sort(key=lambda item: item["distance_metres"])
        result["summary"] = self._summary(result)
        return result

    @staticmethod
    def _empty_accessibility():
        return dict(
            thresholds_m=list(ACCESSIBILITY_THRESHOLDS),
            mrt_stations=dict(
                status="unavailable", cumulative=None, bands=None
            ),
            hawker_centres=dict(
                status="unavailable", cumulative=None, bands=None
            ),
        )

    @staticmethod
    def _summary(result):
        def entry(items, status):
            return dict(
                status=status,
                count=len(items) if status != "unavailable" else None,
                nearest_distance_metres=(
                    items[0]["distance_metres"] if items else None
                ),
            )

        if result["location"] is None:
            return {
                name: entry([], "unavailable")
                for name in (
                    "schools",
                    "mrt_exits",
                    "mrt_stations",
                    "hawker_centres",
                )
            }
        coverage = result["school_coordinate_coverage"]
        if coverage["unmapped"] == 0:
            school_status = "complete"
        elif coverage["mapped"] == 0:
            school_status = "unavailable"
        else:
            school_status = "partial"
        by_kind = {
            kind: [
                item for item in result["amenities"] if item["kind"] == kind
            ]
            for kind in ("School", "MRT exit", "Hawker centre")
        }
        exits_status = (
            "complete"
            if result["collection_available"]["mrt_exits"]
            else "unavailable"
        )
        hawker_status = (
            "complete"
            if result["collection_available"]["hawker_centres"]
            else "unavailable"
        )
        return dict(
            schools=entry(by_kind["School"], school_status),
            mrt_exits=entry(by_kind["MRT exit"], exits_status),
            mrt_stations=entry(result["stations"], exits_status),
            hawker_centres=entry(by_kind["Hawker centre"], hawker_status),
        )

    @staticmethod
    def _document_items(documents, kind, name_field):
        items = []
        for document in documents:
            properties = document["properties"]
            item = dict(
                kind=kind,
                identifier=document["source_id"],
                name=properties[name_field],
                longitude=document["geometry"]["coordinates"][0],
                latitude=document["geometry"]["coordinates"][1],
                distance_metres=document["distance_metres"],
            )
            if kind == "MRT exit":
                item["station"] = properties["STATION_NA"]
                item["name"] += " — " + properties["EXIT_CODE"]
            items.append(item)
        return items
