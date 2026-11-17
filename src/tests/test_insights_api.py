"""Named-place resale insight service and API contracts."""

from types import SimpleNamespace

import pytest
from sqlalchemy.exc import SQLAlchemyError

from hdbms.api import create_app
from hdbms.errors import DatabaseUnavailable
from hdbms.models.keywords import Place
from hdbms.models.records import SearchFilters
from hdbms.services.analysis import AnalysisService


def insight_result():
    return {
        "place": Place("YISHUN MRT STATION", "MRT station", ((1.43, 103.84),)),
        "radius_metres": 5000,
        "minimum_sample": 30,
        "minimum_blocks": 5,
        "items": [
            {
                "distance_min_metres": 0,
                "distance_max_metres": 500,
                "transactions": 40,
                "blocks": 6,
                "median_price": 500000.0,
                "mean_price_per_sqm": 5500.0,
                "median_price_per_sqm": 5400.0,
                "reliable": True,
            }
        ],
        "observed_difference": None,
        "correlation_price_per_sqm": -0.2,
        "coverage": {
            "total": 50,
            "mapped": 49,
            "within_radius": 40,
            "unmapped": 1,
        },
    }


def test_api_forwards_place_and_transaction_filters():
    calls = []
    service = SimpleNamespace(
        proximity_insights=lambda place, filters, kind: calls.append(
            (place, filters, kind)
        )
        or insight_result()
    )
    response = (
        create_app(service)
        .test_client()
        .get(
            "/api/insights?place=Yishun%20MRT&flat_type=4%20ROOM"
            "&month_from=2020-01&lease_min_months=600"
        )
    )

    assert response.status_code == 200
    assert response.json["place"] == {
        "name": "YISHUN MRT STATION",
        "kind": "MRT station",
    }
    assert response.json["items"][0]["transactions"] == 40
    assert calls == [
        (
            "Yishun MRT",
            SearchFilters(
                flat_type="4 ROOM",
                month_from="2020-01",
                lease_min=600,
            ),
            None,
        )
    ]


def test_api_forwards_an_exact_place_kind():
    calls = []
    service = SimpleNamespace(
        proximity_insights=lambda place, filters, kind: calls.append(
            (place, filters, kind)
        )
        or insight_result()
    )

    response = (
        create_app(service)
        .test_client()
        .get(
            "/api/insights?place=YISHUN%20MRT%20STATION" "&kind=MRT%20station"
        )
    )

    assert response.status_code == 200
    assert calls == [("YISHUN MRT STATION", SearchFilters(), "MRT station")]


@pytest.mark.parametrize(
    "query",
    [
        "",
        "place=",
        "place=%20Yishun",
        "place=Yishun%20MRT&place=Bedok%20MRT",
        "place=Yishun%20MRT&q=block",
        "place=Yishun%20MRT&page=1",
        "place=Yishun%20MRT&page_size=50",
        "place=Yishun%20MRT&unknown=x",
        "place=Yishun%20MRT&month_from=2020-13",
        "place=Yishun%20MRT&kind=library",
        "place=Yishun%20MRT&kind=school&kind=MRT%20station",
    ],
)
def test_invalid_parameters_are_rejected(query):
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get(f"/api/insights?{query}")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


def test_missing_place_is_not_found():
    service = SimpleNamespace(proximity_insights=lambda *_: None)
    response = (
        create_app(service)
        .test_client()
        .get("/api/insights?place=Unknown%20Place")
    )

    assert response.status_code == 404
    assert response.json["error"] == {
        "code": "place_not_found",
        "message": "No mapped school or amenity matches that name.",
    }


def test_database_failure_has_safe_response(caplog):
    def fail(*_args):
        raise DatabaseUnavailable("PostgreSQL") from SQLAlchemyError(
            "password=hidden"
        )

    service = SimpleNamespace(proximity_insights=fail)
    response = (
        create_app(service)
        .test_client()
        .get("/api/insights?place=Yishun%20MRT")
    )

    assert response.status_code == 503
    assert response.json["error"]["code"] == "database_unavailable"
    assert "hidden" not in str(response.json)
    assert "hidden" not in caplog.text


class NamedPlaces:
    def schools(self):
        return ([SimpleNamespace(school_name="TEST PRIMARY SCHOOL")], 1)

    def amenity_names(self, collection):
        return {
            "mrt_exits": ["TEST MRT"],
            "hawker_centres": ["TEST HAWKER"],
        }[collection]

    def schools_named(self, words):
        if words[0][0] != "TEST":
            return []
        return [
            {
                "name": "TEST PRIMARY SCHOOL",
                "latitude": 1.3,
                "longitude": 103.8,
            }
        ]

    def amenities_named(self, collection, words):
        if collection != "mrt_exits" or not any(
            "MRT" in alternatives for alternatives in words
        ):
            return []
        return [
            {"name": "TEST MRT", "latitude": 1.31, "longitude": 103.81},
            {"name": "TEST MRT", "latitude": 1.32, "longitude": 103.82},
        ]


def test_place_choices_group_mapped_sources_for_selection():
    service = AnalysisService(SimpleNamespace(), None, NamedPlaces())

    assert service.insight_places() == {
        "items": [
            {"name": "TEST PRIMARY SCHOOL", "kind": "school"},
            {"name": "TEST MRT", "kind": "MRT station"},
            {"name": "TEST HAWKER", "kind": "hawker centre"},
        ],
        "available": {
            "school": True,
            "MRT station": True,
            "hawker centre": True,
        },
    }


def test_places_api_returns_selectable_names():
    service = SimpleNamespace(
        insight_places=lambda: {
            "items": [{"name": "TEST MRT", "kind": "MRT station"}],
            "available": {"MRT station": True},
        }
    )

    response = create_app(service).test_client().get("/api/insights/places")

    assert response.status_code == 200
    assert response.json["items"] == [
        {"name": "TEST MRT", "kind": "MRT station"}
    ]


def test_service_completes_empty_bands_and_marks_limited_data():
    calls = []
    queries = SimpleNamespace(
        proximity_insights=lambda filters, points, bands: calls.append(
            (filters, points, bands)
        )
        or {
            "items": [
                {
                    "band": 1,
                    "transactions": 12,
                    "blocks": 2,
                    "median_price": 450000.0,
                    "mean_price_per_sqm": 5000.0,
                    "median_price_per_sqm": 4900.0,
                }
            ],
            "correlation": None,
            "coverage": {"total": 20, "mapped": 18, "within_radius": 12},
        }
    )
    service = AnalysisService(queries, None, NamedPlaces())
    filters = SearchFilters(flat_type="4 ROOM")

    result = service.proximity_insights("Test Primary", filters)

    assert result["place"].name == "TEST PRIMARY SCHOOL"
    assert result["radius_metres"] == 5000
    assert result["coverage"]["unmapped"] == 2
    assert len(result["items"]) == 4
    assert result["items"][0] == {
        "distance_min_metres": 0,
        "distance_max_metres": 500,
        "transactions": 0,
        "blocks": 0,
        "median_price": None,
        "mean_price_per_sqm": None,
        "median_price_per_sqm": None,
        "reliable": False,
    }
    assert result["items"][1]["reliable"] is False
    assert result["minimum_blocks"] == 5
    assert result["observed_difference"] is None
    assert calls == [(filters, ((1.3, 103.8),), (500, 1000, 2000, 5000))]


def test_service_groups_station_exits_under_one_place():
    queries = SimpleNamespace(
        proximity_insights=lambda _filters, points, _bands: {
            "items": [],
            "correlation": None,
            "coverage": {"total": 0, "mapped": 0, "within_radius": 0},
            "points": points,
        }
    )
    service = AnalysisService(queries, None, NamedPlaces())

    result = service.proximity_insights("Test MRT", SearchFilters())

    assert result["place"].kind == "MRT station"
    assert result["place"].points == ((1.31, 103.81), (1.32, 103.82))


def test_service_compares_nearest_and_farthest_reliable_groups():
    rows = [
        {
            "band": 0,
            "transactions": 35,
            "blocks": 6,
            "median_price": 500000.0,
            "mean_price_per_sqm": 6100.0,
            "median_price_per_sqm": 6000.0,
        },
        {
            "band": 2,
            "transactions": 40,
            "blocks": 7,
            "median_price": 480000.0,
            "mean_price_per_sqm": 5100.0,
            "median_price_per_sqm": 5000.0,
        },
    ]
    queries = SimpleNamespace(
        proximity_insights=lambda *_: {
            "items": rows,
            "correlation": -0.2,
            "coverage": {"total": 80, "mapped": 80, "within_radius": 75},
        }
    )
    service = AnalysisService(queries, None, NamedPlaces())

    result = service.proximity_insights(
        "TEST PRIMARY SCHOOL", SearchFilters(), "school"
    )

    assert result["items"][0]["reliable"] is True
    assert result["items"][2]["reliable"] is True
    assert result["observed_difference"] == {
        "near_distance_min_metres": 0,
        "near_distance_max_metres": 500,
        "far_distance_min_metres": 1000,
        "far_distance_max_metres": 2000,
        "near_median_price_per_sqm": 6000.0,
        "far_median_price_per_sqm": 5000.0,
        "percent": 20.0,
    }


def test_service_requires_a_named_place_word():
    service = AnalysisService(SimpleNamespace(), None, NamedPlaces())

    assert service.proximity_insights("500", SearchFilters()) is None
