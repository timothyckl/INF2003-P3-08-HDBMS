import json
from typing import Any

import pytest

from hdbms.config import ROOT
from hdbms.models.records import FILES
from hdbms.services.source_data import read_csv
from hdbms.services.validation import (
    STOCK_COLUMNS,
    parse_property,
    parse_school,
    parse_transaction,
    validate_feature,
)


def test_all_supplied_rows_parse():
    for name, parser in [
        ("properties", parse_property),
        ("schools", parse_school),
        ("transactions", parse_transaction),
    ]:
        for row in read_csv(ROOT / "datasets" / FILES[name]):
            parser(row)
    for name in ("hawker_centres", "mrt_exits"):
        for feature in json.loads(
            (ROOT / "datasets" / FILES[name]).read_text()
        )["features"]:
            validate_feature(feature, name)


@pytest.mark.parametrize(
    "field,value",
    [
        ("month", "2026-13"),
        ("storey_range", "12 TO 10"),
        ("remaining_lease", "20 years 12 months"),
        ("resale_price", "-1"),
        ("floor_area_sqm", "NaN"),
        ("resale_price", "100.001"),
    ],
)
def test_invalid_transactions(transaction, field, value):
    transaction[field] = value
    with pytest.raises(ValueError):
        parse_transaction(transaction)


def test_leading_zero_and_school_groups(school):
    location, _, contacts, leaders, languages = parse_school(school)
    assert location["postal_code"] == "088256"
    assert contacts[0]["contact_type"] == "telephone"
    assert leaders[0]["leader_role"] == "principal"
    assert len(languages) == 2


def test_school_text_normalisation_preserves_optional_missing_values(school):
    school.update(
        school_name="  Test School  ",
        url_address=None,
        mrt_desc="  ",
        bus_desc=" NA ",
        telephone_no_2=None,
        first_vp_name="",
        mothertongue3_code="na",
        sap_ind=True,
        ip_ind=False,
    )
    _, record, contacts, leaders, languages = parse_school(school)
    assert record["school_name"] == "Test School"
    assert all(
        record[key] is None for key in ("url_address", "mrt_desc", "bus_desc")
    )
    assert record["sap_ind"] is True and record["ip_ind"] is False
    assert len(contacts) == 1 and len(leaders) == 1 and len(languages) == 2


def test_property_total_mismatch():
    row = read_csv(ROOT / "datasets" / FILES["properties"])[0]
    row["total_dwelling_units"] = str(
        sum(int(row[k]) for k in STOCK_COLUMNS) + 1
    )
    with pytest.raises(ValueError, match="total"):
        parse_property(row)


@pytest.mark.parametrize(
    "coordinates", [[181, 1], [103, 91], [True, 1], [1], [float("nan"), 1]]
)
def test_invalid_amenity_geometry(coordinates):
    with pytest.raises(ValueError):
        validate_feature(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": coordinates,
                },
                "properties": {"OBJECTID": 1, "NAME": "Example"},
            },
            "hawker_centres",
        )


@pytest.mark.parametrize(
    "field,value",
    [
        ("geometry", None),
        ("properties", []),
        ("geometry", {"type": "Point", "coordinates": None}),
    ],
)
def test_malformed_amenity_objects(field, value):
    feature: dict[str, Any] = {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [103, 1]},
        "properties": {"OBJECTID": 1, "NAME": "Example"},
    }
    feature[field] = value
    with pytest.raises(ValueError):
        validate_feature(feature, "hawker_centres")


@pytest.mark.parametrize(
    "collection,field",
    [
        ("hawker_centres", "NAME"),
        ("mrt_exits", "STATION_NA"),
        ("mrt_exits", "EXIT_CODE"),
    ],
)
@pytest.mark.parametrize("value", [123, ["A"], {"name": "A"}, "  "])
def test_required_amenity_fields_are_nonempty_text(collection, field, value):
    properties: dict[str, Any] = {
        "OBJECTID": 1,
        "NAME": "Hawker centre",
        "STATION_NA": "Station",
        "EXIT_CODE": "A",
    }
    feature: dict[str, Any] = {
        "type": "Feature",
        "geometry": {"type": "Point", "coordinates": [103.8, 1.3]},
        "properties": properties,
    }
    properties[field] = value
    with pytest.raises(ValueError):
        validate_feature(feature, collection)
