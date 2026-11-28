"""Read-only nearby amenities for an existing HDB block."""

from flask import Blueprint, current_app, request

from hdbms.api.transactions import (
    MAX_ID,
    InvalidQuery,
    not_found,
    whole_number,
)


nearby = Blueprint("nearby", __name__)


def radius_m(args):
    values = args.getlist("radius_m")
    if len(values) > 1:
        raise InvalidQuery("radius_m must have one value.")
    return (
        whole_number("radius_m", values[0], minimum=1, maximum=20000)
        if values
        else 1000
    )


@nearby.get("/blocks/<block_id>/nearby")
def block_nearby(block_id):
    identifier = whole_number("block_id", block_id, minimum=1, maximum=MAX_ID)
    if set(request.args) - {"radius_m"}:
        raise InvalidQuery("Unknown nearby parameter.")
    radius = radius_m(request.args)
    analysis = current_app.extensions["hdbms_analysis"]()
    result = analysis.nearby_block(identifier, radius)
    if result is None:
        return not_found("block_not_found", "HDB block not found.")
    return {
        "block": result["block"],
        "radius_m": radius,
        "distance_type": "geographical",
        "location": result["location"],
        "school_coordinate_coverage": result["school_coordinate_coverage"],
        "summary": result["summary"],
        "accessibility": result["accessibility"],
        "amenities": result["amenities"],
        "stations": result["stations"],
        "notices": result["notices"],
    }
