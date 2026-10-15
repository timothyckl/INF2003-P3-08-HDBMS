"""Source-record validation shared by imports and administrator writes."""

import math
import re
from decimal import Decimal, InvalidOperation

from hdbms.models.records import (
    AMENITIES,
    PROPERTY_FLAGS,
    SCHOOL_FLAGS,
    SCHOOL_TEXT,
    STOCK_COLUMNS,
)


def clean(value):
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("Expected text.")
    value = value.strip()
    return None if value.lower() in {"", "na"} else value


def required(row, key):
    value = clean(row.get(key))
    if value is None:
        raise ValueError(f"{key} is required.")
    return value


def boolean(value):
    if isinstance(value, bool):
        return value
    text = clean(value)
    if text is None:
        return None
    if text.lower() in {"y", "yes", "true"}:
        return True
    if text.lower() in {"n", "no", "false"}:
        return False
    raise ValueError("Expected a yes/no indicator.")


def integer(value, minimum=0, maximum=None):
    text = str(value).strip()
    if not re.fullmatch(r"\d+", text):
        raise ValueError("Expected a whole non-negative number.")
    result = int(text)
    if result < minimum or (maximum is not None and result > maximum):
        raise ValueError("Whole number outside the permitted range.")
    return result


def positive_decimal(value):
    try:
        number = Decimal(str(value))
    except InvalidOperation as exc:
        raise ValueError("Expected a decimal number.") from exc
    if not number.is_finite() or number <= 0:
        raise ValueError("Value must be a finite positive number.")
    if int(number.as_tuple().exponent) < -2:
        raise ValueError("At most two decimal places are supported.")
    return number


def parse_transaction(row):
    month = required(row, "month")
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
        raise ValueError("month must be YYYY-MM.")
    storeys = re.fullmatch(r"(\d+) TO (\d+)", required(row, "storey_range"))
    lease = re.fullmatch(
        r"(\d+) years?(?: (\d+) months?)?", required(row, "remaining_lease")
    )
    if not storeys or not lease:
        raise ValueError("Invalid storey range or remaining lease.")
    lower, upper = map(int, storeys.groups())
    years, months = int(lease[1]), int(lease[2] or 0)
    if lower > upper or months > 11:
        raise ValueError("Invalid storey bounds or lease month component.")
    return {
        "registration_month": month,
        "flat_type": required(row, "flat_type"),
        "storey_lower": lower,
        "storey_upper": upper,
        "floor_area_sqm": positive_decimal(row.get("floor_area_sqm")),
        "flat_model": required(row, "flat_model"),
        "lease_commence_year": integer(
            row.get("lease_commence_date"), 1800, 2200
        ),
        "remaining_lease_months": years * 12 + months,
        "resale_price": positive_decimal(row.get("resale_price")),
    }


def parse_property(row):
    info = {key: boolean(row.get(key)) for key in PROPERTY_FLAGS}
    if any(value is None for value in info.values()):
        raise ValueError("All property indicators are required.")
    info.update(
        max_floor_lvl=integer(row.get("max_floor_lvl")),
        year_completed=integer(row.get("year_completed"), 1800, 2200),
    )
    stock = []
    for key in STOCK_COLUMNS:
        dwelling, tenure = key.rsplit("_", 1)
        stock.append(
            dict(
                dwelling_type=dwelling,
                tenure=tenure,
                unit_count=integer(row.get(key)),
            )
        )
    if integer(row.get("total_dwelling_units")) != sum(
        item["unit_count"] for item in stock
    ):
        raise ValueError("Dwelling total does not match the component counts.")
    return info, stock


def parse_school(row):
    postal = required(row, "postal_code").zfill(6)
    if not re.fullmatch(r"\d{6}", postal):
        raise ValueError("postal_code must contain six digits.")
    location = dict(
        postal_code=postal,
        address=required(row, "address").upper(),
        dgp_code=clean(row.get("dgp_code")),
        zone_code=clean(row.get("zone_code")),
    )
    school = {key: clean(row.get(key)) for key in SCHOOL_TEXT}
    school.update({key: boolean(row.get(key)) for key in SCHOOL_FLAGS})
    school["school_name"] = required(row, "school_name")
    contacts: list[dict] = []
    leaders: list[dict] = []
    languages: list[dict] = []
    for kind, fields in {
        "telephone": ("telephone_no", "telephone_no_2"),
        "fax": ("fax_no", "fax_no_2"),
        "email": ("email_address",),
    }.items():
        for order, field in enumerate(fields, 1):
            if value := clean(row.get(field)):
                contacts.append(
                    dict(
                        contact_type=kind,
                        contact_order=order,
                        contact_value=value,
                    )
                )
    leader_fields = ["principal_name"] + [
        f"{word}_vp_name"
        for word in ("first", "second", "third", "fourth", "fifth", "sixth")
    ]
    for order, field in enumerate(leader_fields):
        if value := clean(row.get(field)):
            leaders.append(
                dict(
                    leader_role=(
                        "principal" if order == 0 else "vice_principal"
                    ),
                    position_number=max(1, order),
                    leader_name=value,
                )
            )
    for order in range(1, 4):
        if value := clean(row.get(f"mothertongue{order}_code")):
            if value not in [item["language_code"] for item in languages]:
                languages.append(dict(language_code=value))
    return location, school, contacts, leaders, languages


def validate_feature(feature, collection):
    if collection not in AMENITIES:
        raise ValueError("Unknown amenity collection.")
    if not isinstance(feature, dict) or feature.get("type") != "Feature":
        raise ValueError("Expected a GeoJSON Feature.")
    geometry = feature.get("geometry")
    if not isinstance(geometry, dict):
        raise ValueError("geometry must be an object.")
    coords = geometry.get("coordinates", [])
    if not isinstance(coords, list):
        raise ValueError("coordinates must be an array.")
    if geometry.get("type") != "Point" or len(coords) != 2:
        raise ValueError("Expected a Point with longitude and latitude.")
    if not all(
        isinstance(v, (float, int))
        and not isinstance(v, bool)
        and math.isfinite(v)
        for v in coords
    ) or not (-180 <= coords[0] <= 180 and -90 <= coords[1] <= 90):
        raise ValueError("Invalid coordinates.")
    props = feature.get("properties")
    if not isinstance(props, dict):
        raise ValueError("properties must be an object.")
    source_id = integer(props.get("OBJECTID"), 1)
    fields = (
        ("NAME",)
        if collection == "hawker_centres"
        else ("STATION_NA", "EXIT_CODE")
    )
    for key in fields:
        if not isinstance(props.get(key), str):
            raise ValueError(f"{key} must be text.")
        required(props, key)
    if props.get("NUMBER_OF_COOKED_FOOD_STALLS") is not None:
        integer(props["NUMBER_OF_COOKED_FOOD_STALLS"])
    return {
        "source_id": source_id,
        "type": "Feature",
        "geometry": geometry,
        "properties": props,
    }


def validate_filters(filters):
    for value in (filters.month_from, filters.month_to):
        if value is not None and not re.fullmatch(
            r"\d{4}-(0[1-9]|1[0-2])", value
        ):
            raise ValueError("Use YYYY-MM for both months.")
    for low, high in (
        (filters.month_from, filters.month_to),
        (filters.price_min, filters.price_max),
        (filters.area_min, filters.area_max),
        (filters.storey_min, filters.storey_max),
    ):
        if low is not None and high is not None and low > high:
            raise ValueError("Minimum values must not exceed maximum values.")
