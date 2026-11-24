from types import SimpleNamespace

import pytest

from hdbms.api import create_app
from hdbms.database.locations import LocationRepository
from hdbms.models.records import SearchFilters
from hdbms.services.analysis import AnalysisService, SHORTLIST_PRESETS


class ShortlistLocations:
    def shortlist_points(self):
        return {
            "mrt": [(1.3000, 103.8000)],
            "school": [(1.3010, 103.8010)],
            "hawker": [(1.3020, 103.8020)],
        }


def candidates():
    return [
        {
            "block_id": 1,
            "blk_no": "1",
            "street_name": "TEST ROAD",
            "town": "TEST",
            "latitude": 1.3000,
            "longitude": 103.8000,
            "transactions": 10,
            "median_price": 400000.0,
            "median_price_per_sqm": 4000.0,
            "median_remaining_lease_months": 500.0,
        },
        {
            "block_id": 2,
            "blk_no": "2",
            "street_name": "TEST ROAD",
            "town": "TEST",
            "latitude": 1.3100,
            "longitude": 103.8100,
            "transactions": 8,
            "median_price": 500000.0,
            "median_price_per_sqm": 5000.0,
            "median_remaining_lease_months": 800.0,
        },
    ]


def test_service_ranks_candidates_and_explains_every_component():
    calls = []
    queries = SimpleNamespace(
        shortlist_candidates=lambda filters, minimum, maximum: calls.append(
            (filters, minimum, maximum)
        )
        or candidates()
    )
    service = AnalysisService(queries, None, ShortlistLocations())
    filters = SearchFilters(town="TEST")

    result = service.shortlist(filters, SHORTLIST_PRESETS["balanced"])

    assert calls[0][0] == filters
    assert calls[0][1:] == (3, 2000)
    assert result["candidate_count"] == 2
    assert result["minimum_sales"] == 3
    assert [item["block_id"] for item in result["items"]] == [1, 2]
    assert result["items"][0]["score"] == 80.0
    assert result["items"][0]["components"] == {
        "price": 100.0,
        "lease": 0.0,
        "mrt": 100.0,
        "school": 100.0,
        "hawker": 100.0,
    }
    assert result["items"][0]["missing"] == []
    assert result["available"] == {
        "mrt": True,
        "school": True,
        "hawker": True,
    }


def test_service_marks_missing_amenity_data_without_inventing_a_score():
    queries = SimpleNamespace(shortlist_candidates=lambda *_: candidates()[:1])
    locations = SimpleNamespace(
        shortlist_points=lambda: {"mrt": [], "school": [], "hawker": []}
    )

    result = AnalysisService(queries, None, locations).shortlist(
        SearchFilters(), SHORTLIST_PRESETS["balanced"]
    )

    item = result["items"][0]
    assert item["missing"] == ["mrt", "school", "hawker"]
    assert item["score"] == pytest.approx(100.0)
    assert result["available"] == {
        "mrt": False,
        "school": False,
        "hawker": False,
    }


def test_api_uses_a_preset_and_forwards_sale_filters():
    calls = []
    service = SimpleNamespace(
        shortlist=lambda filters, weights: calls.append((filters, weights))
        or {
            "too_broad": False,
            "candidate_count": 0,
            "minimum_sales": 3,
            "items": [],
            "weights": weights,
            "available": {},
        }
    )

    response = (
        create_app(service)
        .test_client()
        .get("/api/shortlist?profile=mrt&town=BEDOK&flat_type=4%20ROOM")
    )

    assert response.status_code == 200
    assert response.json["profile"] == "mrt"
    assert calls == [
        (
            SearchFilters(town="BEDOK", flat_type="4 ROOM"),
            SHORTLIST_PRESETS["mrt"],
        )
    ]


def test_api_accepts_all_five_custom_weights():
    calls = []
    service = SimpleNamespace(
        shortlist=lambda filters, weights: calls.append(weights)
        or {
            "too_broad": False,
            "candidate_count": 0,
            "minimum_sales": 3,
            "items": [],
            "weights": weights,
            "available": {},
        }
    )
    query = (
        "profile=custom&price_weight=40&lease_weight=20&mrt_weight=20"
        "&school_weight=10&hawker_weight=10"
    )

    response = create_app(service).test_client().get(f"/api/shortlist?{query}")

    assert response.status_code == 200
    assert calls == [
        {"price": 40, "lease": 20, "mrt": 20, "school": 10, "hawker": 10}
    ]


@pytest.mark.parametrize(
    "query",
    [
        "profile=unknown",
        "profile=custom",
        "profile=custom&price_weight=0&lease_weight=0&mrt_weight=0"
        "&school_weight=0&hawker_weight=0",
        "profile=balanced&price_weight=20",
        "page=1",
        "unknown=x",
    ],
)
def test_api_rejects_ambiguous_or_invalid_parameters(query):
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get(f"/api/shortlist?{query}")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


def test_api_asks_for_narrower_filters_instead_of_truncating_candidates():
    service = SimpleNamespace(
        shortlist=lambda *_: {"too_broad": True, "candidate_limit": 2000}
    )

    response = create_app(service).test_client().get("/api/shortlist")

    assert response.status_code == 400
    assert response.json["error"]["message"].startswith("Too many blocks")


def test_location_repository_flattens_station_exits_and_hawker_points():
    class Collection:
        def __init__(self, documents):
            self.documents = documents

        def find(self, *_):
            return self.documents

    mongo = {
        "station_summary": Collection(
            [{"geometry": {"coordinates": [[103.8, 1.3], [103.81, 1.31]]}}]
        ),
        "hawker_centres": Collection(
            [{"geometry": {"coordinates": [103.82, 1.32]}}]
        ),
    }
    repository = LocationRepository(SimpleNamespace(mongo=mongo))
    repository.schools = lambda: (
        [SimpleNamespace(latitude=1.29, longitude=103.79)],
        1,
    )

    assert repository.shortlist_points() == {
        "school": [(1.29, 103.79)],
        "mrt": [(1.3, 103.8), (1.31, 103.81)],
        "hawker": [(1.32, 103.82)],
    }
