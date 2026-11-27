"""Read-only historical transaction and block-sale endpoints."""

import math
import re
from decimal import Decimal, InvalidOperation

from flask import Blueprint, current_app, request

from hdbms.models.keywords import NEAR_PLACE_METRES
from hdbms.models.records import EXPLORE_SORTS, SearchFilters
from hdbms.services.analysis import BEST_MATCH_PRIORITIES

transactions = Blueprint("transactions", __name__)

TEXT_FILTERS = {"town", "flat_type", "flat_model", "street_name", "q"}
DECIMAL_FILTERS = {"price_min", "price_max", "area_min", "area_max"}
INTEGER_FILTERS = {
    "storey_min",
    "storey_max",
    "lease_min_months",
    "completed_from",
}
MONTH_FILTERS = {"month_from", "month_to"}
ALLOWED = (
    TEXT_FILTERS
    | DECIMAL_FILTERS
    | INTEGER_FILTERS
    | MONTH_FILTERS
    | {"residential", "page", "page_size"}
)
SALE_FIELDS = (
    "resale_id",
    "block_id",
    "registration_month",
    "town",
    "blk_no",
    "street_name",
    "flat_type",
    "storey_lower",
    "storey_upper",
    "floor_area_sqm",
    "flat_model",
    "remaining_lease_months",
    "resale_price",
    "price_per_sqm",
    "year_completed",
    "max_floor_lvl",
)
SALE_DETAIL_FIELDS = (
    "resale_id",
    "registration_month",
    "flat_type",
    "storey_lower",
    "storey_upper",
    "floor_area_sqm",
    "flat_model",
    "lease_commence_year",
    "remaining_lease_months",
    "resale_price",
    "price_per_sqm",
)
BLOCK_FIELDS = ("block_id", "blk_no", "street_name", "town")
PROPERTY_FIELDS = (
    "max_floor_lvl",
    "year_completed",
    "residential",
    "commercial",
    "market_hawker",
    "miscellaneous",
    "multistorey_carpark",
    "precinct_pavilion",
    "total_dwelling_units",
)
MAX_ID = 2**63 - 1


class InvalidQuery(ValueError):
    """A query parameter has an invalid name or representation."""


def whole_number(name, value, minimum=0, maximum=None):
    if not re.fullmatch(r"\d+", value):
        raise InvalidQuery(f"{name} must be a whole number.")
    try:
        number = int(value)
    except ValueError as exc:
        raise InvalidQuery(f"{name} must be a whole number.") from exc
    if number < minimum or (maximum is not None and number > maximum):
        raise InvalidQuery(f"{name} is outside the permitted range.")
    return number


def _decimal_number(name, value):
    try:
        parsed = Decimal(value)
        number = float(parsed)
    except (InvalidOperation, ValueError, OverflowError) as exc:
        raise InvalidQuery(
            f"{name} must be a finite non-negative number."
        ) from exc
    if (
        not parsed.is_finite()
        or parsed < 0
        or not math.isfinite(number)
        or (parsed != 0 and number == 0)
    ):
        raise InvalidQuery(f"{name} must be a finite non-negative number.")
    return number


def _filter_value(name, value):
    if name in TEXT_FILTERS:
        return value
    if name in MONTH_FILTERS:
        if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", value):
            raise InvalidQuery(f"{name} must use YYYY-MM.")
        return value
    if name in DECIMAL_FILTERS:
        return _decimal_number(name, value)
    if name in INTEGER_FILTERS:
        return whole_number(name, value)
    if name == "residential":
        if value not in {"true", "false"}:
            raise InvalidQuery("residential must be true or false.")
        return value == "true"
    return whole_number(
        name,
        value,
        minimum=1,
        maximum=200 if name == "page_size" else None,
    )


def filters_and_page(args):
    values = {}
    for name, items in args.lists():
        if name not in ALLOWED:
            raise InvalidQuery(f"Unknown parameter: {name}.")
        if len(items) != 1 or not items[0] or items[0] != items[0].strip():
            raise InvalidQuery(f"{name} must have one non-empty value.")
        values[name] = _filter_value(name, items[0])

    page = values.pop("page", 1)
    page_size = values.pop("page_size", 50)
    if "lease_min_months" in values:
        values["lease_min"] = values.pop("lease_min_months")
    if "q" in values:
        values["keywords"] = values.pop("q")
    return SearchFilters(**values), page, page_size


def _sale_item(row):
    item = {name: row[name] for name in SALE_FIELDS}
    item["property_information_available"] = (
        row["property_block_id"] is not None
    )
    for name in ("match_score", "match_components"):
        if name in row:
            item[name] = row[name]
    return item


def _sale_detail(row):
    property_details = (
        {name: row[name] for name in PROPERTY_FIELDS}
        if row["property_block_id"] is not None
        else None
    )
    return {
        "sale": {name: row[name] for name in SALE_DETAIL_FIELDS},
        "block": {name: row[name] for name in BLOCK_FIELDS},
        "property": property_details,
    }


def not_found(code, message):
    return {"error": {"code": code, "message": message}}, 404


@transactions.get("/transactions")
def search_transactions():
    arguments = request.args.copy()
    sorts = arguments.poplist("sort")
    if len(sorts) > 1 or (sorts and sorts[0] not in EXPLORE_SORTS):
        raise InvalidQuery(f"sort must be one of {', '.join(EXPLORE_SORTS)}.")
    sort = sorts[0] if sorts else None
    priorities = arguments.poplist("priority")
    if priorities and sort != "best_match":
        raise InvalidQuery("priority applies only to sort=best_match.")
    if len(priorities) > 1 or (
        priorities and priorities[0] not in BEST_MATCH_PRIORITIES
    ):
        raise InvalidQuery(
            f"priority must be one of {', '.join(BEST_MATCH_PRIORITIES)}."
        )
    filters, page, page_size = filters_and_page(arguments)
    analysis = current_app.extensions["hdbms_analysis"]()
    result = analysis.search_page(
        filters,
        page,
        page_size,
        sort,
        priorities[0] if priorities else "balanced",
    )
    place = result["place"]
    top_blocks = (
        {"top_blocks": result["top_blocks"]} if "top_blocks" in result else {}
    )
    return top_blocks | {
        "items": [_sale_item(row) for row in result["items"]],
        "total": result["total"],
        "page": page,
        "page_size": page_size,
        "place": place
        and {
            "name": place.name,
            "kind": place.kind,
            "radius_metres": NEAR_PLACE_METRES,
        },
        "best_match_available": result["best_match_available"],
    }


@transactions.get("/transactions/<sale_id>")
def transaction_detail(sale_id):
    identifier = whole_number("sale_id", sale_id, minimum=1, maximum=MAX_ID)
    if request.args:
        raise InvalidQuery("Sale details do not accept query parameters.")
    analysis = current_app.extensions["hdbms_analysis"]()
    rows = analysis.selected([identifier])
    if not rows:
        return not_found("sale_not_found", "Past sale not found.")
    detail = _sale_detail(rows[0])
    if detail["property"] is not None:
        detail["property"]["dwelling_mix"] = analysis.dwelling_mix(
            rows[0]["block_id"]
        )
    return detail


@transactions.get("/price-distribution")
def price_distribution():
    arguments = request.args.copy()
    if {"page", "page_size"} & set(arguments):
        raise InvalidQuery("The price distribution is not paginated.")
    filters, _, _ = filters_and_page(arguments)
    analysis = current_app.extensions["hdbms_analysis"]()
    return analysis.price_distribution(filters)


@transactions.get("/blocks/<block_id>/sales")
def block_sales(block_id):
    identifier = whole_number("block_id", block_id, minimum=1, maximum=MAX_ID)
    scopes = request.args.getlist("scope")
    if len(scopes) > 1 or (scopes and scopes[0] not in {"matching", "all"}):
        raise InvalidQuery("scope must be matching or all.")
    scope = scopes[0] if scopes else "matching"
    arguments = request.args.copy()
    arguments.pop("scope", None)
    filters, page, page_size = filters_and_page(arguments)
    if scope == "all" and filters != SearchFilters():
        raise InvalidQuery("scope=all does not accept sale filters.")
    analysis = current_app.extensions["hdbms_analysis"]()
    result = analysis.block_sales(identifier, filters, page, page_size)
    if result is None:
        return not_found("block_not_found", "HDB block not found.")
    return {
        "block": result["block"],
        "scope": scope,
        "items": [_sale_item(row) for row in result["items"]],
        "total": result["total"],
        "page": result["page"],
        "page_size": result["page_size"],
    }
