"""Shared database connections; permissions are enforced by services."""

import warnings
from functools import wraps
from types import FunctionType

from pymongo import MongoClient
from pymongo.errors import DuplicateKeyError, PyMongoError
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError, SAWarning, SQLAlchemyError
from sqlalchemy.orm import sessionmaker

from hdbms.config import Settings
from hdbms.errors import DatabaseUnavailable, RecordConflict

# A query that names a table it never joins pairs every row with every row
# of that table. SQLAlchemy only warns about it; refuse to run it instead, so
# a mistake fails loudly rather than returning wrong results.
warnings.filterwarnings(
    "error",
    message="SELECT statement has a cartesian product",
    category=SAWarning,
)


class Database:
    def __init__(self, settings: Settings):
        self.engine = create_engine(
            settings.postgres_url,
            pool_pre_ping=True,
            connect_args={"connect_timeout": 5},
        )
        self.session = sessionmaker(self.engine, expire_on_commit=False)
        self.mongo_client: MongoClient = MongoClient(
            settings.mongo_url,
            serverSelectionTimeoutMS=3000,
            connectTimeoutMS=3000,
        )
        self.mongo = self.mongo_client["hdbms"]

    def close(self):
        self.engine.dispose()
        self.mongo_client.close()


def translate_errors(cls):
    """Raise project errors instead of driver errors from public methods."""
    for name, member in list(vars(cls).items()):
        if isinstance(member, FunctionType) and not name.startswith("_"):
            setattr(cls, name, _translated(member))
    return cls


def _translated(method):
    @wraps(method)
    def call(*args, **kwargs):
        try:
            return method(*args, **kwargs)
        except IntegrityError as exc:
            raise RecordConflict("PostgreSQL") from exc
        except DuplicateKeyError as exc:
            raise RecordConflict("MongoDB") from exc
        except SQLAlchemyError as exc:
            raise DatabaseUnavailable("PostgreSQL") from exc
        except PyMongoError as exc:
            raise DatabaseUnavailable("MongoDB") from exc

    return call
