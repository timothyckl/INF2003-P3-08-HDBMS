"""Combine relational locations and MongoDB proximity results."""

import math
from typing import Any

from hdbms.models.records import AMENITIES


def distance_metres(lat1, lon1, lat2, lon2):
    a, b = math.radians(lat1), math.radians(lat2)
    dlat, dlon = b - a, math.radians(lon2 - lon1)
    h = math.sin(dlat / 2) ** 2 + (
        math.cos(a) * math.cos(b) * math.sin(dlon / 2) ** 2
    )
    return 6371008.8 * 2 * math.asin(math.sqrt(min(1, max(0, h))))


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
        )
        coordinate = self.repository.block_coordinate(block_id)
        if coordinate is None:
            result["notices"].append("Block coordinates are unavailable.")
            return result
        result["location"] = coordinate
        lat, lon = coordinate["latitude"], coordinate["longitude"]
        schools, total_schools = self.repository.schools()
        result["school_coordinates_available"] = bool(schools) or not (
            total_schools
        )
        for identifier, name, latitude, longitude in schools:
            distance = distance_metres(
                lat, lon, float(latitude), float(longitude)
            )
            if distance <= radius:
                result["amenities"].append(
                    dict(
                        kind="School",
                        identifier=identifier,
                        name=name,
                        latitude=float(latitude),
                        longitude=float(longitude),
                        distance_metres=distance,
                    )
                )
        if len(schools) < total_schools:
            result["notices"].append(
                f"{total_schools - len(schools)} schools lack "
                "coordinates; "
                "school proximity results are incomplete."
            )
        for collection, kind, name_field in (
            ("hawker_centres", "Hawker centre", "NAME"),
            ("mrt_exits", "MRT exit", "STATION_NA"),
        ):
            try:
                docs = self.repository.nearby_documents(
                    collection, lon, lat, radius
                )
                for doc in docs:
                    props = doc["properties"]
                    item = dict(
                        kind=kind,
                        identifier=doc["source_id"],
                        name=props[name_field],
                        longitude=doc["geometry"]["coordinates"][0],
                        latitude=doc["geometry"]["coordinates"][1],
                        distance_metres=doc["distance_metres"],
                    )
                    if kind == "MRT exit":
                        item["station"] = props["STATION_NA"]
                        item["name"] += " — " + props["EXIT_CODE"]
                    result["amenities"].append(item)
                result["collection_available"][collection] = True
            except RuntimeError:
                result["notices"].append(
                    f"{kind} data is temporarily unavailable."
                )
        result["amenities"].sort(key=lambda item: item["distance_metres"])
        stations: dict[str, dict] = {}
        for item in result["amenities"]:
            if "station" in item:
                stations.setdefault(
                    item["station"],
                    dict(
                        name=item["station"],
                        distance_metres=item["distance_metres"],
                    ),
                )
        result["stations"] = list(stations.values())
        return result
