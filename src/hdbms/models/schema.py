"""The agreed BCNF relations and separate operational metadata."""

from datetime import datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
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


class SchoolLanguage(Base):
    __tablename__ = "school_language"
    school_id: Mapped[int] = mapped_column(
        ForeignKey("school.school_id", ondelete="CASCADE"), primary_key=True
    )
    language_code: Mapped[str] = mapped_column(String, primary_key=True)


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
    floor_area_sqm: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    flat_model: Mapped[str]
    lease_commence_year: Mapped[int]
    remaining_lease_months: Mapped[int]
    resale_price: Mapped[Decimal] = mapped_column(Numeric(14, 2))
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
