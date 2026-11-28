"""Read-only additions: result sorts, price bands, unit mix, record counts."""

from decimal import Decimal

import pytest
from pymongo.errors import ConnectionFailure

from hdbms.api import create_app
from hdbms.database.queries import Queries
from hdbms.database.records import RecordRepository
from hdbms.models.records import SearchFilters
from hdbms.models.schema import (
    DwellingStock,
    PropertyInformation,
    ResaleTransaction,
)
from hdbms.services.analysis import AnalysisService

PRICES = {"2017-01": "300000", "2019-06": "450000", "2021-03": "380000"}


@pytest.fixture
def sales(db):
    """Three sales and property information at the fixture's block."""
    with db.session.begin() as session:
        session.add(
            PropertyInformation(
                block_id=1,
                max_floor_lvl=12,
                year_completed=1979,
                residential=True,
                commercial=False,
                market_hawker=False,
                miscellaneous=False,
                multistorey_carpark=False,
                precinct_pavilion=False,
            )
        )
        session.flush()
        session.add_all(
            [
                DwellingStock(
                    block_id=1,
                    dwelling_type=kind,
                    tenure=tenure,
                    unit_count=count,
                )
                for kind, tenure, count in (
                    ("2room", "rental", 139),
                    ("2room", "sold", 81),
                    ("3room", "sold", 0),
                )
            ]
        )
        session.add_all(
            ResaleTransaction(
                block_id=1,
                registration_month=month,
                flat_type="2 ROOM",
                storey_lower=10,
                storey_upper=12,
                floor_area_sqm=Decimal("44"),
                flat_model="Improved",
                lease_commence_year=1979,
                remaining_lease_months=736,
                resale_price=Decimal(price),
            )
            for month, price in PRICES.items()
        )
    return db


def months(rows):
    return [row["registration_month"] for row in rows]


def test_results_follow_the_chosen_sort(sales):
    queries = Queries(sales)
    filters = SearchFilters()
    assert months(queries.search(filters)) == [
        "2021-03",
        "2019-06",
        "2017-01",
    ]
    assert months(queries.search(filters, sort="oldest")) == [
        "2017-01",
        "2019-06",
        "2021-03",
    ]
    assert months(queries.search(filters, sort="price_high")) == [
        "2019-06",
        "2021-03",
        "2017-01",
    ]
    assert months(queries.search(filters, sort="price_low")) == [
        "2017-01",
        "2021-03",
        "2019-06",
    ]
    with pytest.raises(ValueError, match="sort"):
        AnalysisService(queries, None).search_page(filters, sort="cheapest")


def test_price_bands_count_every_sale_and_ignore_the_price_range(sales):
    analysis = AnalysisService(Queries(sales), None)
    result = analysis.price_distribution(SearchFilters(price_max=310000))
    assert result["total"] == 3
    assert len(result["bands"]) == 24
    assert sum(band["count"] for band in result["bands"]) == 3
    assert result["bands"][0] == dict(min=300000, max=306250, count=1)
    assert result["bands"][-1]["max"] == 450000
    assert result["bands"][-1]["count"] == 1
    empty = analysis.price_distribution(SearchFilters(town="NO SUCH TOWN"))
    assert empty == dict(total=0, bands=[])


def test_unit_mix_lists_recorded_units_largest_first(sales):
    assert Queries(sales).dwelling_mix(1) == [
        dict(dwelling_type="2room", tenure="rental", unit_count=139),
        dict(dwelling_type="2room", tenure="sold", unit_count=81),
    ]


def test_api_sorts_bands_and_unit_mix(sales):
    client = create_app(
        AnalysisService(Queries(sales), None), secret_key="test-secret"
    ).test_client()
    response = client.get("/api/transactions?sort=price_low")
    assert response.status_code == 200
    assert [item["resale_price"] for item in response.json["items"]] == [
        300000,
        380000,
        450000,
    ]
    for query in ("sort=cheapest", "sort=newest&sort=oldest"):
        assert client.get(f"/api/transactions?{query}").status_code == 400
    bands = client.get("/api/price-distribution?flat_type=2+ROOM")
    assert bands.status_code == 200 and bands.json["total"] == 3
    assert client.get("/api/price-distribution?page=1").status_code == 400
    sale_id = response.json["items"][0]["resale_id"]
    detail = client.get(f"/api/transactions/{sale_id}").json
    assert detail["property"]["dwelling_mix"][0] == dict(
        dwelling_type="2room", tenure="rental", unit_count=139
    )


class Collection:
    def __init__(self, count):
        self.count = count

    def count_documents(self, _query):
        if self.count is None:
            raise ConnectionFailure("down")
        return self.count


def test_admin_counts_need_sign_in_and_mark_unavailable_collections(
    sales,
):
    sales.mongo = {
        "hawker_centres": Collection(129),
        "mrt_exits": Collection(None),
    }
    client = create_app(
        admin_repository=RecordRepository(sales),
        admin_credentials=("admin", "test-password-long"),
        secret_key="isolated-test-secret",
    ).test_client()
    assert client.get("/api/admin/counts").status_code == 401
    token = client.get("/api/admin/session").json["csrf_token"]
    client.post(
        "/api/admin/login",
        json={"username": "admin", "password": "test-password-long"},
        headers={"X-CSRF-Token": token},
    )
    assert client.get("/api/admin/counts?x=1").status_code == 400
    assert client.get("/api/admin/counts").json["counts"] == {
        "transactions": 3,
        "properties": 1,
        "schools": 0,
        "hawker_centres": 129,
        "mrt_exits": None,
    }
