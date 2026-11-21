"""Free-text search terms and the places they can name."""

from dataclasses import dataclass

MAX_LENGTH = 100
MAX_TERMS = 8
AREA_TOLERANCE = 0.1
NEAR_PLACE_METRES = 1000


@dataclass(frozen=True)
class Keywords:
    """Words match addresses and flats; numbers match places or areas."""

    words: tuple[tuple[str, ...], ...] = ()
    flat_types: tuple[str, ...] = ()
    numbers: tuple[tuple[float, bool], ...] = ()


@dataclass(frozen=True)
class RecordSearch:
    """Administrator search: name or address words, sale prices and months,
    and sale numbers written as #214086.

    Every term must match. Months use YYYY-MM.
    """

    words: tuple[tuple[str, ...], ...] = ()
    prices: tuple[float, ...] = ()
    months: tuple[str, ...] = ()
    sale_ids: tuple[int, ...] = ()


@dataclass(frozen=True)
class Place:
    """A named school, MRT station or hawker centre; stations keep exits."""

    name: str
    kind: str
    points: tuple[tuple[float, float], ...]
