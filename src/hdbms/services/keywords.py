"""Parse free-text search into address, flat, number, price and month terms."""

import re

from hdbms.models.keywords import (
    MAX_LENGTH,
    MAX_TERMS,
    Keywords,
    RecordSearch,
)
from hdbms.models.records import ROAD_WORDS

IGNORED = {"BLK", "BLOCK"}
SHORT_WORDS = {full: short for short, full in ROAD_WORDS.items()}
FLAT_TYPE = re.compile(r"\b([1-5])\s*-?\s*(?:ROOM|RM)S?\b")
AREA = re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:SQM|SQ\s?M|M2|M²)(?=\s|$)")
NUMBER = re.compile(r"\d+(?:\.\d+)?")

MONTH_NAMES = (
    "JANUARY",
    "FEBRUARY",
    "MARCH",
    "APRIL",
    "MAY",
    "JUNE",
    "JULY",
    "AUGUST",
    "SEPTEMBER",
    "OCTOBER",
    "NOVEMBER",
    "DECEMBER",
)
MONTH_WORD = "|".join(
    ["SEPT"] + [f"{name[:3]}(?:{name[3:]})?" for name in MONTH_NAMES]
)
# A sale month is a month name or its short form, then a four-digit year.
MONTH = re.compile(rf"(?<![\w-])({MONTH_WORD})\s+(\d{{4}})(?![\w-])")
PRICE = re.compile(r"(?:S?\$)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?")
# Block, street and floor-area numbers stay below this; larger is a price.
LEAST_PLAIN_PRICE = 10000
# A sale number: #214086, optionally after the word SALE.
SALE_ID = re.compile(r"(?:\bSALE\s*)?#\s*(\d+)\b")
# The largest record number the database can hold (a signed 64-bit integer).
LARGEST_ID = 2**63 - 1


class InvalidSearch(ValueError):
    """The search text is too long or has too many terms."""


def road_alternatives(word):
    """The word with its road abbreviation or full road word, if any."""
    alternatives = (word, SHORT_WORDS.get(word), ROAD_WORDS.get(word))
    return tuple(dict.fromkeys(filter(None, alternatives)))


def parse_keywords(text):
    if len(text) > MAX_LENGTH:
        raise InvalidSearch(
            f"Search text must be at most {MAX_LENGTH} characters."
        )
    text = text.upper().replace("'", "")
    flat_types = tuple(f"{size} ROOM" for size in FLAT_TYPE.findall(text))
    text = FLAT_TYPE.sub(" ", text)
    numbers = [(float(area), False) for area in AREA.findall(text)]
    text = AREA.sub(" ", text)
    words = []
    for token in re.findall(r"[A-Z0-9.]+", text):
        token = token.strip(".")
        if not token or token in IGNORED:
            continue
        if NUMBER.fullmatch(token):
            numbers.append((float(token), "." not in token))
        else:
            words.append(road_alternatives(token))
    if len(words) + len(flat_types) + len(numbers) > MAX_TERMS:
        raise InvalidSearch(f"Use at most {MAX_TERMS} search terms.")
    return Keywords(tuple(words), flat_types, tuple(numbers))


def _month(name, year):
    month = next(
        index
        for index, full in enumerate(MONTH_NAMES, 1)
        if name.startswith(full[:3])
    )
    return f"{year}-{month:02d}"


def take_months(text):
    """Return the YYYY-MM months in upper-case text and the text left over.

    A month is written as a name and a year, such as JAN 2017.
    """
    months = tuple(_month(*parts) for parts in MONTH.findall(text))
    return months, MONTH.sub(" ", text)


def _price(token):
    match = PRICE.fullmatch(token)
    if not match:
        return None
    price = float(match.group(1).replace(",", "") + (match.group(2) or ""))
    marked = "$" in token or "," in token
    return price if marked or price >= LEAST_PLAIN_PRICE else None


def take_sale_ids(text):
    """Return the sale numbers in upper-case text and the text left over.

    A sale number is written with #, as Explore shows it: #214086 or
    SALE #214086. A plain number stays a price or an address number.
    """
    sale_ids = tuple(int(number) for number in SALE_ID.findall(text))
    if any(sale_id > LARGEST_ID for sale_id in sale_ids):
        raise InvalidSearch("A sale number is too large.")
    return sale_ids, SALE_ID.sub(" ", text)


def parse_record_search(text, sales=False):
    """Words match names or addresses; sales also match prices, months and
    sale numbers."""
    text = text.upper().replace("'", "")
    months: tuple[str, ...] = ()
    sale_ids: tuple[int, ...] = ()
    if sales:
        months, text = take_months(text)
        sale_ids, text = take_sale_ids(text)
    words: list[tuple[str, ...]] = []
    prices: list[float] = []
    for token in text.split():
        price = _price(token) if sales else None
        if price is not None:
            prices.append(price)
            continue
        words.extend(
            road_alternatives(word)
            for word in re.findall(r"[A-Z0-9]+", token)
            if word not in IGNORED
        )
    return RecordSearch(tuple(words), tuple(prices), months, sale_ids)
