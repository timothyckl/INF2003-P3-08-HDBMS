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
from hdbms.models.schema import (
    BlockCoordinate,
    DwellingStock,
    block_address,
    sale_details,
)


@translate_errors
class Queries:
    def __init__(self, db):
        self.db = db

    @staticmethod
    def joined(statement, filters, block_id=None):
        """Read the sale_details view with the chosen filters applied."""
        s = sale_details.c
        statement = statement.select_from(sale_details)
        if block_id is not None:
            statement = statement.where(s.block_id == block_id)
        conditions = [
            (filters.town, lambda v: s.town == v),
            (filters.flat_type, lambda v: s.flat_type == v),
            (filters.month_from, lambda v: s.registration_month >= v),
            (filters.month_to, lambda v: s.registration_month <= v),
            (filters.price_min, lambda v: s.resale_price >= v),
            (filters.price_max, lambda v: s.resale_price <= v),
            (filters.area_min, lambda v: s.floor_area_sqm >= v),
            (filters.area_max, lambda v: s.floor_area_sqm <= v),
            (filters.flat_model, lambda v: s.flat_model == v),
            (filters.street_name, lambda v: s.street_name == v),
            (filters.storey_min, lambda v: s.storey_lower >= v),
            (filters.storey_max, lambda v: s.storey_upper <= v),
            (filters.lease_min, lambda v: s.remaining_lease_months >= v),
            (filters.completed_from, lambda v: s.year_completed >= v),
            (filters.residential, lambda v: s.residential == v),
        ]
        for value, predicate in conditions:
            if value is not None and value != "":
                statement = statement.where(predicate(value))
        if filters.terms:
            statement = statement.where(
                *KeywordSearch.of(filters).conditions()
            )
        return statement

    def count(self, filters, block_id=None):
        statement = self.joined(select(func.count()), filters, block_id)
        with self.db.session() as session:
            return session.scalar(statement)

    def any(self, filters):
        statement = select(exists(self.joined(select(literal(1)), filters)))
        with self.db.session() as session:
            return bool(session.scalar(statement))

    @staticmethod
    def _order(filters, sort, ranks=None):
        """A chosen sort, or the closest matches and then the newest."""
        s = sale_details.c
        if sort == "best_match":
            # Blocks in rank order, unranked ones last; cheapest sale first.
            rank = (
                case(ranks, value=s.block_id, else_=None)
                if ranks
                else literal(None)
            )
            return (rank.nulls_last(), s.resale_price, s.resale_id)
        if sort == "oldest":
            return (s.registration_month, s.resale_id)
        if sort == "price_high":
            return (s.resale_price.desc(), s.resale_id.desc())
        if sort == "price_low":
            return (s.resale_price, s.resale_id)
        relevance = (
            KeywordSearch.of(filters).relevance()
            if filters.terms and sort is None
            else []
        )
        return (*relevance, s.registration_month.desc(), s.resale_id.desc())

    def search(
        self,
        filters,
        page=1,
        page_size=50,
        block_id=None,
        sort=None,
        ranks=None,
    ):
        """One page of sales; best_match orders by each block's rank."""
        if page < 1 or not 1 <= page_size <= 200:
            raise ValueError("Invalid pagination.")
        base = self.joined(select(sale_details), filters, block_id)
        with self.db.session() as session:
            records = (
                session.execute(
                    base.order_by(*self._order(filters, sort, ranks))
                    .offset((page - 1) * page_size)
                    .limit(page_size)
                )
                .mappings()
                .all()
            )
        return [serialise(dict(r)) for r in records]

    def _scorable(self, statement, filters, minimum_sales, *columns):
        """Group matching sales by mapped block, keeping well-sampled ones."""
        s, c = sale_details.c, BlockCoordinate
        return (
            self.joined(statement, filters)
            .join(c, c.block_id == s.block_id)
            .where(c.status == "matched")
            .group_by(s.block_id, *columns)
            .having(func.count(s.resale_id) >= minimum_sales)
        )

    def scorable_blocks(self, filters, minimum_sales, limit):
        """How many blocks best match would score, counting up to limit + 1."""
        blocks = self._scorable(
            select(sale_details.c.block_id), filters, minimum_sales
        )
        statement = select(func.count()).select_from(
            blocks.limit(limit + 1).subquery()
        )
        with self.db.session() as session:
            return session.scalar(statement)

    def best_match_candidates(self, filters, minimum_sales):
        """Address, location and median measures of each scorable block."""
        s, c = sale_details.c, BlockCoordinate
        columns = (s.blk_no, s.street_name, s.town, c.latitude, c.longitude)
        statement = self._scorable(
            select(
                s.block_id,
                *columns,
                func.count(s.resale_id).label("transactions"),
                func.percentile_cont(0.5)
                .within_group(s.price_per_sqm)
                .label("median_price_per_sqm"),
                func.percentile_cont(0.5)
                .within_group(s.remaining_lease_months)
                .label("median_remaining_lease_months"),
            ),
            filters,
            minimum_sales,
            *columns,
        ).order_by(s.block_id)
        with self.db.session() as session:
            rows = session.execute(statement).mappings()
            return [serialise(dict(row)) for row in rows]

    def block(self, block_id):
        a = block_address.c
        statement = select(a.block_id, a.blk_no, a.street_name, a.town).where(
            a.block_id == block_id
        )
        with self.db.session() as session:
            row = session.execute(statement).mappings().one_or_none()
            return dict(row) if row is not None else None

    def selected(self, identifiers):
        if not identifiers:
            return []
        query = select(sale_details).where(
            sale_details.c.resale_id.in_(identifiers)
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
        c = BlockCoordinate
        if scope == "matching":
            block, sales = sale_details.c, sale_details.c
        elif scope == "all":
            block, sales = block_address.c, sale_details.c
        else:
            raise ValueError("Unknown map scope.")
        columns = (
            block.block_id,
            block.blk_no,
            block.street_name,
            block.town,
            c.status.label("coordinate_status"),
            c.latitude,
            c.longitude,
        )
        statement = select(
            *columns,
            func.count(sales.resale_id).label("transactions_in_scope"),
        )
        if scope == "matching":
            statement = self.joined(statement, filters)
        else:
            # Every block, including blocks without recorded sales.
            statement = statement.select_from(block_address).outerjoin(
                sale_details, sales.block_id == block.block_id
            )
        statement = (
            statement.outerjoin(c, c.block_id == block.block_id)
            .group_by(*columns)
            .order_by(block.block_id)
        )
        with self.db.session() as session:
            return [
                serialise(dict(row))
                for row in session.execute(statement).mappings()
            ]

    def summaries(self, filters, by="month"):
        if by not in {"month", "town"}:
            raise ValueError("Unknown summary grouping.")
        s = sale_details.c
        group = s.registration_month if by == "month" else s.town
        median = func.percentile_cont(0.5).within_group(s.resale_price)
        columns = [
            group.label(by),
            func.count().label("transactions"),
            func.avg(s.resale_price).label("mean_price"),
            median.label("median_price"),
            func.avg(s.price_per_sqm).label("mean_price_per_sqm"),
        ]
        if by == "month":
            # A window function: each month reads the previous listed
            # month's median, so the change is computed in the same query.
            previous = func.lag(median).over(order_by=group)
            columns.append(
                ((median - previous) / previous * 100).label(
                    "median_change_percent"
                )
            )
        statement = (
            self.joined(select(*columns), filters)
            .group_by(group)
            .order_by(group)
        )
        with self.db.session() as session:
            return [
                serialise(dict(r))
                for r in session.execute(statement).mappings()
            ]

    def proximity_insights(self, filters, points, band_limits):
        """Summarise filtered sales by distance from a named place."""
        statement, coverage_statement = self._proximity_statements(
            filters, points, band_limits
        )

        with self.db.session() as session:
            result_rows = [
                serialise(dict(row))
                for row in session.execute(statement).mappings()
            ]
            association = (
                result_rows[0].pop("correlation") if result_rows else None
            )
            for row in result_rows[1:]:
                row.pop("correlation")
            coverage_row = session.execute(coverage_statement).mappings().one()
            coverage = {
                "total": coverage_row["total"],
                "mapped": coverage_row["mapped"],
                "within_radius": sum(
                    row["transactions"] for row in result_rows
                ),
            }
        return {
            "items": result_rows,
            "correlation": (
                float(association) if association is not None else None
            ),
            "coverage": coverage,
        }

    def explain_proximity(self, filters, points, band_limits):
        """Return safe summary values from the PostgreSQL execution plan."""
        statement, _ = self._proximity_statements(filters, points, band_limits)
        compiled = statement.compile(
            dialect=self.db.engine.dialect,
            compile_kwargs={"literal_binds": True},
        )
        with self.db.session() as session:
            plan = (
                session.connection()
                .exec_driver_sql(
                    "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) " + str(compiled)
                )
                .scalar_one()[0]
            )
        scans = []

        def collect(node):
            relation = node.get("Relation Name")
            if "Scan" in node.get("Node Type", "") and relation:
                scans.append(f"{node['Node Type']} on {relation}")
            for child in node.get("Plans", []):
                collect(child)

        collect(plan["Plan"])
        return {
            "planning_ms": float(plan["Planning Time"]),
            "execution_ms": float(plan["Execution Time"]),
            "scans": list(dict.fromkeys(scans)),
        }

    def _proximity_statements(self, filters, points, band_limits):
        if not points or not band_limits:
            raise ValueError("Place points and distance bands are required.")
        if tuple(band_limits) != tuple(sorted(set(band_limits))):
            raise ValueError("Distance bands must be unique and increasing.")

        s = sale_details.c
        distances = block_distances(points)
        distance_metres = func.sqrt(distances.c.distance_sq)
        band = case(
            *(
                (distances.c.distance_sq <= limit**2, index)
                for index, limit in enumerate(band_limits)
            ),
            else_=None,
        ).label("band")
        matching = (
            self.joined(
                select(
                    s.resale_id,
                    s.block_id,
                    s.resale_price,
                    s.price_per_sqm,
                    distance_metres.label("distance_metres"),
                    band,
                ),
                filters,
            )
            .join(distances, distances.c.block_id == s.block_id)
            .where(distances.c.distance_sq <= band_limits[-1] ** 2)
            .cte("matching_insight_sales")
        )
        grouped = (
            select(
                matching.c.band,
                func.count(matching.c.resale_id).label("transactions"),
                func.count(distinct(matching.c.block_id)).label("blocks"),
                func.percentile_cont(0.5)
                .within_group(matching.c.resale_price)
                .label("median_price"),
                func.percentile_cont(0.5)
                .within_group(matching.c.price_per_sqm)
                .label("median_price_per_sqm"),
            )
            .group_by(matching.c.band)
            .cte("distance_groups")
        )
        block_values = (
            select(
                matching.c.block_id,
                func.min(matching.c.distance_metres).label("distance_metres"),
                func.percentile_cont(0.5)
                .within_group(matching.c.price_per_sqm)
                .label("median_price_per_sqm"),
            )
            .group_by(matching.c.block_id)
            .cte("block_price_values")
        )
        correlation = (
            select(
                func.corr(
                    block_values.c.distance_metres,
                    block_values.c.median_price_per_sqm,
                )
            )
            .scalar_subquery()
            .label("correlation")
        )
        statement = select(grouped, correlation).order_by(grouped.c.band)
        coverage_statement = self.joined(
            select(
                func.count().label("total"),
                func.count()
                .filter(BlockCoordinate.status == "matched")
                .label("mapped"),
            ),
            filters,
        ).outerjoin(
            BlockCoordinate,
            BlockCoordinate.block_id == s.block_id,
        )
        return statement, coverage_statement

    def price_distribution(self, filters, bins):
        """Sale counts in equal price bands between the lowest and highest."""
        price = sale_details.c.resale_price
        bounds = self.joined(
            select(func.min(price), func.max(price), func.count()), filters
        )
        with self.db.session() as session:
            low, high, total = session.execute(bounds).one()
            if not total:
                return dict(total=0, bands=[])
            low, high = float(low), float(high)
            width = (high - low) / bins or 1.0
            edges = [low + width * index for index in range(bins + 1)]
            # One scan counts every band; the top band includes the maximum.
            counts = session.execute(
                self.joined(
                    select(
                        *(
                            func.sum(
                                case(
                                    (
                                        and_(
                                            price >= edges[index],
                                            (
                                                price <= high
                                                if index == bins - 1
                                                else price < edges[index + 1]
                                            ),
                                        ),
                                        1,
                                    ),
                                    else_=0,
                                )
                            )
                            for index in range(bins)
                        )
                    ),
                    filters,
                )
            ).one()
        return dict(
            total=total,
            bands=[
                dict(
                    min=edges[index],
                    max=edges[index + 1],
                    count=int(counts[index] or 0),
                )
                for index in range(bins)
            ],
        )

    def dwelling_mix(self, block_id):
        """A block's dwelling units by type and tenure, largest first."""
        stock = DwellingStock
        with self.db.session() as session:
            rows = session.execute(
                select(stock.dwelling_type, stock.tenure, stock.unit_count)
                .where(stock.block_id == block_id, stock.unit_count > 0)
                .order_by(stock.unit_count.desc(), stock.dwelling_type)
            ).mappings()
            return [dict(row) for row in rows]

    def choices(self):
        """Filter values, and the streets in each town for the Street list."""
        s, a = sale_details.c, block_address.c
        with self.db.session() as session:
            streets_by_town: dict[str, list[str]] = {}
            for town, street in session.execute(
                select(a.town, a.street_name)
                .distinct()
                .where(a.town.is_not(None), a.street_name.is_not(None))
                .order_by(a.town, a.street_name)
            ):
                streets_by_town.setdefault(town, []).append(street)
            return {
                "streets_by_town": streets_by_town,
            } | {
                name: list(
                    session.scalars(
                        select(distinct(column))
                        .where(column.is_not(None))
                        .order_by(column)
                    )
                )
                for name, column in {
                    "town": a.town,
                    "flat_type": s.flat_type,
                    "flat_model": s.flat_model,
                    "street_name": a.street_name,
                }.items()
            }


METRES_PER_DEGREE = 111320


def block_distances(points):
    """Small-area squared distances from matched blocks to a place.

    A place can have several points. An MRT station therefore uses its
    nearest recorded exit, consistent with the nearby and search workflows.
    """
    coordinate = aliased(BlockCoordinate)
    point_rows = union_all(
        *(
            select(
                literal(latitude).label("latitude"),
                literal(longitude).label("longitude"),
            )
            for latitude, longitude in points
        )
    ).subquery()
    scale = math.cos(
        math.radians(sum(point[0] for point in points) / len(points))
    )
    north = (coordinate.latitude - point_rows.c.latitude) * METRES_PER_DEGREE
    east = (
        (coordinate.longitude - point_rows.c.longitude)
        * METRES_PER_DEGREE
        * scale
    )
    distance_sq = north * north + east * east
    return (
        select(
            coordinate.block_id,
            func.min(distance_sq).label("distance_sq"),
        )
        .select_from(coordinate)
        .join(point_rows, true())
        .where(coordinate.status == "matched")
        .group_by(coordinate.block_id)
        .subquery()
    )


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
        a, s = block_address.c, sale_details.c
        # An address is built once per block, not once per sale.
        self.address = searchable(
            (a.blk_no, a.street_name, func.coalesce(a.town, ""))
        )
        self.flat = searchable((s.flat_type, s.flat_model))

    @classmethod
    def of(cls, filters):
        return cls(filters.terms, filters.near)

    @staticmethod
    def _in_blocks(condition):
        """Sales in the blocks whose address meets the condition."""
        return sale_details.c.block_id.in_(
            select(block_address.c.block_id).where(condition)
        )

    def _word(self, alternatives, whole=False):
        """The word starts a word of the sale's address or flat."""
        return or_(
            self._in_blocks(word_match(self.address, alternatives, whole)),
            word_match(self.flat, alternatives, whole),
        )

    def _distances(self):
        """Each block's flat-earth squared metres to each place point.

        A station's exits stay separate points, so the smallest value is the
        distance to its nearest recorded exit. The approximation is accurate
        over the few kilometres searched.
        """
        return block_distances(self.near)

    def _nearby_blocks(self):
        distances = self._distances()
        return select(distances.c.block_id).where(
            distances.c.distance_sq <= NEAR_PLACE_METRES**2
        )

    def _block_distance(self):
        distances = self._distances()
        return (
            select(distances.c.distance_sq)
            .where(distances.c.block_id == sale_details.c.block_id)
            .correlate(sale_details)
            .scalar_subquery()
        )

    def _place(self, number):
        """Match a block number, with any letter suffix, or street number."""
        if not number.is_integer():
            return None
        digits = str(int(number))
        block = func.upper(block_address.c.blk_no)
        return self._in_blocks(
            or_(
                self.address.like(f"% {digits} %"),
                and_(
                    func.length(block) == len(digits) + 1,
                    func.substr(block, 1, len(digits)) == digits,
                    func.substr(block, len(digits) + 1, 1).between("A", "Z"),
                ),
            )
        )

    @staticmethod
    def _area_gap(number):
        return func.abs(sale_details.c.floor_area_sqm - number) / max(
            number, 1
        )

    def conditions(self):
        conditions: list[ColumnElement[bool]]
        if self.near:
            # The words named the place, so they no longer match addresses.
            conditions = [sale_details.c.block_id.in_(self._nearby_blocks())]
        else:
            conditions = [self._word(word) for word in self.keywords.words]
        conditions += [
            sale_details.c.flat_type == flat_type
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
