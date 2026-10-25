"""Read-only database snapshots for source reconciliation."""

from sqlalchemy import func, select

from hdbms.models.records import PROPERTY_FLAGS, SCHOOL_FLAGS, SCHOOL_TEXT
from hdbms.models.schema import (
    BlockCoordinate,
    ContractTown,
    DwellingStock,
    HdbBlock,
    ImportRun,
    PropertyInformation,
    ResaleTown,
    ResaleTransaction,
    School,
    SchoolContact,
    SchoolCoordinate,
    SchoolLanguage,
    SchoolLeader,
    SchoolLocation,
    Street,
)


class AuditRepository:
    def __init__(self, db):
        self.db = db

    def relational_rows(self):
        p = PropertyInformation
        with self.db.session() as session:
            return {
                "contract_town": session.execute(
                    select(ContractTown.bldg_contract_town)
                ).all(),
                "resale_town": session.execute(
                    select(ResaleTown.town, ResaleTown.bldg_contract_town)
                ).all(),
                "street": session.execute(
                    select(Street.street_name, Street.bldg_contract_town)
                ).all(),
                "hdb_block": session.execute(
                    select(Street.street_name, HdbBlock.blk_no).join(Street)
                ).all(),
                "property_information": session.execute(
                    select(
                        Street.street_name,
                        HdbBlock.blk_no,
                        Street.bldg_contract_town,
                        p.max_floor_lvl,
                        p.year_completed,
                        *(getattr(p, name) for name in PROPERTY_FLAGS),
                    )
                    .select_from(p)
                    .join(HdbBlock)
                    .join(Street)
                ).all(),
                "dwelling_stock": session.execute(
                    select(
                        Street.street_name,
                        HdbBlock.blk_no,
                        DwellingStock.dwelling_type,
                        DwellingStock.tenure,
                        DwellingStock.unit_count,
                    )
                    .select_from(DwellingStock)
                    .join(p)
                    .join(HdbBlock)
                    .join(Street)
                ).all(),
                "transaction": self._transaction_rows(session),
                "school_location": session.execute(
                    select(
                        SchoolLocation.postal_code,
                        SchoolLocation.address,
                        SchoolLocation.dgp_code,
                        SchoolLocation.zone_code,
                    )
                ).all(),
                "school": session.execute(
                    select(
                        School.school_name,
                        SchoolLocation.postal_code,
                        *(getattr(School, name) for name in SCHOOL_TEXT),
                        *(getattr(School, name) for name in SCHOOL_FLAGS),
                    )
                    .select_from(School)
                    .join(SchoolLocation)
                ).all(),
                "school_contact": session.execute(
                    select(
                        School.school_name,
                        SchoolContact.contact_type,
                        SchoolContact.contact_order,
                        SchoolContact.contact_value,
                    )
                    .select_from(SchoolContact)
                    .join(School)
                ).all(),
                "school_leader": session.execute(
                    select(
                        School.school_name,
                        SchoolLeader.leader_role,
                        SchoolLeader.position_number,
                        SchoolLeader.leader_name,
                    )
                    .select_from(SchoolLeader)
                    .join(School)
                ).all(),
                "school_language": session.execute(
                    select(
                        School.school_name,
                        SchoolLanguage.language_code,
                    )
                    .select_from(SchoolLanguage)
                    .join(School)
                ).all(),
            }

    @staticmethod
    def _transaction_rows(session):
        t = ResaleTransaction
        return session.execute(
            select(
                Street.street_name,
                HdbBlock.blk_no,
                ResaleTown.town,
                t.registration_month,
                t.flat_type,
                t.storey_lower,
                t.storey_upper,
                t.floor_area_sqm,
                t.flat_model,
                t.lease_commence_year,
                t.remaining_lease_months,
                t.resale_price,
            )
            .select_from(t)
            .join(HdbBlock)
            .join(Street)
            .join(
                ResaleTown,
                Street.bldg_contract_town == ResaleTown.bldg_contract_town,
            )
        ).all()

    def transaction_rows(self):
        with self.db.session() as session:
            return self._transaction_rows(session)

    def relational_imports(self):
        with self.db.session() as session:
            return {
                row.dataset: {
                    "checksum": row.checksum,
                    "row_count": row.row_count,
                }
                for row in session.scalars(select(ImportRun))
            }

    def amenity_documents(self, name):
        return list(self.db.mongo[name].find({}, {"_id": 0}))

    def amenity_import(self, name):
        row = self.db.mongo["import_runs"].find_one({"_id": name})
        if row is None:
            return None
        return {
            "checksum": row.get("checksum"),
            "row_count": row.get("row_count"),
            "status": row.get("status"),
        }

    def amenity_indexes(self, name):
        return self.db.mongo[name].index_information()

    def coordinate_statuses(self):
        with self.db.session() as session:
            return {
                "blocks": {
                    status: count
                    for status, count in session.execute(
                        select(BlockCoordinate.status, func.count()).group_by(
                            BlockCoordinate.status
                        )
                    )
                },
                "schools": {
                    status: count
                    for status, count in session.execute(
                        select(SchoolCoordinate.status, func.count()).group_by(
                            SchoolCoordinate.status
                        )
                    )
                },
            }
