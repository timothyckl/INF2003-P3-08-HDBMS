"""Keyword parsing, relevance ordering and the search parameter."""

import re
from types import SimpleNamespace

import pytest
from pymongo.errors import ConnectionFailure

from hdbms.api import create_app
from hdbms.database.locations import LocationRepository
from hdbms.database.queries import Queries
from hdbms.models.records import SearchFilters
from hdbms.models.schema import (
    BlockCoordinate,
    ContractTown,
    HdbBlock,
    ResaleTown,
    ResaleTransaction,
    School,
    SchoolCoordinate,
    SchoolLocation,
    Street,
)
from hdbms.services.analysis import AnalysisService
from hdbms.services.keywords import InvalidSearch, parse_keywords


def test_parse_separates_words_flat_types_and_numbers():
    keywords = parse_keywords("Blk 406 Bedok North Avenue 4-room 92.5 sqm")

    assert keywords.words == (
        ("BEDOK",),
        ("NORTH", "NTH"),
        ("AVENUE", "AVE"),
    )
    assert keywords.flat_types == ("4 ROOM",)
    assert keywords.numbers == ((92.5, False), (406.0, True))


def test_parse_ignores_apostrophes_and_punctuation():
    keywords = parse_keywords("St. George's, 5rm")

    assert keywords.words == (("ST", "STREET"), ("GEORGES",))
    assert keywords.flat_types == ("5 ROOM",)


@pytest.mark.parametrize(
    "text, message",
    [("a " * 9, "at most 8 search terms"), ("x" * 101, "100 characters")],
)
def test_parse_limits_search_size(text, message):
    with pytest.raises(InvalidSearch, match=message):
        parse_keywords(text)


@pytest.fixture
def sales(db):
    with db.session.begin() as session:
        session.add(ContractTown(bldg_contract_town="BD"))
        session.flush()
        session.add_all(
            [
                ResaleTown(town="BEDOK", bldg_contract_town="BD"),
                Street(street_name="BEDOK NTH AVE 4", bldg_contract_town="BD"),
            ]
        )
        session.flush()
        session.add_all(
            [
                HdbBlock(street_id=2, blk_no="90"),
                HdbBlock(street_id=2, blk_no="406A"),
            ]
        )
        session.flush()
        rows = [
            (1, "2024-01", "4 ROOM", 92, "Model A"),
            (1, "2024-02", "4 ROOM", 100, "Model A"),
            (2, "2023-01", "3 ROOM", 70, "Apartment"),
            (3, "2022-01", "EXECUTIVE", 140, "Model A"),
            (3, "2024-03", "4 ROOM", 95, "Model A"),
        ]
        session.add_all(
            ResaleTransaction(
                block_id=block,
                registration_month=month,
                flat_type=flat_type,
                storey_lower=1,
                storey_upper=3,
                floor_area_sqm=area,
                flat_model=model,
                lease_commence_year=1980,
                remaining_lease_months=600,
                resale_price=400000,
            )
            for block, month, flat_type, area, model in rows
        )
    return Queries(db)


def addresses(queries, text):
    filters = SearchFilters(terms=parse_keywords(text))
    rows = queries.search(filters)
    assert queries.count(filters) == len(rows)
    return [(r["blk_no"], r["flat_type"], r["floor_area_sqm"]) for r in rows]


def test_words_match_address_prefixes_and_flat_types(sales):
    assert addresses(sales, "bedok north avenue exec") == [
        ("406A", "EXECUTIVE", 140)
    ]
    assert [row[0] for row in addresses(sales, "ang mo")] == ["406", "406"]
    # Address words match per block; flat-model words still match per sale.
    assert addresses(sales, "apartment bedok") == [("90", "3 ROOM", 70)]


def test_numbers_rank_exact_places_before_nearest_areas(sales):
    assert addresses(sales, "90") == [
        ("90", "3 ROOM", 70),
        ("406", "4 ROOM", 92),
        ("406A", "4 ROOM", 95),
    ]


def test_block_numbers_match_letter_suffixes_and_street_numbers(sales):
    assert {row[0] for row in addresses(sales, "406")} == {"406", "406A"}
    assert {row[0] for row in addresses(sales, "bedok 4")} == {"90", "406A"}


def test_area_units_only_match_floor_area(sales):
    assert addresses(sales, "90 sqm") == [
        ("406", "4 ROOM", 92),
        ("406A", "4 ROOM", 95),
    ]


def test_flat_type_phrases_combine_with_words(sales):
    assert addresses(sales, "4 room bedok") == [("406A", "4 ROOM", 95)]
    assert addresses(sales, "xyz") == []


def test_whole_words_rank_before_prefixes(sales):
    rows = addresses(sales, "a")
    assert len(rows) == 5
    assert rows[-1] == ("90", "3 ROOM", 70)


def test_search_parameter_is_forwarded():
    seen = []
    service = SimpleNamespace(
        search_page=lambda filters, *_: seen.append(filters)
        or dict(total=0, items=[], place=None, best_match_available=False)
    )
    client = create_app(service).test_client()

    assert client.get("/api/transactions?q=bedok%2090").status_code == 200
    assert seen[0].keywords == "bedok 90"


def test_service_rejects_oversized_search_as_bad_request():
    client = create_app(AnalysisService(None, None)).test_client()

    response = client.get("/api/transactions?q=" + "a+" * 8 + "a")
    assert response.status_code == 400
    assert "at most 8 search terms" in response.json["error"]["message"]


class Places:
    """MongoDB stand-in that returns fixed documents or fails."""

    def __init__(self, documents=(), fail=False):
        self.documents = documents
        self.fail = fail

    def aggregate(self, _pipeline):
        if self.fail:
            raise ConnectionFailure("mongo-down")
        return iter(self.documents)


def station_document(*points):
    """A stored station summary row: one MultiPoint of its exits."""
    return {
        "name": "KEMBANGAN MRT STATION",
        "geometry": {
            "type": "MultiPoint",
            "coordinates": [[lon, lat] for lat, lon in points],
        },
    }


@pytest.fixture
def places(db, sales):
    with db.session.begin() as session:
        session.add_all(
            BlockCoordinate(
                block_id=block,
                latitude=latitude,
                longitude=longitude,
                status="matched",
                lookup_address=f"BLOCK {block}",
            )
            for block, latitude, longitude in (
                (1, 1.37, 103.85),
                (2, 1.3302, 103.9305),
                (3, 1.333, 103.9302),
            )
        )
        session.add(SchoolLocation(postal_code="460123", address="1 TEST RD"))
        session.flush()
        session.add_all(
            [
                School(
                    school_name="BEDOK GREEN SECONDARY SCHOOL", location_id=1
                ),
                SchoolCoordinate(
                    location_id=1,
                    latitude=1.3302,
                    longitude=103.9302,
                    status="matched",
                    lookup_address="1 TEST RD",
                ),
            ]
        )
    db.mongo = {"station_summary": Places(), "hawker_centres": Places()}
    return AnalysisService(Queries(db), None, LocationRepository(db))


def found(service, text):
    page = service.search_page(SearchFilters(keywords=text))
    assert page["total"] == len(page["items"])
    return [
        (r["blk_no"], r["flat_type"], r["floor_area_sqm"])
        for r in page["items"]
    ]


def test_school_names_find_sales_nearest_first(places):
    place = places.search_page(SearchFilters(keywords="green secondary"))[
        "place"
    ]
    assert (place.name, place.kind) == (
        "BEDOK GREEN SECONDARY SCHOOL",
        "school",
    )
    assert found(places, "Green Secondary School") == [
        ("90", "3 ROOM", 70),
        ("406A", "4 ROOM", 95),
        ("406A", "EXECUTIVE", 140),
    ]
    assert found(places, "green secondary 4 room") == [("406A", "4 ROOM", 95)]


def test_addresses_take_priority_over_place_names(places):
    page = places.search_page(SearchFilters(keywords="bedok"))
    assert page["place"] is None
    assert {row[0] for row in found(places, "bedok")} == {"90", "406A"}
    assert found(places, "unknown place") == []


def test_station_distance_uses_the_nearest_exit(db, places):
    # The second exit is about 2.2 km east. Averaging the two exits would put
    # both Bedok blocks just over 1 km away; the nearest exit keeps them.
    db.mongo["station_summary"] = Places(
        [station_document((1.333, 103.9302), (1.333, 103.9502))]
    )
    page = places.search_page(SearchFilters(keywords="Kembangan MRT"))
    assert page["place"].kind == "MRT station"
    assert len(page["place"].points) == 2
    assert [row[0] for row in found(places, "Kembangan MRT")] == [
        "406A",
        "406A",
        "90",
    ]


def test_school_names_still_resolve_when_mongodb_is_down(db, places):
    db.mongo = {
        "station_summary": Places(fail=True),
        "hawker_centres": Places(fail=True),
    }
    assert found(places, "Green Secondary")[0] == ("90", "3 ROOM", 70)


def test_mongodb_name_filter_matches_word_starts_and_apostrophes():
    query = LocationRepository.name_filter(
        "name", parse_keywords("st georges").words
    )
    patterns = [part["name"]["$regex"] for part in query["$and"]]

    def matches(name):
        return all(re.search(p, name, re.IGNORECASE) for p in patterns)

    assert matches("ST. GEORGE'S MRT STATION")
    assert not matches("EAST GEORGES")
