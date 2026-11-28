"""The agreed BCNF relations, operational metadata, and read-only views."""

from datetime import datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    Numeric,
    String,
    Table,
    UniqueConstraint,
    event,
    func,
    select,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


ID = BigInteger().with_variant(Integer, "sqlite")


class SchoolLocation(Base):
    __tablename__ = "school_location"
    location_id: Mapped[int] = mapped_column(ID, primary_key=True)
    postal_code: Mapped[str] = mapped_column(String(6), unique=True)
    address: Mapped[str] = mapped_column(String, unique=True)
    dgp_code: Mapped[Optional[str]]
    zone_code: Mapped[Optional[str]]
    __table_args__ = (
        CheckConstraint(
            "postal_code ~ '^[0-9]{6}$'", name="valid_postal"
        ).ddl_if(dialect="postgresql"),
    )


class School(Base):
    __tablename__ = "school"
    school_id: Mapped[int] = mapped_column(ID, primary_key=True)
    school_name: Mapped[str] = mapped_column(String, unique=True)
    location_id: Mapped[int] = mapped_column(
        ForeignKey("school_location.location_id"), index=True
    )
    url_address: Mapped[Optional[str]]
    mrt_desc: Mapped[Optional[str]]
    bus_desc: Mapped[Optional[str]]
    type_code: Mapped[Optional[str]]
    nature_code: Mapped[Optional[str]]
    session_code: Mapped[Optional[str]]
    mainlevel_code: Mapped[Optional[str]]
    sap_ind: Mapped[Optional[bool]]
    autonomous_ind: Mapped[Optional[bool]]
    gifted_ind: Mapped[Optional[bool]]
    ip_ind: Mapped[Optional[bool]]


class SchoolContact(Base):
    __tablename__ = "school_contact"
    school_id: Mapped[int] = mapped_column(
        ForeignKey("school.school_id", ondelete="CASCADE"), primary_key=True
    )
    contact_type: Mapped[str] = mapped_column(String, primary_key=True)
    contact_order: Mapped[int] = mapped_column(primary_key=True)
    contact_value: Mapped[str]
    __table_args__ = (
        CheckConstraint("contact_order > 0"),
        CheckConstraint("contact_type IN ('telephone', 'fax', 'email')"),
    )


class SchoolLeader(Base):
    __tablename__ = "school_leader"
    school_id: Mapped[int] = mapped_column(
        ForeignKey("school.school_id", ondelete="CASCADE"), primary_key=True
    )
    leader_role: Mapped[str] = mapped_column(String, primary_key=True)
    position_number: Mapped[int] = mapped_column(primary_key=True)
    leader_name: Mapped[str]
    __table_args__ = (
        CheckConstraint("position_number > 0"),
        CheckConstraint("leader_role IN ('principal', 'vice_principal')"),
    )


# Named so setup can tell whether a database made before the lookup existed
# already has it.
LANGUAGE_LINK = "school_language_language_code_fkey"


class Language(Base):
    __tablename__ = "language"
    language_code: Mapped[str] = mapped_column(String, primary_key=True)


class SchoolLanguage(Base):
    """Junction of the many-to-many between schools and languages."""

    __tablename__ = "school_language"
    school_id: Mapped[int] = mapped_column(
        ForeignKey("school.school_id", ondelete="CASCADE"), primary_key=True
    )
    language_code: Mapped[str] = mapped_column(
        ForeignKey("language.language_code", name=LANGUAGE_LINK),
        primary_key=True,
    )


class ContractTown(Base):
    __tablename__ = "contract_town"
    bldg_contract_town: Mapped[str] = mapped_column(String, primary_key=True)


class ResaleTown(Base):
    __tablename__ = "resale_town"
    town: Mapped[str] = mapped_column(String, primary_key=True)
    bldg_contract_town: Mapped[str] = mapped_column(
        ForeignKey("contract_town.bldg_contract_town"), unique=True
    )


class Street(Base):
    __tablename__ = "street"
    street_id: Mapped[int] = mapped_column(ID, primary_key=True)
    street_name: Mapped[str] = mapped_column(String, unique=True)
    bldg_contract_town: Mapped[str] = mapped_column(
        ForeignKey("contract_town.bldg_contract_town"), index=True
    )


class HdbBlock(Base):
    __tablename__ = "hdb_block"
    block_id: Mapped[int] = mapped_column(ID, primary_key=True)
    street_id: Mapped[int] = mapped_column(ForeignKey("street.street_id"))
    blk_no: Mapped[str]
    __table_args__ = (UniqueConstraint("street_id", "blk_no"),)


class PropertyInformation(Base):
    __tablename__ = "hdb_property_information"
    block_id: Mapped[int] = mapped_column(
        ForeignKey("hdb_block.block_id"), primary_key=True
    )
    max_floor_lvl: Mapped[int]
    year_completed: Mapped[int]
    residential: Mapped[bool] = mapped_column(Boolean)
    commercial: Mapped[bool]
    market_hawker: Mapped[bool]
    miscellaneous: Mapped[bool]
    multistorey_carpark: Mapped[bool]
    precinct_pavilion: Mapped[bool]
    __table_args__ = (
        CheckConstraint("max_floor_lvl >= 0"),
        CheckConstraint("year_completed BETWEEN 1800 AND 2200"),
    )


class DwellingStock(Base):
    __tablename__ = "property_dwelling_stock"
    block_id: Mapped[int] = mapped_column(
        ForeignKey("hdb_property_information.block_id", ondelete="CASCADE"),
        primary_key=True,
    )
    dwelling_type: Mapped[str] = mapped_column(String, primary_key=True)
    tenure: Mapped[str] = mapped_column(String, primary_key=True)
    unit_count: Mapped[int]
    __table_args__ = (
        CheckConstraint("unit_count >= 0"),
        CheckConstraint("tenure IN ('sold', 'rental')"),
    )


class ResaleTransaction(Base):
    __tablename__ = "resale_transaction"
    resale_id: Mapped[int] = mapped_column(ID, primary_key=True)
    block_id: Mapped[int] = mapped_column(
        ForeignKey("hdb_block.block_id"), index=True
    )
    registration_month: Mapped[str] = mapped_column(String(7), index=True)
    flat_type: Mapped[str]
    storey_lower: Mapped[int]
    storey_upper: Mapped[int]
    floor_area_sqm: Mapped[Decimal] = mapped_column(Numeric(10, 2), index=True)
    flat_model: Mapped[str]
    lease_commence_year: Mapped[int]
    remaining_lease_months: Mapped[int]
    resale_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), index=True)
    __table_args__ = (
        CheckConstraint(
            "registration_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'",
            name="valid_month",
        ).ddl_if(dialect="postgresql"),
        CheckConstraint("resale_price > 0"),
        CheckConstraint("floor_area_sqm > 0"),
        CheckConstraint("storey_lower >= 0 AND storey_upper >= storey_lower"),
        CheckConstraint("remaining_lease_months >= 0"),
        CheckConstraint("lease_commence_year BETWEEN 1800 AND 2200"),
        Index("ix_resale_type_price", "flat_type", "resale_price"),
    )


class ImportRun(Base):
    __tablename__ = "import_run"
    dataset: Mapped[str] = mapped_column(String, primary_key=True)
    checksum: Mapped[str]
    row_count: Mapped[int]
    completed_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now
    )


class CoordinateFields:
    latitude: Mapped[Optional[Decimal]] = mapped_column(Numeric(11, 8))
    longitude: Mapped[Optional[Decimal]] = mapped_column(Numeric(12, 8))
    source: Mapped[str] = mapped_column(default="OneMap")
    lookup_address: Mapped[str]
    status: Mapped[str]
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.now, onupdate=datetime.now
    )


def coordinate_checks():
    return (
        CheckConstraint("latitude BETWEEN -90 AND 90"),
        CheckConstraint("longitude BETWEEN -180 AND 180"),
        CheckConstraint(
            "status IN ('matched', 'missing', 'ambiguous', "
            "'failed', 'pending')"
        ),
        CheckConstraint(
            "(status = 'matched' AND latitude IS NOT NULL "
            "AND longitude IS NOT NULL) OR (status <> 'matched' "
            "AND latitude IS NULL AND longitude IS NULL)"
        ),
    )


class BlockCoordinate(CoordinateFields, Base):
    __tablename__ = "block_coordinate"
    block_id: Mapped[int] = mapped_column(
        ForeignKey("hdb_block.block_id", ondelete="CASCADE"), primary_key=True
    )
    __table_args__ = coordinate_checks()


class SchoolCoordinate(CoordinateFields, Base):
    __tablename__ = "school_coordinate"
    location_id: Mapped[int] = mapped_column(
        ForeignKey("school_location.location_id", ondelete="CASCADE"),
        primary_key=True,
    )
    __table_args__ = coordinate_checks()


# Views are saved joins over the relations above. They store no data, so the
# BCNF design is unchanged. They live in their own metadata so create_all does
# not make them tables, and they are created after the tables they read.
VIEWS = MetaData()


def view(name, query):
    """A read-only table that queries can read like any other."""
    table = Table(
        name,
        VIEWS,
        *(Column(item.key, item.type) for item in query.selected_columns),
    )
    table.info["query"] = query
    return table


@event.listens_for(Base.metadata, "after_create")
def create_views(_metadata, connection, **_):
    create = (
        "CREATE OR REPLACE VIEW"
        if connection.dialect.name == "postgresql"
        else "CREATE VIEW IF NOT EXISTS"
    )
    for name, table in VIEWS.tables.items():
        query = table.info["query"].compile(dialect=connection.dialect)
        connection.exec_driver_sql(f"{create} {name} AS {query}")


# An HDB block with its street and, where one is recorded, its resale town.
block_address = view(
    "block_address",
    select(
        HdbBlock.block_id,
        HdbBlock.street_id,
        HdbBlock.blk_no,
        Street.street_name,
        Street.bldg_contract_town,
        ResaleTown.town,
    )
    .select_from(HdbBlock)
    .join(Street)
    .outerjoin(
        ResaleTown,
        Street.bldg_contract_town == ResaleTown.bldg_contract_town,
    ),
)

# One row per resale sale with its address, the block's property facts where
# they exist, and derived measures: the record that searches, comparisons,
# trends and the map read. Filters are applied to it at query time.
_sale, _property = ResaleTransaction, PropertyInformation
sale_details = view(
    "sale_details",
    select(
        *_sale.__table__.columns,
        block_address.c.town,
        block_address.c.blk_no,
        block_address.c.street_name,
        _property.block_id.label("property_block_id"),
        _property.max_floor_lvl,
        _property.year_completed,
        _property.residential,
        _property.commercial,
        _property.market_hawker,
        _property.miscellaneous,
        _property.multistorey_carpark,
        _property.precinct_pavilion,
        select(func.sum(DwellingStock.unit_count))
        .where(DwellingStock.block_id == _sale.block_id)
        .correlate(_sale)
        .scalar_subquery()
        .label("total_dwelling_units"),
        (_sale.resale_price / _sale.floor_area_sqm).label("price_per_sqm"),
    )
    .select_from(_sale)
    .join(block_address, block_address.c.block_id == _sale.block_id)
    .outerjoin(_property, _property.block_id == _sale.block_id),
)

# A school with its location and, where one is stored, its map coordinate.
# Contacts, leaders and languages have several rows per school, so they stay
# in their own relations.
school_profile = view(
    "school_profile",
    select(
        School.school_id,
        School.school_name,
        School.location_id,
        SchoolLocation.postal_code,
        SchoolLocation.address,
        SchoolLocation.dgp_code,
        SchoolLocation.zone_code,
        School.url_address,
        School.mrt_desc,
        School.bus_desc,
        School.type_code,
        School.nature_code,
        School.session_code,
        School.mainlevel_code,
        School.sap_ind,
        School.autonomous_ind,
        School.gifted_ind,
        School.ip_ind,
        SchoolCoordinate.latitude,
        SchoolCoordinate.longitude,
        SchoolCoordinate.status.label("coordinate_status"),
    )
    .select_from(School)
    .join(SchoolLocation)
    .outerjoin(
        SchoolCoordinate,
        SchoolLocation.location_id == SchoolCoordinate.location_id,
    ),
)
