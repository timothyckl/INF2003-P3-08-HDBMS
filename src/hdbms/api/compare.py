"""Read-only comparison of selected historical resale transactions."""

from flask import Blueprint, current_app, request

from hdbms.api.nearby import _radius_m
from hdbms.api.transactions import (
    MAX_ID,
    InvalidQuery,
    _not_found,
    _sale_detail,
    _whole_number,
)


compare = Blueprint("compare", __name__)


@compare.get("/compare")
def compare_sales():
    if set(request.args) - {"ids", "radius_m"}:
        raise InvalidQuery("Unknown comparison parameter.")
    values = request.args.getlist("ids")
    if len(values) != 1:
        raise InvalidQuery("ids must have one value.")
    parts = values[0].split(",")
    if not 1 <= len(parts) <= 4:
        raise InvalidQuery("Select one to four past sales.")
    identifiers = [
        _whole_number("ids", value, minimum=1, maximum=MAX_ID)
        for value in parts
    ]
    if len(set(identifiers)) != len(identifiers):
        raise InvalidQuery("Selected past sales must be distinct.")
    radius = _radius_m(request.args)

    analysis = current_app.extensions["hdbms_analysis"]()
    selected = analysis.compare_selected(identifiers, radius)
    if selected is None:
        return _not_found(
            "sale_not_found", "A selected past sale was not found."
        )
    items = []
    for record, comparison in selected:
        nearby = comparison["nearby"]
        items.append(
            dict(
                **_sale_detail(record),
                proximity=dict(
                    location=nearby["location"],
                    school_coordinate_coverage=nearby[
                        "school_coordinate_coverage"
                    ],
                    summary=nearby["summary"],
                    notices=nearby["notices"],
                ),
            )
        )
    return {
        "radius_m": radius,
        "distance_type": "geographical",
        "items": items,
    }
