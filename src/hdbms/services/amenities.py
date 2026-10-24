"""Combine relational locations and MongoDB proximity results."""

import math
from typing import Any

from hdbms.models.records import AMENITIES


COLLECTIONS = (
    ("hawker_centres", "Hawker centre", "NAME"),
    ("mrt_exits", "MRT exit", "STATION_NA"),
)


def distance_metres(lat1, lon1, lat2, lon2):
    a, b = math.radians(lat1), math.radians(lat2)
    dlat, dlon = b - a, math.radians(lon2 - lon1)
    h = math.sin(dlat / 2) ** 2 + (
        math.cos(a) * math.cos(b) * math.sin(dlon / 2) ** 2
    )
    return 6371008.8 * 2 * math.asin(math.sqrt(min(1, max(0, h))))


def _school_amenities(schools, latitude, longitude, radius):
    results = []
    for identifier, name, school_latitude, school_longitude in schools:
        distance = distance_metres(
            latitude,
            longitude,
            float(school_latitude),
            float(school_longitude),
        )
        if distance <= radius:
            results.append(
                dict(
                    kind="School",
                    identifier=identifier,
                    name=name,
                    latitude=float(school_latitude),
                    longitude=float(school_longitude),
                    distance_metres=distance,
                )
            )
    return results


def _station_summaries(amenities):
    stations: dict[str, dict] = {}
    for item in amenities:
        if "station" in item:
            stations.setdefault(
                item["station"],
                dict(
                    name=item["station"],
                    distance_metres=item["distance_metres"],
                ),
            )
    return list(stations.values())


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
        )
        coordinate = self.repository.block_coordinate(block_id)
        if coordinate is None:
            result["notices"].append("Block coordinates are unavailable.")
            result["summary"] = self._summary(result)
            return result
        result["location"] = coordinate
        lat, lon = coordinate["latitude"], coordinate["longitude"]
        schools, total_schools = self.repository.schools()
        result["school_coordinate_coverage"] = dict(
            total=total_schools,
            mapped=len(schools),
            unmapped=total_schools - len(schools),
        )
        result["school_coordinates_available"] = bool(schools) or not (
            total_schools
        )
        result["amenities"].extend(
            _school_amenities(schools, lat, lon, radius)
        )
        if len(schools) < total_schools:
            result["notices"].append(
                f"{total_schools - len(schools)} schools lack "
                "coordinates; "
                "school proximity results are incomplete."
            )
        for collection, kind, name_field in COLLECTIONS:
            try:
                docs = self.repository.nearby_documents(
                    collection, lon, lat, radius
                )
                result["amenities"].extend(
                    self._document_items(docs, kind, name_field)
                )
                result["collection_available"][collection] = True
            except RuntimeError:
                result["notices"].append(
                    f"{kind} data is temporarily unavailable."
                )
        result["amenities"].sort(key=lambda item: item["distance_metres"])
        result["stations"] = _station_summaries(result["amenities"])
        result["summary"] = self._summary(result)
        return result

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
