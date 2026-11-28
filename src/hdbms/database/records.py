"""Source-record persistence with atomic relational changes."""

from typing import Any

from pymongo.errors import PyMongoError
from sqlalchemy import delete, func, select

from hdbms.database.connections import translate_errors
from hdbms.database.locations import (
    LocationRepository,
    refresh_station_summary,
)
from hdbms.database.queries import Queries, searchable, word_match
from hdbms.errors import StaleSummary
from hdbms.models.keywords import RecordSearch
from hdbms.models.schema import (
    ContractTown,
    DwellingStock,
    HdbBlock,
    Language,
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
    block_address,
    sale_details,
    school_profile,
)
from hdbms.models.records import (
    AMENITIES,
    PROPERTY_FLAGS,
    SCHOOL_FLAGS,
    SCHOOL_TEXT,
    STOCK_COLUMNS,
    SearchFilters,
)


RELATIONAL: dict[str, Any] = {
    "transactions": ResaleTransaction,
    "properties": PropertyInformation,
    "schools": School,
}
_sale = sale_details.c
SALE_COLUMNS = {
    "id": _sale.resale_id,
    "month": _sale.registration_month,
    "price": _sale.resale_price,
}


def sale_order(sort, order):
    """Sort columns for resale transactions; ties go by record number."""
    columns = [SALE_COLUMNS[sort]]
    if sort != "id":
        columns.append(_sale.resale_id)
    return tuple(
        column.desc() if order == "desc" else column for column in columns
    )


def fields(record, names):
    return {name: getattr(record, name) for name in names}


@translate_errors
class RecordRepository:
    def __init__(self, db):
        self.db = db

    def read(self, kind, identifier):
        if kind in AMENITIES:
            record = self.db.mongo[kind].find_one({"source_id": identifier})
            if not record:
                raise ValueError("Record not found.")
            return {
                key: record[key] for key in ("type", "geometry", "properties")
            }
        if kind not in RELATIONAL:
            raise ValueError("Unknown record type.")
        with self.db.session() as session:
            obj = session.get(RELATIONAL[kind], identifier)
            if obj is None:
                raise ValueError("Record not found.")
            if kind == "schools":
                return self._school_source(session, obj.school_id)
            address = session.execute(
                select(block_address).where(
                    block_address.c.block_id == obj.block_id
                )
            ).one()
            if kind == "properties":
                row = fields(
                    obj, PROPERTY_FLAGS + ("max_floor_lvl", "year_completed")
                )
                row.update(
                    blk_no=address.blk_no,
                    street=address.street_name,
                    bldg_contract_town=address.bldg_contract_town,
                )
                row.update({key: 0 for key in STOCK_COLUMNS})
                for item in session.scalars(
                    select(DwellingStock).where(
                        DwellingStock.block_id == identifier
                    )
                ):
                    row[f"{item.dwelling_type}_{item.tenure}"] = (
                        item.unit_count
                    )
                row["total_dwelling_units"] = sum(
                    row[key] for key in STOCK_COLUMNS
                )
                return row
            years, months = divmod(obj.remaining_lease_months, 12)
            return dict(
                month=obj.registration_month,
                town=address.town,
                flat_type=obj.flat_type,
                block=address.blk_no,
                street_name=address.street_name,
                storey_range=f"{obj.storey_lower:02} TO {obj.storey_upper:02}",
                floor_area_sqm=str(obj.floor_area_sqm),
                flat_model=obj.flat_model,
                lease_commence_date=obj.lease_commence_year,
                remaining_lease=f"{years} years {months:02} months",
                resale_price=str(obj.resale_price),
            )

    @staticmethod
    def _school_source(session, school_id):
        profile = session.execute(
            select(school_profile).where(
                school_profile.c.school_id == school_id
            )
        ).one()
        row = fields(
            profile,
            ("school_name",)
            + SCHOOL_TEXT
            + SCHOOL_FLAGS
            + ("postal_code", "address", "dgp_code", "zone_code"),
        )
        for contact in session.scalars(
            select(SchoolContact).where(SchoolContact.school_id == school_id)
        ):
            prefix = {
                "telephone": "telephone_no",
                "fax": "fax_no",
                "email": "email_address",
            }[contact.contact_type]
            key = prefix if contact.contact_order == 1 else f"{prefix}_2"
            row[key] = contact.contact_value
        words = ("first", "second", "third", "fourth", "fifth", "sixth")
        for leader in session.scalars(
            select(SchoolLeader).where(SchoolLeader.school_id == school_id)
        ):
            key = (
                "principal_name"
                if leader.leader_role == "principal"
                else (f"{words[leader.position_number - 1]}_vp_name")
            )
            row[key] = leader.leader_name
        for order, language in enumerate(
            session.scalars(
                select(SchoolLanguage.language_code)
                .where(SchoolLanguage.school_id == school_id)
                .order_by(SchoolLanguage.language_code)
            ),
            1,
        ):
            row[f"mothertongue{order}_code"] = language
        return row

    def save(self, kind, payload, parsed, identifier=None):
        if kind in AMENITIES:
            return self._save_amenity(kind, parsed, identifier)
        if kind not in RELATIONAL:
            raise ValueError("Unknown record type.")
        with self.db.session.begin() as session:
            obj = (
                session.get(RELATIONAL[kind], identifier)
                if identifier
                else None
            )
            if identifier and obj is None:
                raise ValueError("Record not found.")
            if kind == "schools":
                return self._save_school(session, parsed, obj)
            if kind == "properties":
                return self._save_property(session, payload, parsed, obj)
            return self._save_transaction(session, payload, parsed, obj)

    def _save_property(self, session, payload, parsed, property_record):
        info, stock = parsed
        block = self._block(session, payload, property_row=True)
        if property_record and property_record.block_id != block.block_id:
            raise ValueError(
                "An existing property cannot change block identity."
            )
        if property_record is None:
            if session.get(PropertyInformation, block.block_id):
                raise ValueError(
                    "Property information already exists for this block."
                )
            property_record = PropertyInformation(block_id=block.block_id)
            session.add(property_record)
        for key, value in info.items():
            setattr(property_record, key, value)
        session.flush()
        session.execute(
            delete(DwellingStock).where(
                DwellingStock.block_id == block.block_id
            )
        )
        session.add_all(
            [DwellingStock(block_id=block.block_id, **item) for item in stock]
        )
        return block.block_id

    def _save_transaction(self, session, payload, values, transaction):
        block = self._block(session, payload)
        if transaction is None:
            transaction = ResaleTransaction()
            session.add(transaction)
        for key, value in dict(block_id=block.block_id, **values).items():
            setattr(transaction, key, value)
        session.flush()
        return transaction.resale_id

    @staticmethod
    def _block(session, row, property_row=False):
        name = row["street" if property_row else "street_name"]
        number = row["blk_no" if property_row else "block"]
        street = session.scalar(
            select(Street).where(Street.street_name == name)
        )
        if property_row:
            code = row["bldg_contract_town"]
            if not session.get(ContractTown, code):
                session.add(ContractTown(bldg_contract_town=code))
                session.flush()
            if street is None:
                street = Street(street_name=name, bldg_contract_town=code)
                session.add(street)
                session.flush()
            elif street.bldg_contract_town != code:
                raise ValueError(
                    "The street already belongs to another contract town."
                )
        else:
            if street is None:
                raise ValueError("Transactions must reference a known street.")
            town = row["town"]
            mapped = session.scalar(
                select(ResaleTown).where(
                    ResaleTown.bldg_contract_town == street.bldg_contract_town
                )
            )
            if mapped is None:
                session.add(
                    ResaleTown(
                        town=town, bldg_contract_town=street.bldg_contract_town
                    )
                )
                session.flush()
            elif mapped.town != town:
                raise ValueError(
                    "The supplied town does not match the street."
                )
        block = session.scalar(
            select(HdbBlock).where(
                HdbBlock.street_id == street.street_id,
                HdbBlock.blk_no == number,
            )
        )
        if block is None:
            block = HdbBlock(street_id=street.street_id, blk_no=number)
            session.add(block)
            session.flush()
        return block

    @staticmethod
    def _save_school(session, parsed, school):
        loc, values, contacts, leaders, languages = parsed
        location = RecordRepository._school_location(session, loc, school)
        if school is None:
            school = School()
            session.add(school)
        for key, value in dict(
            location_id=location.location_id, **values
        ).items():
            setattr(school, key, value)
        for item in languages:
            if session.get(Language, item["language_code"]) is None:
                session.add(Language(**item))
        session.flush()
        RecordRepository._replace_school_children(
            session,
            school.school_id,
            (
                (SchoolContact, contacts),
                (SchoolLeader, leaders),
                (SchoolLanguage, languages),
            ),
        )
        return school.school_id

    @staticmethod
    def _school_location(session, values, school):
        location = session.scalar(
            select(SchoolLocation).where(
                SchoolLocation.postal_code == values["postal_code"]
            )
        )
        if location is None and school is not None:
            current = session.get(SchoolLocation, school.location_id)
            if current.address == values["address"]:
                location = current
        if location is None:
            location = SchoolLocation(**values)
            session.add(location)
            session.flush()
        elif any(
            getattr(location, key) != value for key, value in values.items()
        ):
            other_schools = (
                select(func.count())
                .select_from(School)
                .where(School.location_id == location.location_id)
            )
            if school:
                other_schools = other_schools.where(
                    School.school_id != school.school_id
                )
            if session.scalar(other_schools):
                raise ValueError(
                    "Shared school-location facts cannot be changed "
                    "through one school."
                )
            for key, value in values.items():
                setattr(location, key, value)
            coordinate = session.get(SchoolCoordinate, location.location_id)
            if coordinate:
                coordinate.status = "pending"
                coordinate.latitude = coordinate.longitude = None
        return location

    @staticmethod
    def _replace_school_children(session, school_id, child_groups):
        for model, children in child_groups:
            session.execute(delete(model).where(model.school_id == school_id))
            session.add_all(
                [model(school_id=school_id, **child) for child in children]
            )

    def _save_amenity(self, kind, document, identifier):
        collection = self.db.mongo[kind]
        if identifier is None:
            collection.insert_one(document)
        else:
            if document["source_id"] != identifier:
                raise ValueError(
                    "Source identifiers cannot change during an edit."
                )
            if not collection.replace_one(
                {"source_id": identifier}, document
            ).matched_count:
                raise ValueError("Record not found.")
        self._refresh_summary(kind, document["source_id"])
        return document["source_id"]

    def _refresh_summary(self, kind, identifier):
        """Rebuild the station summary after an exit change is saved.

        The change itself stands, so a failed rebuild is reported apart from
        it: the administrator learns the save worked and how to repair it.
        """
        if kind != "mrt_exits":
            return
        try:
            refresh_station_summary(self.db.mongo)
        except PyMongoError as exc:
            raise StaleSummary(identifier) from exc

    def remove(self, kind, identifier):
        if kind in AMENITIES:
            if (
                not self.db.mongo[kind]
                .delete_one({"source_id": identifier})
                .deleted_count
            ):
                raise ValueError("Record not found.")
            self._refresh_summary(kind, identifier)
            return
        if kind not in RELATIONAL:
            raise ValueError("Unknown record type.")
        with self.db.session.begin() as session:
            obj = session.get(RELATIONAL[kind], identifier)
            if obj is None:
                raise ValueError("Record not found.")
            session.delete(obj)

    @staticmethod
    def _listing(kind, search, filters, sort, order):
        """The browse query for a relational dataset and its order."""
        if kind == "schools":
            name = searchable((School.school_name,))
            schools = select(
                School.school_id.label("id"), School.school_name.label("name")
            ).where(*(word_match(name, words) for words in search.words))
            return schools, (School.school_id,)
        if kind == "properties":
            a, key = block_address.c, PropertyInformation.block_id
            address = searchable((a.blk_no, a.street_name))
            blocks = (
                select(key.label("id"), a.blk_no, a.street_name)
                .select_from(PropertyInformation)
                .join(block_address, a.block_id == key)
                .where(*(word_match(address, words) for words in search.words))
            )
            return blocks, (key,)
        s = sale_details.c
        address = searchable((s.blk_no, s.street_name))
        sales = Queries.joined(
            select(
                s.resale_id.label("id"),
                s.blk_no,
                s.street_name,
                s.registration_month,
                s.resale_price,
            ),
            filters,
        ).where(
            *(word_match(address, words) for words in search.words),
            *(s.resale_price == price for price in search.prices),
            *(s.registration_month == month for month in search.months),
            *(s.resale_id == sale_id for sale_id in search.sale_ids),
        )
        return sales, sale_order(sort, order)

    def counts(self):
        """Record counts per dataset; None for a collection that is down."""
        with self.db.session() as session:
            result: dict[str, int | None] = {
                kind: session.scalar(select(func.count()).select_from(model))
                for kind, model in RELATIONAL.items()
            }
        for kind in AMENITIES:
            try:
                result[kind] = self.db.mongo[kind].count_documents({})
            except PyMongoError:
                result[kind] = None
        return result

    def browse(
        self,
        kind,
        search=RecordSearch(),
        page=1,
        page_size=50,
        filters=SearchFilters(),
        sort="id",
        order="asc",
    ):
        db = self.db
        if kind in RELATIONAL:
            query, columns = self._listing(kind, search, filters, sort, order)
            with db.session() as session:
                rows = [
                    dict(r)
                    for r in session.execute(
                        query.order_by(*columns)
                        .offset((page - 1) * page_size)
                        .limit(page_size + 1)
                    ).mappings()
                ]
        else:
            name = "NAME" if kind == "hawker_centres" else "STATION_NA"
            predicate = (
                LocationRepository.name_filter(
                    f"properties.{name}", search.words
                )
                if search.words
                else {}
            )
            rows = [
                dict(id=doc["source_id"], name=doc["properties"][name])
                for doc in db.mongo[kind]
                .find(predicate)
                .sort("source_id", 1)
                .skip((page - 1) * page_size)
                .limit(page_size + 1)
            ]
        return rows[:page_size], len(rows) > page_size
