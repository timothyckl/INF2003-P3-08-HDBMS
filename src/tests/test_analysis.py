from types import SimpleNamespace
from typing import Any

import pytest

from hdbms.database.queries import Queries
from hdbms.database.records import RecordRepository
from hdbms.models.records import SearchFilters
from hdbms.services.administration import AdministrationService
from hdbms.services.analysis import AnalysisService


def test_comparison_distinguishes_unavailable_from_zero(
    db, auth, signed_in, transaction
):
    identifier = AdministrationService(RecordRepository(db), auth).save(
        "transactions", transaction
    )
    result: dict[str, Any] = dict(
        location=None,
        amenities=[],
        stations=[],
        collection_available={"hawker_centres": True, "mrt_exits": True},
        school_coordinates_available=True,
        notices=["Block coordinates are unavailable."],
    )
    amenities = SimpleNamespace(nearby=lambda *args: result)
    analysis = AnalysisService(Queries(db), amenities)
    records = analysis.selected([identifier])
    row = analysis.compare(records)[0]
    assert row["resale_price"] == 232000
    assert row["schools_within_radius"] is None
    assert row["hawker_centres_within_radius"] is None
    assert row["stations_within_radius"] is None
    assert row["proximity_notes"]
    result.update(location={"latitude": 1.3, "longitude": 103.8}, notices=[])
    row = analysis.compare(records)[0]
    assert row["schools_within_radius"] == 0
    assert row["hawker_centres_within_radius"] == 0
    assert row["stations_within_radius"] == 0
    assert row["nearest_station_within_radius_m"] is None


def test_comparison_marks_schools_unavailable_without_coordinates():
    result = dict(
        location={"latitude": 1.3, "longitude": 103.8},
        amenities=[],
        stations=[],
        collection_available={"hawker_centres": True, "mrt_exits": True},
        school_coordinates_available=False,
        notices=["School proximity results are incomplete."],
    )
    amenities = SimpleNamespace(nearby=lambda *args: result)
    analysis = AnalysisService(None, amenities)
    record: dict[str, Any] = {
        key: None
        for key in (
            "resale_id",
            "registration_month",
            "town",
            "blk_no",
            "street_name",
            "flat_type",
            "floor_area_sqm",
            "resale_price",
            "price_per_sqm",
            "remaining_lease_months",
            "year_completed",
        )
    }
    record["block_id"] = 1
    assert analysis.compare([record])[0]["schools_within_radius"] is None


def test_invalid_filters_rejected_before_query():
    analysis = AnalysisService(None, None)
    for filters in (
        SearchFilters(month_from="2026-13"),
        SearchFilters(month_from="2026-10", month_to="2026-01"),
        SearchFilters(price_min=500000, price_max=100000),
    ):
        with pytest.raises(ValueError):
            analysis.search(filters)


def test_search_forwards_page_size_without_changing_default():
    calls = []
    queries = SimpleNamespace(
        search=lambda filters, page, page_size: calls.append(
            (filters, page, page_size)
        )
    )
    analysis = AnalysisService(queries, None)
    filters = SearchFilters(flat_type="4 ROOM")

    analysis.search(filters, page=2, page_size=25)
    analysis.search(filters, page=1)

    assert calls == [(filters, 2, 25), (filters, 1, 50)]


def test_selected_transactions_keep_requested_order(
    db, auth, signed_in, transaction
):
    admin = AdministrationService(RecordRepository(db), auth)
    identifiers = [admin.save("transactions", transaction) for _ in range(2)]
    records = Queries(db).selected(list(reversed(identifiers)))
    assert [record["resale_id"] for record in records] == list(
        reversed(identifiers)
    )


@pytest.mark.parametrize("unavailable", ["hawker_centres", "mrt_exits"])
def test_comparison_retains_the_other_amenity_collection(
    db, auth, signed_in, transaction, unavailable
):
    from hdbms.services.amenities import AmenityService

    identifier = AdministrationService(RecordRepository(db), auth).save(
        "transactions", transaction
    )

    def nearby_documents(collection, *args):
        if collection == unavailable:
            raise RuntimeError("Simulated collection failure")
        return [
            dict(
                source_id=1,
                geometry={"coordinates": [103.8, 1.3]},
                properties={
                    "NAME": "Hawker",
                    "STATION_NA": "Station",
                    "EXIT_CODE": "A",
                },
                distance_metres=50,
            )
        ]

    repository = SimpleNamespace(
        block_coordinate=lambda _: dict(latitude=1.3, longitude=103.8),
        schools=lambda: ([], 0),
        nearby_documents=nearby_documents,
    )
    analysis = AnalysisService(Queries(db), AmenityService(repository))
    row = analysis.compare(analysis.selected([identifier]))[0]
    if unavailable == "hawker_centres":
        assert row["hawker_centres_within_radius"] is None
        assert row["nearest_hawker_centres_within_radius_m"] is None
        assert row["stations_within_radius"] == 1
        assert row["nearest_station_within_radius_m"] == 50
    else:
        assert row["stations_within_radius"] is None
        assert row["nearest_station_within_radius_m"] is None
        assert row["hawker_centres_within_radius"] == 1
        assert row["nearest_hawker_centres_within_radius_m"] == 50
    assert row["proximity_notes"]
