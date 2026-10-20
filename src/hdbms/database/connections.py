"""Shared database connections; permissions are enforced by services."""

from pymongo import MongoClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from hdbms.config import Settings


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
