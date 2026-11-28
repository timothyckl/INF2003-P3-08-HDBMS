from types import SimpleNamespace

import pytest

from hdbms.api import create_app
from hdbms.database.locations import LocationRepository
from hdbms.models.records import SearchFilters
from hdbms.services.analysis import (
    BEST_MATCH_PRIORITIES,
    AnalysisService,
)


class AmenityLocations:
    def amenity_points(self):
        return {
            "mrt": [(1.3000, 103.8000)],
            "school": [(1.3010, 103.8010)],
            "hawker": [(1.3020, 103.8020)],
        }


def candidates():
    return [
        {
            "block_id": 1,
            "latitude": 1.3000,
            "longitude": 103.8000,
            "median_price_per_sqm": 4000.0,
            "median_remaining_lease_months": 500.0,
        },
        {
            "block_id": 2,
            "latitude": 1.3100,
            "longitude": 103.8100,
            "median_price_per_sqm": 5000.0,
            "median_remaining_lease_months": 800.0,
        },
    ]


def sale(resale_id, block_id):
    return {"resale_id": resale_id, "block_id": block_id}


class Queries:
    """Two scorable blocks, or more than best match can score."""

    def __init__(self, blocks=2):
        self.blocks = blocks
        self.searches = []

    def count(self, filters):
        return 3

    def scorable_blocks(self, filters, minimum_sales, limit):
        assert (minimum_sales, limit) == (3, 2000)
        return self.blocks

    def best_match_candidates(self, filters, minimum_sales):
        return candidates()

    def search(self, filters, page, page_size, sort=None, ranks=None):
        self.searches.append((sort, ranks))
        return [sale(10, 1), sale(11, 2), sale(12, 9)]


def test_ranked_blocks_explain_every_component_best_first():
    service = AnalysisService(Queries(), None, AmenityLocations())

    ranked = service.ranked_blocks(
        SearchFilters(town="TEST"), BEST_MATCH_PRIORITIES["balanced"]
    )

    assert [block["block_id"] for block in ranked] == [1, 2]
    assert ranked[0]["score"] == 80.0
    assert ranked[0]["components"] == {
        "price": 100.0,
        "lease": 0.0,
        "mrt": 100.0,
        "school": 100.0,
        "hawker": 100.0,
    }
    assert ranked[0]["distance_mrt_metres"] == 0.0
    assert ranked[1]["score"] == 20.0


def test_equal_scores_put_the_lower_price_per_square_metre_first():
    queries = Queries()
    blocks = candidates()
    # Block 2 is cheaper but has the shorter lease: with price and lease
    # weighted equally, both blocks score 50.
    blocks[1].update(
        latitude=1.3000,
        longitude=103.8000,
        median_price_per_sqm=3000.0,
        median_remaining_lease_months=400.0,
    )
    queries.best_match_candidates = lambda *_: blocks
    weights = {"price": 50, "lease": 50, "mrt": 0, "school": 0, "hawker": 0}

    ranked = AnalysisService(queries, None, AmenityLocations()).ranked_blocks(
        SearchFilters(), weights
    )

    assert [block["score"] for block in ranked] == [50.0, 50.0]
    assert [block["block_id"] for block in ranked] == [2, 1]


def test_missing_amenity_data_drops_out_instead_of_scoring_zero():
    queries = Queries()
    queries.best_match_candidates = lambda *_: candidates()[:1]
    locations = SimpleNamespace(
        amenity_points=lambda: {"mrt": [], "school": [], "hawker": []}
    )

    ranked = AnalysisService(queries, None, locations).ranked_blocks(
        SearchFilters(), BEST_MATCH_PRIORITIES["balanced"]
    )

    assert ranked[0]["score"] == pytest.approx(100.0)
    assert ranked[0]["components"]["mrt"] is None


def test_best_match_orders_by_block_rank_and_returns_the_top_blocks():
    queries = Queries()
    service = AnalysisService(queries, None, AmenityLocations())

    page = service.search_page(
        SearchFilters(town="TEST"), sort="best_match", priority="mrt"
    )

    sort, ranks = queries.searches[0]
    assert sort == "best_match"
    assert ranks == {1: 0, 2: 1}
    assert page["best_match_available"] is True
    top = page["top_blocks"]
    assert [block["block_id"] for block in top] == [1, 2]
    assert [item["match_score"] for item in page["items"]] == [
        top[0]["score"],
        top[1]["score"],
        None,
    ]
    assert page["items"][2]["match_components"] is None


def test_top_blocks_stop_at_five():
    queries = Queries()
    queries.best_match_candidates = lambda *_: [
        dict(candidates()[0], block_id=number) for number in range(1, 8)
    ]

    page = AnalysisService(queries, None, AmenityLocations()).search_page(
        SearchFilters(), sort="best_match"
    )

    assert len(page["top_blocks"]) == 5
    assert len(queries.searches[0][1]) == 7


def test_best_match_falls_back_to_newest_when_too_many_blocks_match():
    queries = Queries(blocks=2001)
    service = AnalysisService(queries, None, AmenityLocations())

    page = service.search_page(SearchFilters(), sort="best_match")

    assert queries.searches == [(None, {})]
    assert page["best_match_available"] is False
    assert "match_score" not in page["items"][0]
    assert "top_blocks" not in page


def test_other_sorts_report_availability_without_scoring():
    queries = Queries()
    queries.best_match_candidates = lambda *_: pytest.fail("scored blocks")

    page = AnalysisService(queries, None, None).search_page(
        SearchFilters(), sort="oldest"
    )

    assert page["best_match_available"] is True
    assert queries.searches == [("oldest", {})]


def test_service_rejects_an_unknown_priority():
    with pytest.raises(ValueError, match="priority"):
        AnalysisService(None, None).search_page(
            SearchFilters(), sort="best_match", priority="cheapest"
        )


def test_api_forwards_sort_and_priority_and_returns_scores():
    calls = []

    def search_page(filters, page, page_size, sort, priority):
        calls.append((filters, sort, priority))
        item = {
            name: None
            for name in (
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
                "property_block_id",
            )
        }
        item.update(match_score=81.3, match_components={"price": 90.0})
        return dict(
            total=1,
            items=[item],
            place=None,
            best_match_available=True,
            top_blocks=[{"block_id": 3, "score": 81.3}],
        )

    response = (
        create_app(SimpleNamespace(search_page=search_page))
        .test_client()
        .get("/api/transactions?town=BEDOK&sort=best_match&priority=mrt")
    )

    assert response.status_code == 200
    assert calls == [(SearchFilters(town="BEDOK"), "best_match", "mrt")]
    assert response.json["best_match_available"] is True
    assert response.json["items"][0]["match_score"] == 81.3
    assert response.json["items"][0]["match_components"] == {"price": 90.0}
    assert response.json["top_blocks"] == [{"block_id": 3, "score": 81.3}]


@pytest.mark.parametrize(
    "query",
    [
        "priority=mrt",
        "sort=newest&priority=mrt",
        "sort=best_match&priority=cheapest",
        "sort=best_match&priority=mrt&priority=price",
    ],
)
def test_api_rejects_a_priority_without_best_match_or_unknown(query):
    response = (
        create_app(SimpleNamespace())
        .test_client()
        .get(f"/api/transactions?{query}")
    )

    assert response.status_code == 400
    assert response.json["error"]["code"] == "invalid_request"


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

    assert repository.amenity_points() == {
        "school": [(1.29, 103.79)],
        "mrt": [(1.3, 103.8), (1.31, 103.81)],
        "hawker": [(1.32, 103.82)],
    }
