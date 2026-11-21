"""Reconcile source snapshots with their normalized database facts."""

import hashlib
import json
from collections import Counter
from decimal import Decimal

from hdbms.models.audit import AuditCheck, AuditReport
from hdbms.models.records import (
    AMENITIES,
    FILES,
    PROPERTY_FLAGS,
    SCHOOL_FLAGS,
    SCHOOL_TEXT,
    STATION_SUMMARY,
)
from hdbms.services.imports import prepare_amenities, prepare_relational
from hdbms.services.source_data import (
    checksum,
    missing_months,
    read_csv,
    read_json,
)


def canonical(value):
    if isinstance(value, Decimal):
        return format(value.normalize(), "f")
    if hasattr(value, "_tuple"):
        return [canonical(item) for item in value._tuple()]
    if isinstance(value, dict):
        return {key: canonical(value[key]) for key in sorted(value)}
    if isinstance(value, (list, tuple)):
        return [canonical(item) for item in value]
    return value


def canonical_text(row):
    return json.dumps(
        canonical(row),
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )


def multiset_digest(rows):
    row_hashes = sorted(
        hashlib.sha256(canonical_text(row).encode()).digest() for row in rows
    )
    digest = hashlib.sha256()
    for row_hash in row_hashes:
        digest.update(row_hash)
    return digest.hexdigest()


def expected_station_summary(exits):
    """Each station's exits and points, rebuilt without MongoDB's $group."""
    stations: dict[str, dict] = {}
    for item in sorted(exits, key=lambda item: item["source_id"]):
        name = item["properties"]["STATION_NA"]
        station = stations.setdefault(
            name,
            dict(
                name=name,
                exits=[],
                geometry=dict(type="MultiPoint", coordinates=[]),
            ),
        )
        station["exits"].append(
            dict(
                source_id=item["source_id"],
                exit_code=item["properties"]["EXIT_CODE"],
            )
        )
        station["geometry"]["coordinates"].append(
            item["geometry"]["coordinates"]
        )
    return list(stations.values())


def _expected_property_relations(prepared):
    property_information: list[tuple] = []
    dwelling_stock: list[tuple] = []
    street_towns = prepared["street_towns"]
    for street, block, info, stock in prepared["properties"]:
        property_information.append(
            (
                street,
                block,
                street_towns[street],
                info["max_floor_lvl"],
                info["year_completed"],
                *(info[name] for name in PROPERTY_FLAGS),
            )
        )
        dwelling_stock.extend(
            (
                street,
                block,
                item["dwelling_type"],
                item["tenure"],
                item["unit_count"],
            )
            for item in stock
        )
    return {
        "property_information": property_information,
        "dwelling_stock": dwelling_stock,
    }


def expected_transactions(prepared):
    fields = (
        "registration_month",
        "flat_type",
        "storey_lower",
        "storey_upper",
        "floor_area_sqm",
        "flat_model",
        "lease_commence_year",
        "remaining_lease_months",
        "resale_price",
    )
    street_towns = prepared["street_towns"]
    town_by_code = {code: town for town, code in prepared["towns"].items()}
    return [
        (
            street,
            block,
            town_by_code[street_towns[street]],
            *(values[name] for name in fields),
        )
        for street, block, values in prepared["transactions"]
    ]


def _expected_school_relations(prepared):
    relations: dict[str, list[tuple]] = {
        "school_location": [
            (
                location["postal_code"],
                location["address"],
                location["dgp_code"],
                location["zone_code"],
            )
            for location in prepared["locations"].values()
        ],
        "school": [],
        "school_contact": [],
        "school_leader": [],
        "school_language": [],
    }
    for location, school, contacts, leaders, languages in prepared[
        "school_rows"
    ]:
        name = school["school_name"]
        relations["school"].append(
            (
                name,
                location["postal_code"],
                *(school[field] for field in SCHOOL_TEXT),
                *(school[field] for field in SCHOOL_FLAGS),
            )
        )
        relations["school_contact"].extend(
            (
                name,
                item["contact_type"],
                item["contact_order"],
                item["contact_value"],
            )
            for item in contacts
        )
        relations["school_leader"].extend(
            (
                name,
                item["leader_role"],
                item["position_number"],
                item["leader_name"],
            )
            for item in leaders
        )
        relations["school_language"].extend(
            (name, item["language_code"]) for item in languages
        )
    relations["language"] = [
        (code,) for code in {row[1] for row in relations["school_language"]}
    ]
    return relations


class DataAuditService:
    def __init__(self, repository, directory):
        self.repository = repository
        self.directory = directory

    def run(self):
        checks: list[AuditCheck] = []
        notes: list[str] = []
        source_rows = {
            name: read_csv(self.directory / FILES[name])
            for name in ("properties", "schools", "transactions")
        }
        coverage = read_json(
            self.directory / "transactions_2022_correction.json"
        )
        checks.append(
            AuditCheck(
                "transactions",
                "complete month coverage",
                [],
                missing_months(
                    source_rows["transactions"],
                    coverage["first_month"],
                    coverage["complete_through"],
                ),
            )
        )
        prepared = prepare_relational(source_rows)
        notes.extend(self._source_notes(prepared))
        expected = self._expected_relations(prepared)
        actual = self.repository.relational_rows()
        for relation in expected:
            self._compare_relation(
                relation, expected[relation], actual[relation], checks, notes
            )

        expected_duplicates = len(expected["transaction"]) - len(
            {canonical_text(row) for row in expected["transaction"]}
        )
        actual_duplicates = len(actual["transaction"]) - len(
            {canonical_text(row) for row in actual["transaction"]}
        )
        checks.append(
            AuditCheck(
                "transactions",
                "duplicate occurrences preserved",
                expected_duplicates,
                actual_duplicates,
            )
        )
        checks.append(
            AuditCheck(
                "properties",
                "blocks without property information",
                len(expected["hdb_block"])
                - len(expected["property_information"]),
                len(actual["hdb_block"]) - len(actual["property_information"]),
            )
        )
        checks.append(
            AuditCheck(
                "schools",
                "schools sharing an existing location",
                len(expected["school"]) - len(expected["school_location"]),
                len(actual["school"]) - len(actual["school_location"]),
            )
        )
        self._check_relational_imports(source_rows, checks)
        self._check_amenities(checks, notes)
        statuses = self.repository.coordinate_statuses()
        for kind, counts in statuses.items():
            summary = ", ".join(
                f"{status}={count}" for status, count in sorted(counts.items())
            )
            notes.append(f"Coordinate status for {kind}: {summary}.")
        return AuditReport(tuple(checks), tuple(notes))

    @staticmethod
    def _source_notes(prepared):
        optional: Counter[str] = Counter()
        for location in prepared["locations"].values():
            for field in ("dgp_code", "zone_code"):
                if location[field] is None:
                    optional[f"school_location.{field}"] += 1
        for _, school, *_ in prepared["school_rows"]:
            for field in SCHOOL_TEXT + SCHOOL_FLAGS:
                if school[field] is None:
                    optional[f"school.{field}"] += 1
        summary = ", ".join(
            f"{field}={count}" for field, count in sorted(optional.items())
        )
        return [
            "All required source values passed shared import validation.",
            "Optional source null counts preserved by content comparison: "
            + (summary or "none")
            + ".",
        ]

    def _check_relational_imports(self, source_rows, checks):
        imports = self.repository.relational_imports()
        for name, rows in source_rows.items():
            stored = imports.get(name, {})
            path = self.directory / FILES[name]
            checks.extend(
                [
                    AuditCheck(
                        name,
                        "import ledger row count",
                        len(rows),
                        stored.get("row_count"),
                    ),
                    AuditCheck(
                        name,
                        "import ledger checksum",
                        checksum(path),
                        stored.get("checksum"),
                    ),
                ]
            )

    def _check_station_summary(self, exits, checks, notes):
        """The stored summary must match the MRT exits stored now."""
        self._compare_relation(
            STATION_SUMMARY,
            expected_station_summary(exits),
            self.repository.amenity_documents(STATION_SUMMARY),
            checks,
            notes,
        )
        geometry = self.repository.amenity_indexes(STATION_SUMMARY).get(
            "geometry_2dsphere", {}
        )
        checks.append(
            AuditCheck(
                STATION_SUMMARY,
                "2dsphere geometry index",
                [("geometry", "2dsphere")],
                geometry.get("key"),
            )
        )

    def _check_amenities(self, checks, notes):
        for name in AMENITIES:
            path = self.directory / FILES[name]
            expected = prepare_amenities(path, name)
            actual = self.repository.amenity_documents(name)
            self._compare_relation(name, expected, actual, checks, notes)
            if name == "mrt_exits":
                self._check_station_summary(actual, checks, notes)
            stored = self.repository.amenity_import(name) or {}
            checks.extend(
                [
                    AuditCheck(
                        name,
                        "import ledger row count",
                        len(expected),
                        stored.get("row_count"),
                    ),
                    AuditCheck(
                        name,
                        "import ledger checksum",
                        checksum(path),
                        stored.get("checksum"),
                    ),
                    AuditCheck(
                        name,
                        "import ledger status",
                        "complete",
                        stored.get("status"),
                    ),
                ]
            )
            indexes = self.repository.amenity_indexes(name)
            geometry = indexes.get("geometry_2dsphere", {})
            source_id = indexes.get("source_id_1", {})
            checks.extend(
                [
                    AuditCheck(
                        name,
                        "2dsphere geometry index",
                        [("geometry", "2dsphere")],
                        geometry.get("key"),
                    ),
                    AuditCheck(
                        name,
                        "unique source identifier index",
                        True,
                        source_id.get("unique", False),
                    ),
                ]
            )

    @staticmethod
    def _compare_relation(name, expected, actual, checks, notes):
        checks.extend(
            [
                AuditCheck(name, "row count", len(expected), len(actual)),
                AuditCheck(
                    name,
                    "content digest",
                    multiset_digest(expected),
                    multiset_digest(actual),
                ),
            ]
        )
        if checks[-1].passed:
            return
        expected_counter = Counter(canonical_text(row) for row in expected)
        actual_counter = Counter(canonical_text(row) for row in actual)
        missing = list((expected_counter - actual_counter).elements())[:3]
        extra = list((actual_counter - expected_counter).elements())[:3]
        if missing:
            notes.append(f"{name} missing sample: {missing}")
        if extra:
            notes.append(f"{name} extra sample: {extra}")

    @staticmethod
    def _expected_relations(prepared):
        street_towns = prepared["street_towns"]
        relations = {
            "contract_town": [(code,) for code in set(street_towns.values())],
            "resale_town": list(prepared["towns"].items()),
            "street": list(street_towns.items()),
            "hdb_block": list(prepared["block_keys"]),
        }
        relations.update(_expected_property_relations(prepared))
        relations["transaction"] = expected_transactions(prepared)
        relations.update(_expected_school_relations(prepared))
        return relations
