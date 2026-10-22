"""Streamlit entry point: streamlit run src/hdbms/app.py."""

import logging

import streamlit as st
from pymongo.errors import PyMongoError
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from hdbms.config import Settings
from hdbms.database.connections import Database
from hdbms.database.queries import Queries
from hdbms.database.records import RecordRepository
from hdbms.database.locations import LocationRepository
from hdbms.services.analysis import AnalysisService
from hdbms.pages.administration import AdministrationPage
from hdbms.pages.amenities import AmenityPanel
from hdbms.pages.comparisons import ComparisonPage
from hdbms.pages.filters import FilterPanel
from hdbms.pages.map import MapPage
from hdbms.pages.search import SearchPage
from hdbms.pages.trends import TrendsPage
from hdbms.services.administration import AdministrationService
from hdbms.services.amenities import AmenityService
from hdbms.services.auth import AuthService

logger = logging.getLogger(__name__)

st.set_page_config(page_title="HDBMS", page_icon="🏘️", layout="wide")


@st.cache_resource
def resources():
    settings = Settings.load()
    return Database(settings)


def main():
    db = resources()
    if "admin_auth" not in st.session_state:
        settings = Settings.load()
        st.session_state["admin_auth"] = AuthService(
            settings.admin_username, settings.admin_password
        )
    auth = st.session_state["admin_auth"]
    amenities = AmenityService(LocationRepository(db))
    analysis = AnalysisService(Queries(db), amenities)
    filters = FilterPanel(analysis)
    amenity_panel = AmenityPanel(amenities)
    pages = {
        "Search": SearchPage(analysis, filters, amenity_panel).render,
        "Comparisons": ComparisonPage(analysis, filters).render,
        "Price trends": TrendsPage(analysis, filters).render,
        "Map and amenities": MapPage(analysis, filters, amenity_panel).render,
        "Administration": AdministrationPage(
            AdministrationService(RecordRepository(db), auth), auth
        ).render,
    }
    with st.sidebar:
        st.title("HDBMS")
        page = st.radio("Navigate", list(pages))
    try:
        pages[page]()
    except IntegrityError as exc:
        logger.error(
            "A database integrity operation failed on %s in PostgreSQL (%s).",
            page,
            type(exc).__name__,
        )
        st.error(
            "The change conflicts with an existing record or a data "
            "constraint. No changes were saved."
        )
    except (ValueError, PermissionError) as exc:
        st.error(str(exc))
    except (SQLAlchemyError, PyMongoError) as exc:
        backend = "MongoDB" if isinstance(exc, PyMongoError) else "PostgreSQL"
        logger.error(
            "A database operation failed on %s in %s (%s).",
            page,
            backend,
            type(exc).__name__,
        )
        st.error(
            "A database is unavailable or the operation could not be "
            "completed. Check the local services and configuration."
        )


main()
