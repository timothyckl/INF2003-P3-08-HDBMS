"""Read-only ranking of filtered HDB blocks by user preferences."""

from flask import Blueprint, current_app, request

from hdbms.api.transactions import (
    InvalidQuery,
    filters_and_page,
    whole_number,
)
from hdbms.services.analysis import SHORTLIST_PRESETS


shortlist = Blueprint("shortlist", __name__)
WEIGHT_NAMES = ("price", "lease", "mrt", "school", "hawker")


@shortlist.get("/shortlist")
def ranked_locations():
    arguments = request.args.copy()
    profiles = arguments.poplist("profile")
    if len(profiles) > 1:
        raise InvalidQuery("profile must have one value.")
    profile = profiles[0] if profiles else "balanced"
    if profile not in {*SHORTLIST_PRESETS, "custom"}:
        raise InvalidQuery("Unknown shortlist profile.")

    supplied = {}
    for name in WEIGHT_NAMES:
        parameter = f"{name}_weight"
        values = arguments.poplist(parameter)
        if len(values) > 1:
            raise InvalidQuery(f"{parameter} must have one value.")
        if values:
            supplied[name] = whole_number(
                parameter, values[0], minimum=0, maximum=100
            )
    if profile == "custom" and set(supplied) != set(WEIGHT_NAMES):
        raise InvalidQuery("Custom priorities require all five weights.")
    if profile != "custom" and supplied:
        raise InvalidQuery("Preset profiles do not accept custom weights.")
    weights = supplied if profile == "custom" else SHORTLIST_PRESETS[profile]
    if not sum(weights.values()):
        raise InvalidQuery("At least one priority must be above zero.")

    if any(name in arguments for name in ("page", "page_size")):
        raise InvalidQuery("The shortlist is not paginated.")
    filters, _, _ = filters_and_page(arguments)
    analysis = current_app.extensions["hdbms_analysis"]()
    result = analysis.shortlist(filters, weights)
    if result["too_broad"]:
        raise InvalidQuery(
            "Too many blocks match. Add a town, flat type, date or price "
            "filter before ranking locations."
        )
    return {**result, "profile": profile}
