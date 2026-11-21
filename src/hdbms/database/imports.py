"""Snapshot imports preserving duplicate transactions and safe reruns."""

from datetime import datetime, timezone

from pymongo import UpdateOne
from sqlalchemy import func, insert, select

from hdbms.database.locations import refresh_station_summary
from hdbms.models.schema import (
    ContractTown,
    DwellingStock,
    HdbBlock,
    ImportRun,
    Language,
    PropertyInformation,
    ResaleTown,
    ResaleTransaction,
    School,
    SchoolContact,
    SchoolLanguage,
    SchoolLeader,
    SchoolLocation,
    Street,
    block_address,
)

# Each block's identifier with the street and block number it is imported by.
BLOCK_KEYS = (
    block_address.c.block_id,
    block_address.c.street_name,
    block_address.c.blk_no,
)


def bulk(session, model, rows):
    for start in range(0, len(rows), 2000):
        session.execute(insert(model), rows[start : start + 2000])


def identified(session, model, rows, id_column, key_column):
    results = session.execute(
        insert(model).returning(id_column, key_column), rows
    )
    return {key: identifier for identifier, key in results}


class ImportRepository:
    def __init__(self, db):
        self.db = db

    @staticmethod
    def _relational_complete(session, checksums):
        previous = {r.dataset: r for r in session.scalars(select(ImportRun))}
        if previous:
            if all(
                key in previous and previous[key].checksum == value
                for key, value in checksums.items()
            ):
                return True
            raise ValueError(
                "A different or partial relational snapshot exists. "
                "Automatic replacement is disabled."
            )
        if session.scalar(select(Street.street_id).limit(1)) is not None:
            raise ValueError("Import requires an empty relational database.")
        return False

    def relational_complete(self, checksums):
        with self.db.session() as session:
            return self._relational_complete(session, checksums)

    def relational(self, checksums, prepared, counts):
        with self.db.session.begin() as session:
            if self._relational_complete(session, checksums):
                return "Relational import already complete; skipped."
            self._load_relational(session, **prepared)
            for key, digest in checksums.items():
                session.add(
                    ImportRun(
                        dataset=key,
                        checksum=digest,
                        row_count=counts[key],
                    )
                )
        return "Relational import complete."

    def transaction_import(self):
        with self.db.session() as session:
            row = session.get(ImportRun, "transactions")
            return None if row is None else (row.checksum, row.row_count)

    def append_transactions(
        self, old_checksum, old_count, new_checksum, new_count, rows
    ):
        """Append verified source occurrences in one database transaction."""
        with self.db.session.begin() as session:
            ledger = session.scalar(
                select(ImportRun)
                .where(ImportRun.dataset == "transactions")
                .with_for_update()
            )
            if ledger is None:
                raise ValueError("Transaction import ledger is missing.")
            if (ledger.checksum, ledger.row_count) == (
                new_checksum,
                new_count,
            ):
                return "Transaction backfill already complete; skipped."
            if (ledger.checksum, ledger.row_count) != (
                old_checksum,
                old_count,
            ):
                raise ValueError(
                    "Transaction snapshot differs from the baseline."
                )
            count = session.scalar(
                select(func.count()).select_from(ResaleTransaction)
            )
            if count != old_count or new_count != old_count + len(rows):
                raise ValueError(
                    "Transaction count differs from the baseline."
                )
            blocks = {
                (street, block): identifier
                for identifier, street, block in session.execute(
                    select(*BLOCK_KEYS)
                )
            }
            missing = {(street, block) for street, block, _ in rows} - set(
                blocks
            )
            if missing:
                raise ValueError("Backfill contains an unknown HDB block.")
            bulk(
                session,
                ResaleTransaction,
                [
                    dict(block_id=blocks[street, block], **values)
                    for street, block, values in rows
                ],
            )
            ledger.checksum = new_checksum
            ledger.row_count = new_count
            ledger.completed_at = datetime.now(timezone.utc)
        return f"Appended {len(rows)} historical transactions."

    @staticmethod
    def _load_relational(
        session,
        street_towns,
        properties,
        block_keys,
        towns,
        transactions,
        locations,
        school_rows,
    ):
        bulk(
            session,
            ContractTown,
            [
                {"bldg_contract_town": code}
                for code in sorted(set(street_towns.values()))
            ],
        )
        bulk(
            session,
            ResaleTown,
            [
                {"town": town, "bldg_contract_town": code}
                for town, code in towns.items()
            ],
        )
        streets = identified(
            session,
            Street,
            [
                {"street_name": name, "bldg_contract_town": code}
                for name, code in street_towns.items()
            ],
            Street.street_id,
            Street.street_name,
        )
        bulk(
            session,
            HdbBlock,
            [
                {"street_id": streets[street], "blk_no": block}
                for street, block in sorted(block_keys)
            ],
        )
        blocks = {
            (street, block): identifier
            for identifier, street, block in session.execute(
                select(*BLOCK_KEYS)
            )
        }
        info_rows: list[dict] = []
        stock_rows: list[dict] = []
        for street, block, info, stock in properties:
            identifier = blocks[street, block]
            info_rows.append(dict(block_id=identifier, **info))
            stock_rows.extend(dict(block_id=identifier, **s) for s in stock)
        bulk(session, PropertyInformation, info_rows)
        bulk(session, DwellingStock, stock_rows)
        bulk(
            session,
            ResaleTransaction,
            [
                dict(block_id=blocks[street, block], **transaction)
                for street, block, transaction in transactions
            ],
        )
        location_ids = identified(
            session,
            SchoolLocation,
            list(locations.values()),
            SchoolLocation.location_id,
            SchoolLocation.postal_code,
        )
        school_ids = identified(
            session,
            School,
            [
                dict(location_id=location_ids[loc["postal_code"]], **school)
                for loc, school, *_ in school_rows
            ],
            School.school_id,
            School.school_name,
        )
        bulk(
            session,
            Language,
            [
                dict(language_code=code)
                for code in sorted(
                    {
                        item["language_code"]
                        for *_, languages in school_rows
                        for item in languages
                    }
                )
            ],
        )
        for model, position in (
            (SchoolContact, 2),
            (SchoolLeader, 3),
            (SchoolLanguage, 4),
        ):
            bulk(
                session,
                model,
                [
                    dict(
                        school_id=school_ids[parts[1]["school_name"]], **child
                    )
                    for parts in school_rows
                    for child in parts[position]
                ],
            )

    def amenities(self, name, digest, docs):
        ledger = self.db.mongo["import_runs"]
        prior = ledger.find_one({"_id": name})
        if prior:
            if prior["checksum"] != digest:
                raise ValueError(
                    "Automatic amenity snapshot replacement disabled."
                )
            if prior["status"] == "complete":
                return f"{name}: already complete; skipped."
        if not prior and self.db.mongo[name].estimated_document_count():
            raise ValueError("Initial import requires an empty collection.")
        ledger.update_one(
            {"_id": name},
            {
                "$set": {
                    "checksum": digest,
                    "status": "running",
                    "row_count": len(docs),
                }
            },
            upsert=True,
        )
        if docs:
            self.db.mongo[name].bulk_write(
                [
                    UpdateOne(
                        {"source_id": doc["source_id"]},
                        {"$setOnInsert": doc},
                        upsert=True,
                    )
                    for doc in docs
                ],
                ordered=True,
            )
        if name == "mrt_exits":
            # Before "complete", so a failed rebuild is retried on rerun.
            refresh_station_summary(self.db.mongo)
        ledger.update_one(
            {"_id": name},
            {
                "$set": {
                    "status": "complete",
                    "completed_at": datetime.now(timezone.utc),
                }
            },
        )
        return f"{name}: imported {len(docs)} records."
