"""SQL queries shared by searches, comparisons and trend charts."""

import math
from decimal import Decimal

from sqlalchemy import (
    ColumnElement,
    and_,
    case,
    distinct,
    exists,
    func,
    literal,
    or_,
    select,
    true,
    union_all,
)
from sqlalchemy.orm import aliased

from hdbms.database.connections import translate_errors
from hdbms.models.keywords import AREA_TOLERANCE, NEAR_PLACE_METRES
from hdbms.models.records import SearchFilters
from hdbms.models.schema import (
    BlockCoordinate,
    DwellingStock,
    HdbBlock,
    PropertyInformation,
    ResaleTown,
    ResaleTransaction,
    Street,
)


@translate_errors
class Queries:
    def __init__(self, db):
        self.db = db

    @staticmethod
    def joined(statement, filters, block_id=None):
        t, p = ResaleTransaction, PropertyInformation
        statement = (
            statement.select_from(t)
            .join(HdbBlock)
            .join(Street)
            .outerjoin(
                ResaleTown,
                Street.bldg_contract_town == ResaleTown.bldg_contract_town,
            )
            .outerjoin(p, HdbBlock.block_id == p.block_id)
        )
        if block_id is not None:
            statement = statement.where(HdbBlock.block_id == block_id)
        conditions = [
            (filters.town, lambda v: ResaleTown.town == v),
            (filters.flat_type, lambda v: t.flat_type == v),
            (filters.month_from, lambda v: t.registration_month >= v),
            (filters.month_to, lambda v: t.registration_month <= v),
            (filters.price_min, lambda v: t.resale_price >= v),
            (filters.price_max, lambda v: t.resale_price <= v),
            (filters.area_min, lambda v: t.floor_area_sqm >= v),
            (filters.area_max, lambda v: t.floor_area_sqm <= v),
            (filters.flat_model, lambda v: t.flat_model == v),
            (filters.street_name, lambda v: Street.street_name == v),
            (filters.storey_min, lambda v: t.storey_lower >= v),
            (filters.storey_max, lambda v: t.storey_upper <= v),
            (filters.lease_min, lambda v: t.remaining_lease_months >= v),
            (filters.completed_from, lambda v: p.year_completed >= v),
            (filters.residential, lambda v: p.residential == v),
        ]
        for value, predicate in conditions:
            if value is not None and value != "":
                statement = statement.where(predicate(value))
        if filters.terms:
            statement = statement.where(
                *KeywordSearch.of(filters).conditions()
            )
        return statement

    @staticmethod
    def columns():
        t, p = ResaleTransaction, PropertyInformation
        total = (
            select(func.sum(DwellingStock.unit_count))
            .where(DwellingStock.block_id == HdbBlock.block_id)
            .correlate(HdbBlock)
            .scalar_subquery()
        )
        return [
            *t.__table__.columns,
            ResaleTown.town,
            HdbBlock.blk_no,
            Street.street_name,
            p.block_id.label("property_block_id"),
            p.max_floor_lvl,
            p.year_completed,
            p.residential,
            p.commercial,
            p.market_hawker,
            p.miscellaneous,
            p.multistorey_carpark,
            p.precinct_pavilion,
            total.label("total_dwelling_units"),
            (t.resale_price / t.floor_area_sqm).label("price_per_sqm"),
        ]

    def count(self, filters, block_id=None):
        statement = self.joined(select(func.count()), filters, block_id)
        with self.db.session() as session:
            return session.scalar(statement)

    def any(self, filters):
        statement = select(exists(self.joined(select(literal(1)), filters)))
        with self.db.session() as session:
            return bool(session.scalar(statement))

    def search(self, filters, page=1, page_size=50, block_id=None):
        if page < 1 or not 1 <= page_size <= 200:
            raise ValueError("Invalid pagination.")
        base = self.joined(select(*self.columns()), filters, block_id)
        relevance = (
            KeywordSearch.of(filters).relevance() if filters.terms else []
        )
        with self.db.session() as session:
            records = (
                session.execute(
                    base.order_by(
                        *relevance,
                        ResaleTransaction.registration_month.desc(),
                        ResaleTransaction.resale_id.desc(),
                    )
                    .offset((page - 1) * page_size)
                    .limit(page_size)
                )
                .mappings()
                .all()
            )
        return [serialise(dict(r)) for r in records]

    def block(self, block_id):
        statement = (
            select(
                HdbBlock.block_id,
                HdbBlock.blk_no,
                Street.street_name,
                ResaleTown.town,
            )
            .select_from(HdbBlock)
            .join(Street)
            .outerjoin(
                ResaleTown,
                Street.bldg_contract_town == ResaleTown.bldg_contract_town,
            )
            .where(HdbBlock.block_id == block_id)
        )
        with self.db.session() as session:
            row = session.execute(statement).mappings().one_or_none()
            return dict(row) if row is not None else None

    def selected(self, identifiers):
        if not identifiers:
            return []
        query = self.joined(select(*self.columns()), SearchFilters()).where(
            ResaleTransaction.resale_id.in_(identifiers)
        )
        with self.db.session() as session:
            records = [
                serialise(dict(r)) for r in session.execute(query).mappings()
            ]
        order = {
            identifier: index for index, identifier in enumerate(identifiers)
        }
        return sorted(records, key=lambda row: order[row["resale_id"]])

    def map_blocks(self, filters, scope="matching"):
        """Group sales in SQL while retaining blocks without coordinates."""
        t, c = ResaleTransaction, BlockCoordinate
        columns = (
            HdbBlock.block_id,
            HdbBlock.blk_no,
            Street.street_name,
            ResaleTown.town,
            c.status.label("coordinate_status"),
            c.latitude,
            c.longitude,
        )
        statement = select(
            *columns,
            func.count(t.resale_id).label("transactions_in_scope"),
        )
        if scope == "matching":
            statement = self.joined(statement, filters)
        elif scope == "all":
            statement = (
                statement.select_from(HdbBlock)
                .join(Street)
                .outerjoin(
                    ResaleTown,
                    Street.bldg_contract_town == ResaleTown.bldg_contract_town,
                )
                .outerjoin(t, t.block_id == HdbBlock.block_id)
            )
        else:
            raise ValueError("Unknown map scope.")
        statement = (
            statement.outerjoin(c, c.block_id == HdbBlock.block_id)
            .group_by(*columns)
            .order_by(HdbBlock.block_id)
        )
        with self.db.session() as session:
            return [
                serialise(dict(row))
                for row in session.execute(statement).mappings()
            ]

    def summaries(self, filters, by="month"):
        if by not in {"month", "town"}:
            raise ValueError("Unknown summary grouping.")
        t = ResaleTransaction
        group = t.registration_month if by == "month" else ResaleTown.town
        statement = (
            self.joined(
                select(
                    group.label(by),
                    func.count().label("transactions"),
                    func.avg(t.resale_price).label("mean_price"),
                    func.percentile_cont(0.5)
                    .within_group(t.resale_price)
                    .label("median_price"),
                    func.avg(t.resale_price / t.floor_area_sqm).label(
                        "mean_price_per_sqm"
                    ),
                ),
                filters,
            )
            .group_by(group)
            .order_by(group)
        )
        with self.db.session() as session:
            return [
                serialise(dict(r))
                for r in session.execute(statement).mappings()
            ]

    def choices(self):
        with self.db.session() as session:
            return {
                name: list(
                    session.scalars(select(distinct(column)).order_by(column))
                )
                for name, column in {
                    "town": ResaleTown.town,
                    "flat_type": ResaleTransaction.flat_type,
                    "flat_model": ResaleTransaction.flat_model,
                    "street_name": Street.street_name,
                }.items()
            }


METRES_PER_DEGREE = 111320


def searchable(parts):
    """Upper-case text padded with spaces so words match by prefix."""
    text: ColumnElement[str] = literal(" ")
    for part in parts:
        text = text.concat(part).concat(" ")
    for old, new in (("'", ""), ("-", " "), (".", " ")):
        text = func.replace(text, old, new)
    return func.upper(text)


def word_match(text, alternatives, whole=False):
    end = " %" if whole else "%"
    return or_(*(text.like(f"% {alt}{end}") for alt in alternatives))


class KeywordSearch:
    """Translate keywords into SQL shared by PostgreSQL and SQLite."""

    def __init__(self, keywords, near=()):
        self.keywords = keywords
        self.near = near
        t = ResaleTransaction
        address = (
            HdbBlock.blk_no,
            Street.street_name,
            func.coalesce(ResaleTown.town, ""),
        )
        self.address = searchable(address)
        self.text = searchable((*address, t.flat_type, t.flat_model))

    @classmethod
    def of(cls, filters):
        return cls(filters.terms, filters.near)

    def _word(self, alternatives, whole=False):
        return word_match(self.text, alternatives, whole)

    def _distances(self):
        """Each block's flat-earth squared metres to each place point.

        A station's exits stay separate points, so the smallest value is the
        distance to its nearest recorded exit. The approximation is accurate
        over the few kilometres searched.
        """
        coordinate = aliased(BlockCoordinate)
        points = union_all(
            *(
                select(
                    literal(latitude).label("latitude"),
                    literal(longitude).label("longitude"),
                )
                for latitude, longitude in self.near
            )
        ).subquery()
        scale = math.cos(math.radians(self.near[0][0]))
        north = (coordinate.latitude - points.c.latitude) * METRES_PER_DEGREE
        east = (
            (coordinate.longitude - points.c.longitude)
            * METRES_PER_DEGREE
            * scale
        )
        return coordinate, points, north * north + east * east

    def _nearby_blocks(self):
        coordinate, points, distance = self._distances()
        return (
            select(coordinate.block_id)
            .select_from(coordinate)
            .join(points, true())
            .where(distance <= NEAR_PLACE_METRES**2)
        )

    def _block_distance(self):
        coordinate, points, distance = self._distances()
        return (
            select(func.min(distance))
            .select_from(coordinate)
            .join(points, true())
            .where(coordinate.block_id == HdbBlock.block_id)
            .correlate(HdbBlock)
            .scalar_subquery()
        )

    def _place(self, number):
        """Match a block number, with any letter suffix, or street number."""
        if not number.is_integer():
            return None
        digits = str(int(number))
        block = func.upper(HdbBlock.blk_no)
        return or_(
            self.address.like(f"% {digits} %"),
            and_(
                func.length(block) == len(digits) + 1,
                func.substr(block, 1, len(digits)) == digits,
                func.substr(block, len(digits) + 1, 1).between("A", "Z"),
            ),
        )

    @staticmethod
    def _area_gap(number):
        return func.abs(ResaleTransaction.floor_area_sqm - number) / max(
            number, 1
        )

    def conditions(self):
        conditions: list[ColumnElement[bool]]
        if self.near:
            # The words named the place, so they no longer match addresses.
            conditions = [HdbBlock.block_id.in_(self._nearby_blocks())]
        else:
            conditions = [self._word(word) for word in self.keywords.words]
        conditions += [
            ResaleTransaction.flat_type == flat_type
            for flat_type in self.keywords.flat_types
        ]
        for number, may_be_place in self.keywords.numbers:
            near = self._area_gap(number) <= AREA_TOLERANCE
            place = self._place(number) if may_be_place else None
            conditions.append(near if place is None else or_(near, place))
        return conditions

    def relevance(self):
        """Nearest or whole-word matches first, then places and areas."""
        order = []
        if self.near:
            order.append(self._block_distance())
        elif self.keywords.words:
            order.append(
                sum(
                    case((self._word(word, whole=True), 0), else_=1)
                    for word in self.keywords.words
                )
            )
        gaps = []
        for number, may_be_place in self.keywords.numbers:
            place = self._place(number) if may_be_place else None
            gap = self._area_gap(number)
            gaps.append(gap if place is None else case((place, 0), else_=gap))
        if gaps:
            order.append(sum(gaps))
        return order


def serialise(row):
    return {
        key: float(value) if isinstance(value, Decimal) else value
        for key, value in row.items()
    }
