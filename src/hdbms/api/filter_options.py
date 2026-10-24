"""Available values for historical sale search filters."""

from flask import Blueprint, current_app, request

from hdbms.api.transactions import InvalidQuery


filter_options = Blueprint("filter_options", __name__)


@filter_options.get("/filter-options")
def available_filters():
    if request.args:
        raise InvalidQuery("Filter options do not accept query parameters.")
    analysis = current_app.extensions["hdbms_analysis"]()
    return {
        name: [value for value in values if value is not None and value != ""]
        for name, values in analysis.choices().items()
    }
