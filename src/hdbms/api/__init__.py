"""HTTP entry point for the HDBMS API."""

import logging
import os
import secrets
import weakref
from datetime import timedelta
from functools import lru_cache

from flask import Flask
from pymongo.errors import DuplicateKeyError
from pymongo.errors import PyMongoError
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from werkzeug.exceptions import HTTPException

from hdbms.api.transactions import InvalidQuery, transactions
from hdbms.services.keywords import InvalidSearch

logger = logging.getLogger(__name__)


def create_app(
    analysis_service=None,
    admin_repository=None,
    admin_credentials=None,
    secret_key=None,
):
    """Create the API without opening database connections or changing data."""
    app = Flask(__name__)
    app.secret_key = (
        secret_key
        or os.getenv("HDBMS_FLASK_SECRET_KEY")
        or secrets.token_hex(32)
    )
    app.config.update(
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=os.getenv("HDBMS_COOKIE_SECURE") == "1",
        PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
        MAX_CONTENT_LENGTH=65536,
    )

    @lru_cache(maxsize=1)
    def default_database():
        from hdbms.config import Settings
        from hdbms.database.connections import Database

        db = Database(Settings.load())
        weakref.finalize(app, db.close)
        return db

    @lru_cache(maxsize=1)
    def default_analysis():
        from hdbms.database.queries import Queries
        from hdbms.database.locations import LocationRepository
        from hdbms.services.analysis import AnalysisService
        from hdbms.services.amenities import AmenityService

        db = default_database()
        locations = LocationRepository(db)
        return AnalysisService(
            Queries(db), AmenityService(locations), locations
        )

    @lru_cache(maxsize=1)
    def default_admin_repository():
        from hdbms.database.records import RecordRepository

        return RecordRepository(default_database())

    @lru_cache(maxsize=1)
    def default_admin_credentials():
        from hdbms.config import Settings

        settings = Settings.load()
        return settings.admin_username, settings.admin_password

    app.extensions["hdbms_analysis"] = (
        (lambda: analysis_service)
        if analysis_service is not None
        else default_analysis
    )
    app.extensions["hdbms_admin_repository"] = (
        (lambda: admin_repository)
        if admin_repository is not None
        else default_admin_repository
    )
    app.extensions["hdbms_admin_credentials"] = (
        (lambda: admin_credentials)
        if admin_credentials is not None
        else default_admin_credentials
    )
    app.register_blueprint(transactions, url_prefix="/api")
    from hdbms.api.map import map_points
    from hdbms.api.nearby import nearby
    from hdbms.api.compare import compare
    from hdbms.api.trends import trends
    from hdbms.api.filter_options import filter_options
    from hdbms.api.admin import admin

    app.register_blueprint(map_points, url_prefix="/api")
    app.register_blueprint(nearby, url_prefix="/api")
    app.register_blueprint(compare, url_prefix="/api")
    app.register_blueprint(trends, url_prefix="/api")
    app.register_blueprint(filter_options, url_prefix="/api")
    app.register_blueprint(admin, url_prefix="/api/admin")

    @app.errorhandler(InvalidQuery)
    @app.errorhandler(InvalidSearch)
    def invalid_query(exc):
        return _error("invalid_request", str(exc), 400)

    @app.errorhandler(ValueError)
    def invalid_filter(exc):
        allowed = {
            "Use YYYY-MM for both months.",
            "Minimum values must not exceed maximum values.",
        }
        message = str(exc)
        if message not in allowed:
            message = "The filters are invalid."
        return _error("invalid_filter", message, 422)

    @app.errorhandler(SQLAlchemyError)
    def database_error(exc):
        logger.error("PostgreSQL operation failed (%s).", type(exc).__name__)
        return _error(
            "database_unavailable",
            "The transaction database is unavailable. Try again shortly.",
            503,
        )

    @app.errorhandler(IntegrityError)
    def integrity_error(exc):
        logger.error(
            "Administrator change conflicted (%s).", type(exc).__name__
        )
        return _error(
            "conflict",
            "The change conflicts with an existing record or constraint.",
            409,
        )

    @app.errorhandler(PyMongoError)
    def mongo_error(exc):
        logger.error("MongoDB operation failed (%s).", type(exc).__name__)
        return _error(
            "database_unavailable",
            "The amenity database is unavailable. Try again shortly.",
            503,
        )

    @app.errorhandler(DuplicateKeyError)
    def mongo_conflict(exc):
        logger.error("Amenity record conflicted (%s).", type(exc).__name__)
        return _error(
            "conflict", "A record with that source ID already exists.", 409
        )

    @app.errorhandler(HTTPException)
    def http_error(exc):
        return _error("http_error", exc.name, exc.code or 500)

    @app.errorhandler(Exception)
    def unexpected_error(exc):
        logger.error("Transaction API failed (%s).", type(exc).__name__)
        return _error(
            "internal_error", "The request could not be completed.", 500
        )

    return app


def _error(code, message, status):
    return {"error": {"code": code, "message": message}}, status
