"""Read-only monthly and town resale price summaries."""

from flask import Blueprint, current_app, request

from hdbms.api.transactions import InvalidQuery, _filters_and_page


trends = Blueprint("trends", __name__)


@trends.get("/trends")
def resale_trends():
    groups = request.args.getlist("by")
    if len(groups) > 1 or (groups and groups[0] not in {"month", "town"}):
        raise InvalidQuery("by must be month or town.")
    group = groups[0] if groups else "month"
    arguments = request.args.copy()
    arguments.pop("by", None)
    if "page" in arguments or "page_size" in arguments:
        raise InvalidQuery("Trends do not accept pagination parameters.")
    if "q" in arguments:
        raise InvalidQuery("Trends do not accept a search term.")
    filters, _, _ = _filters_and_page(arguments)
    analysis = current_app.extensions["hdbms_analysis"]()
    return {"by": group, "items": analysis.summaries(filters, by=group)}
