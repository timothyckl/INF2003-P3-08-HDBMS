"""Filtered map data from the existing location and analysis services."""

from flask import Blueprint, current_app, request

from hdbms.api.transactions import InvalidQuery, _filters_and_page
from hdbms.models.records import SearchFilters


map_points = Blueprint("map_points", __name__)


def _feature(identifier, longitude, latitude, properties):
    return {
        "type": "Feature",
        "geometry": {
            "type": "Point",
            "coordinates": [float(longitude), float(latitude)],
        },
        "properties": dict(properties, **identifier),
    }


def _layer(features, status):
    return {
        "status": status,
        "geojson": {"type": "FeatureCollection", "features": features},
    }


@map_points.get("/map/points")
def points():
    scopes = request.args.getlist("scope")
    if len(scopes) > 1 or (scopes and scopes[0] not in {"matching", "all"}):
        raise InvalidQuery("scope must be matching or all.")
    scope = scopes[0] if scopes else "matching"
    arguments = request.args.copy()
    arguments.pop("scope", None)
    if "page" in arguments or "page_size" in arguments:
        raise InvalidQuery("Map data does not accept pagination parameters.")
    filters, _, _ = _filters_and_page(arguments)
    if scope == "all" and filters != SearchFilters():
        raise InvalidQuery("scope=all does not accept sale filters.")

    analysis = current_app.extensions["hdbms_analysis"]()
    result = analysis.map_points(filters, scope)
    coverage = result["coverage"]
    blocks = [
        _feature(
            {"block_id": row["block_id"]},
            row["longitude"],
            row["latitude"],
            {
                "label": f"{row['blk_no']} {row['street_name']}",
                "blk_no": row["blk_no"],
                "street_name": row["street_name"],
                "town": row["town"],
                "transactions_in_scope": row["transactions_in_scope"],
            },
        )
        for row in result["blocks"]
    ]
    schools = [
        _feature(
            {"school_id": row.school_id},
            row.longitude,
            row.latitude,
            {"label": row.school_name},
        )
        for row in result["schools"]
    ]
    exits = [
        _feature(
            {"source_id": doc["source_id"]},
            doc["geometry"]["coordinates"][0],
            doc["geometry"]["coordinates"][1],
            {
                "label": (
                    f"{doc['properties']['STATION_NA']} "
                    f"{doc['properties']['EXIT_CODE']}"
                ),
                "station_name": doc["properties"]["STATION_NA"],
                "exit_code": doc["properties"]["EXIT_CODE"],
            },
        )
        for doc in result["documents"]["mrt_exits"]
    ]
    hawkers = [
        _feature(
            {"source_id": doc["source_id"]},
            doc["geometry"]["coordinates"][0],
            doc["geometry"]["coordinates"][1],
            {"label": doc["properties"]["NAME"]},
        )
        for doc in result["documents"]["hawker_centres"]
    ]
    return {
        "scope": scope,
        "coverage": coverage,
        "layers": {
            "hdb_blocks": _layer(
                blocks,
                (
                    "partial"
                    if coverage["hdb_blocks"]["unmapped"]
                    else "complete"
                ),
            ),
            "schools": _layer(
                schools,
                "partial" if coverage["schools"]["unmapped"] else "complete",
            ),
            "mrt_exits": _layer(
                exits,
                (
                    "complete"
                    if result["available"]["mrt_exits"]
                    else "unavailable"
                ),
            ),
            "hawker_centres": _layer(
                hawkers,
                (
                    "complete"
                    if result["available"]["hawker_centres"]
                    else "unavailable"
                ),
            ),
        },
        "notices": result["notices"],
    }
