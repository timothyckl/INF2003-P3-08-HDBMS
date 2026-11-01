"""Parse free-text search into address, flat and number terms."""

import re

from hdbms.models.keywords import MAX_LENGTH, MAX_TERMS, Keywords
from hdbms.models.records import ROAD_WORDS

IGNORED = {"BLK", "BLOCK"}
SHORT_WORDS = {full: short for short, full in ROAD_WORDS.items()}
FLAT_TYPE = re.compile(r"\b([1-5])\s*-?\s*(?:ROOM|RM)S?\b")
AREA = re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:SQM|SQ\s?M|M2|M²)(?=\s|$)")
NUMBER = re.compile(r"\d+(?:\.\d+)?")


class InvalidSearch(ValueError):
    """The search text is too long or has too many terms."""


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
            alternatives = (
                token,
                SHORT_WORDS.get(token),
                ROAD_WORDS.get(token),
            )
            words.append(tuple(dict.fromkeys(filter(None, alternatives))))
    if len(words) + len(flat_types) + len(numbers) > MAX_TERMS:
        raise InvalidSearch(f"Use at most {MAX_TERMS} search terms.")
    return Keywords(tuple(words), flat_types, tuple(numbers))
