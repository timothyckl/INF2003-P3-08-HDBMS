from types import SimpleNamespace

import pytest

from hdbms.database.queries import Queries
from hdbms.database.records import RecordRepository
from hdbms.models.records import SearchFilters
from hdbms.services.administration import AdministrationService
from hdbms.services.analysis import AnalysisService


def test_compare_selected_rejects_more_than_four_sales():
    analysis = AnalysisService(None, None)

    with pytest.raises(ValueError, match="up to four"):
        analysis.compare_selected([1, 2, 3, 4, 5])


def test_invalid_filters_rejected_before_query():
    analysis = AnalysisService(None, None)
    for filters in (
        SearchFilters(month_from="2026-13"),
        SearchFilters(month_from="2026-10", month_to="2026-01"),
        SearchFilters(price_min=500000, price_max=100000),
    ):
        with pytest.raises(ValueError):
            analysis.search_page(filters)


def test_search_forwards_page_size_without_changing_default():
    calls = []
    queries = SimpleNamespace(
        count=lambda filters: 1,
        scorable_blocks=lambda *_: 1,
        search=lambda filters, page, page_size, **_: calls.append(
            (filters, page, page_size)
        ),
    )
    analysis = AnalysisService(queries, None)
    filters = SearchFilters(flat_type="4 ROOM")

    analysis.search_page(filters, page=2, page_size=25)
    analysis.search_page(filters, page=1)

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
