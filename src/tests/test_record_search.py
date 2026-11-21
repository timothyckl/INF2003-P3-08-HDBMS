"""Administrator search terms: road words, prices and sale months."""

import pytest

from hdbms.database.records import SALE_COLUMNS
from hdbms.models.records import SALE_SORTS
from hdbms.services.keywords import InvalidSearch, parse_record_search


def test_road_words_match_either_form():
    search = parse_record_search("Blk 406 Ang Mo Kio Avenue 10")
    assert search.words == (
        ("406",),
        ("ANG",),
        ("MO",),
        ("KIO",),
        ("AVENUE", "AVE"),
        ("10",),
    )
    assert parse_record_search("rd").words == (("RD", "ROAD"),)


@pytest.mark.parametrize(
    "text", ["300,000", "300000", "S$300,000", "$300000", "300,000.00"]
)
def test_sale_prices_are_read_with_or_without_commas(text):
    search = parse_record_search(text, sales=True)
    assert search.prices == (300000.0,) and search.words == ()


def test_small_numbers_stay_address_words():
    search = parse_record_search("406 10 9999", sales=True)
    assert search.prices == ()
    assert search.words == (("406",), ("10",), ("9999",))


@pytest.mark.parametrize(
    "text", ["Jun 2021", "jun 2021", "JUNE 2021", "June  2021"]
)
def test_sale_months_are_a_name_and_year(text):
    search = parse_record_search(text, sales=True)
    assert search.months == ("2021-06",) and search.words == ()


def test_months_mix_with_addresses_and_prices():
    search = parse_record_search("233 AMK Ave 3 Sept 2026 $300,000", True)
    assert search.months == ("2026-09",)
    assert search.prices == (300000.0,)
    assert search.words == (("233",), ("AMK",), ("AVE", "AVENUE"), ("3",))


@pytest.mark.parametrize(
    "text",
    [
        "2021-06",
        "06-2021",
        "06 2021",
        "0621",
        "1017",
        "10 12",
        "Jun-2021",
        "Jun2021",
        "Jun 21",
        "ANG MO KIO AVE 3 21",
    ],
)
def test_other_month_formats_stay_words(text):
    assert parse_record_search(text, sales=True).months == ()


def test_other_datasets_only_search_words():
    search = parse_record_search("Jun 2021 300,000 #7")
    assert search.months == () and search.prices == ()
    assert search.sale_ids == ()
    assert search.words == (
        ("JUN",),
        ("2021",),
        ("300",),
        ("000",),
        ("7",),
    )


def test_every_sort_has_an_order():
    assert set(SALE_COLUMNS) == set(SALE_SORTS)


@pytest.mark.parametrize(
    "text", ["#214086", "Sale #214086", "sale#214086", "# 214086"]
)
def test_sale_numbers_are_written_with_a_hash(text):
    search = parse_record_search(text, sales=True)
    assert search.sale_ids == (214086,)
    assert search.words == () and search.prices == ()


def test_plain_numbers_stay_prices_or_address_numbers():
    search = parse_record_search("214086 406 #12 Jan 2017", sales=True)
    assert search.sale_ids == (12,)
    assert search.prices == (214086.0,)
    assert search.months == ("2017-01",)
    assert search.words == (("406",),)


def test_a_sale_number_beyond_any_record_is_rejected():
    with pytest.raises(InvalidSearch, match="too large"):
        parse_record_search("#" + "9" * 20, sales=True)
