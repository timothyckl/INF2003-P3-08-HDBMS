"""Read-only nearby amenities for an existing HDB block."""

from flask import Blueprint, current_app, request

from hdbms.api.transactions import (
    MAX_ID,
    InvalidQuery,
    _not_found,
    _whole_number,
)


nearby = Blueprint("nearby", __name__)


@nearby.get("/blocks/<block_id>/nearby")
def block_nearby(block_id):
    identifier = _whole_number("block_id", block_id, minimum=1, maximum=MAX_ID)
    if set(request.args) - {"radius_m"}:
        raise InvalidQuery("Unknown nearby parameter.")
    values = request.args.getlist("radius_m")
    if len(values) > 1:
        raise InvalidQuery("radius_m must have one value.")
    radius = (
        _whole_number("radius_m", values[0], minimum=1, maximum=20000)
        if values
        else 1000
    )
    analysis = current_app.extensions["hdbms_analysis"]()
    result = analysis.nearby_block(identifier, radius)
    if result is None:
        return _not_found("block_not_found", "HDB block not found.")
    return {
        "block": result["block"],
        "radius_m": radius,
        "distance_type": "geographical",
        "location": result["location"],
        "school_coordinate_coverage": result["school_coordinate_coverage"],
        "summary": result["summary"],
        "amenities": result["amenities"],
        "stations": result["stations"],
        "notices": result["notices"],
    }
