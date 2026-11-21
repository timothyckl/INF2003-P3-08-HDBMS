"""Authorise and validate administrator operations."""

from hdbms.models.records import (
    FILES,
    SALE_SORTS,
    SORT_ORDERS,
    SearchFilters,
)
from hdbms.services.keywords import parse_record_search
from hdbms.services.source_data import example_record
from hdbms.services.validation import (
    parse_property,
    parse_school,
    parse_transaction,
    required,
    validate_feature,
    validate_filters,
)


class AdministrationService:
    kinds = tuple(FILES)

    def __init__(self, repository, auth):
        self.repository = repository
        self.auth = auth

    def _check(self, kind):
        self.auth.require()
        if kind not in self.kinds:
            raise ValueError("Unknown record type.")

    def read(self, kind, identifier):
        self._check(kind)
        return self.repository.read(kind, identifier)

    def browse(
        self,
        kind,
        text="",
        page=1,
        page_size=50,
        filters=None,
        sort="id",
        order="asc",
    ):
        self._check(kind)
        if page < 1 or not 1 <= page_size <= 200:
            raise ValueError("Invalid pagination.")
        if sort not in SALE_SORTS or order not in SORT_ORDERS:
            raise ValueError("Unknown sort order.")
        sales = kind == "transactions"
        reordered = (sort, order) != ("id", "asc")
        if not sales and (filters is not None or reordered):
            raise ValueError("Only resale transactions have filters or sorts.")
        if filters is not None:
            validate_filters(filters)
        search = parse_record_search(text, sales)
        return self.repository.browse(
            kind,
            search,
            page,
            page_size,
            filters or SearchFilters(),
            sort,
            order,
        )

    def counts(self):
        self.auth.require()
        return self.repository.counts()

    def template(self, kind):
        self._check(kind)
        return example_record(kind)

    def save(self, kind, payload, identifier=None):
        self._check(kind)
        if not isinstance(payload, dict):
            raise ValueError("The source record must be a JSON object.")
        payload = dict(payload)
        if kind in {"transactions", "properties"}:
            keys = (
                ("street", "blk_no", "bldg_contract_town")
                if kind == "properties"
                else ("street_name", "block", "town")
            )
            for key in keys:
                payload[key] = required(payload, key)
        parsers = {
            "transactions": parse_transaction,
            "properties": parse_property,
            "schools": parse_school,
        }
        parsed = (
            parsers[kind](payload)
            if kind in parsers
            else validate_feature(payload, kind)
        )
        return self.repository.save(kind, payload, parsed, identifier)

    def remove(self, kind, identifier, confirmed=False):
        self._check(kind)
        if not confirmed:
            raise ValueError("Confirm deletion before removing a record.")
        return self.repository.remove(kind, identifier)
