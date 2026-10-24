"""Filtered, paginated historical transaction search."""

import math
import re
from decimal import Decimal, InvalidOperation

from flask import Blueprint, current_app, request

from hdbms.models.records import SearchFilters

transactions = Blueprint("transactions", __name__)

TEXT_FILTERS = {"town", "flat_type", "flat_model", "street_name"}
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


class InvalidQuery(ValueError):
    """A query parameter has an invalid name or representation."""


def _whole_number(name, value, minimum=0, maximum=None):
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


def _filters_and_page(args):
    values = {}
    for name, items in args.lists():
        if name not in ALLOWED:
            raise InvalidQuery(f"Unknown parameter: {name}.")
        if len(items) != 1 or not items[0] or items[0] != items[0].strip():
            raise InvalidQuery(f"{name} must have one non-empty value.")
        value = items[0]
        if name in TEXT_FILTERS:
            values[name] = value
        elif name in MONTH_FILTERS:
            if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", value):
                raise InvalidQuery(f"{name} must use YYYY-MM.")
            values[name] = value
        elif name in DECIMAL_FILTERS:
            values[name] = _decimal_number(name, value)
        elif name in INTEGER_FILTERS:
            values[name] = _whole_number(name, value)
        elif name == "residential":
            if value not in {"true", "false"}:
                raise InvalidQuery("residential must be true or false.")
            values[name] = value == "true"
        else:
            values[name] = _whole_number(
                name,
                value,
                minimum=1,
                maximum=200 if name == "page_size" else None,
            )

    page = values.pop("page", 1)
    page_size = values.pop("page_size", 50)
    if "lease_min_months" in values:
        values["lease_min"] = values.pop("lease_min_months")
    return SearchFilters(**values), page, page_size


def _sale_item(row):
    item = {name: row[name] for name in SALE_FIELDS}
    item["property_information_available"] = (
        row["property_block_id"] is not None
    )
    return item


@transactions.get("/transactions")
def search_transactions():
    filters, page, page_size = _filters_and_page(request.args)
    analysis = current_app.extensions["hdbms_analysis"]()
    total = analysis.count(filters)
    rows = analysis.search(filters, page, page_size) if total else []
    return {
        "items": [_sale_item(row) for row in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
    }
