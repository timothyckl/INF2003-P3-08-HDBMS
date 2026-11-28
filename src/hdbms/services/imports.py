"""Validate and prepare source snapshots for import."""

from hdbms.models.records import AMENITIES, FILES
from hdbms.services.source_data import checksum, read_csv, read_json
from hdbms.services.validation import (
    parse_property,
    parse_school,
    parse_transaction,
    required,
    validate_feature,
)


class Importer:
    def __init__(self, repository, directory):
        self.repository = repository
        self.directory = directory

    def relational(self):
        paths = {
            key: self.directory / FILES[key]
            for key in ("properties", "schools", "transactions")
        }
        checksums = {key: checksum(path) for key, path in paths.items()}
        if self.repository.relational_complete(checksums):
            return "Relational import already complete; skipped."
        rows = {key: read_csv(path) for key, path in paths.items()}
        prepared = prepare_relational(rows)
        counts = {key: len(values) for key, values in rows.items()}
        return self.repository.relational(checksums, prepared, counts)

    def amenities(self, name):
        if name not in AMENITIES:
            raise ValueError("Unknown amenity dataset.")
        path = self.directory / FILES[name]
        digest = checksum(path)
        docs = prepare_amenities(path, name)
        return self.repository.amenities(name, digest, docs)


def prepare_relational(rows):
    street_towns, properties, property_blocks = _prepare_properties(
        rows["properties"]
    )
    towns, transactions, transaction_blocks = _prepare_transactions(
        rows["transactions"], street_towns
    )
    locations, school_rows = _prepare_schools(rows["schools"])
    return dict(
        street_towns=street_towns,
        properties=properties,
        block_keys=property_blocks | transaction_blocks,
        towns=towns,
        transactions=transactions,
        locations=locations,
        school_rows=school_rows,
    )


def _prepare_properties(rows):
    street_towns: dict[str, str] = {}
    properties = []
    block_keys = set()
    for index, row in enumerate(rows, 2):
        try:
            street = required(row, "street")
            code = required(row, "bldg_contract_town")
            block = required(row, "blk_no")
            if street_towns.setdefault(street, code) != code:
                raise ValueError("Street maps to conflicting contract towns.")
            if (street, block) in block_keys:
                raise ValueError("Duplicate property block.")
            block_keys.add((street, block))
            properties.append((street, block, *parse_property(row)))
        except ValueError as exc:
            raise ValueError(f"Property row {index}: {exc}") from exc
    return street_towns, properties, block_keys


def _prepare_transactions(rows, street_towns):
    towns: dict[str, str] = {}
    town_codes: dict[str, str] = {}
    transactions: list[tuple] = []
    block_keys = set()
    for index, row in enumerate(rows, 2):
        try:
            street = required(row, "street_name")
            block = required(row, "block")
            town = required(row, "town")
            code = street_towns.get(street)
            if code is None:
                raise ValueError("Street has no known contract town.")
            if towns.setdefault(town, code) != code or (
                town_codes.setdefault(code, town) != town
            ):
                raise ValueError("Town mapping is not one-to-one.")
            block_keys.add((street, block))
            transactions.append((street, block, parse_transaction(row)))
        except ValueError as exc:
            raise ValueError(f"Transaction row {index}: {exc}") from exc
    return towns, transactions, block_keys


def _prepare_schools(rows):
    locations: dict[str, dict] = {}
    school_rows: list[tuple] = []
    for index, row in enumerate(rows, 2):
        try:
            parsed = parse_school(row)
            location = parsed[0]
            postal = location["postal_code"]
            if locations.setdefault(postal, location) != location:
                raise ValueError("Postal code maps to conflicting locations.")
            school_rows.append(parsed)
        except ValueError as exc:
            raise ValueError(f"School row {index}: {exc}") from exc
    return locations, school_rows


def prepare_amenities(path, name):
    raw = read_json(path)
    if not isinstance(raw, dict) or not isinstance(raw.get("features"), list):
        raise ValueError("Expected a GeoJSON FeatureCollection.")
    docs = [validate_feature(feature, name) for feature in raw["features"]]
    if len({document["source_id"] for document in docs}) != len(docs):
        raise ValueError("Duplicate amenity source identifiers.")
    return docs
