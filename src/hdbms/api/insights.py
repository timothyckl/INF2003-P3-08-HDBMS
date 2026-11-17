"""Read-only price analysis around a named neighbourhood place."""

from flask import Blueprint, current_app, request

from hdbms.api.transactions import InvalidQuery, _filters_and_page, _not_found
from hdbms.services.analysis import PLACE_KINDS


insights = Blueprint("insights", __name__)


@insights.get("/insights/places")
def insight_places():
    if request.args:
        raise InvalidQuery("Place choices do not accept query parameters.")
    analysis = current_app.extensions["hdbms_analysis"]()
    return analysis.insight_places()


@insights.get("/insights")
def proximity_insights():
    places = request.args.getlist("place")
    if len(places) != 1 or not places[0] or places[0] != places[0].strip():
        raise InvalidQuery("place must have one non-empty value.")
    arguments = request.args.copy()
    arguments.pop("place", None)
    kinds = arguments.getlist("kind")
    if len(kinds) > 1 or (kinds and kinds[0] not in PLACE_KINDS):
        raise InvalidQuery(
            "kind must be school, MRT station or hawker centre."
        )
    kind = kinds[0] if kinds else None
    arguments.pop("kind", None)
    for unsupported in ("q", "page", "page_size"):
        if unsupported in arguments:
            raise InvalidQuery(f"Insights do not accept {unsupported}.")
    filters, _, _ = _filters_and_page(arguments)
    analysis = current_app.extensions["hdbms_analysis"]()
    result = analysis.proximity_insights(places[0], filters, kind)
    if result is None:
        return _not_found(
            "place_not_found",
            "No school, MRT station or hawker centre matches that name.",
        )
    place = result["place"]
    return {
        **result,
        "place": {"name": place.name, "kind": place.kind},
    }
