"""Shared source fields and search criteria."""

from dataclasses import dataclass
from typing import Optional

PROPERTY_FLAGS = (
    "residential",
    "commercial",
    "market_hawker",
    "miscellaneous",
    "multistorey_carpark",
    "precinct_pavilion",
)
SCHOOL_FLAGS = ("sap_ind", "autonomous_ind", "gifted_ind", "ip_ind")
SCHOOL_TEXT = (
    "url_address",
    "mrt_desc",
    "bus_desc",
    "type_code",
    "nature_code",
    "session_code",
    "mainlevel_code",
)
STOCK_COLUMNS = (
    "1room_sold",
    "2room_sold",
    "3room_sold",
    "4room_sold",
    "5room_sold",
    "exec_sold",
    "multigen_sold",
    "studio_apartment_sold",
    "1room_rental",
    "2room_rental",
    "3room_rental",
    "other_room_rental",
)


AMENITIES = ("hawker_centres", "mrt_exits")

FILES = {
    "properties": "HDBPropertyInformation.csv",
    "schools": "Generalinformationofschools.csv",
    "transactions": (
        "ResaleflatpricesbasedonregistrationdatefromJan2017onwards.csv"
    ),
    "hawker_centres": "HawkerCentresGEOJSON.geojson",
    "mrt_exits": "LTAMRTStationExitGEOJSON.geojson",
}


@dataclass(frozen=True)
class SearchFilters:
    town: Optional[str] = None
    flat_type: Optional[str] = None
    month_from: Optional[str] = None
    month_to: Optional[str] = None
    price_min: Optional[float] = None
    price_max: Optional[float] = None
    area_min: Optional[float] = None
    area_max: Optional[float] = None
    flat_model: Optional[str] = None
    street_name: Optional[str] = None
    storey_min: Optional[int] = None
    storey_max: Optional[int] = None
    lease_min: Optional[int] = None
    completed_from: Optional[int] = None
    residential: Optional[bool] = None
