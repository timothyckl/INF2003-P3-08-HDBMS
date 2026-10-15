"""Configuration for the local application."""

import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import quote_plus

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    postgres_url: str = field(repr=False)
    mongo_url: str = field(repr=False)
    admin_username: str
    admin_password: str = field(repr=False)
    onemap_api_key: str = field(repr=False)

    @classmethod
    def load(cls):
        load_dotenv(ROOT / ".env", override=False)
        password = quote_plus(
            os.getenv("DB_PASSWORD", "local-development-owner")
        )
        return cls(
            f"postgresql+psycopg://hdbms:{password}@localhost:5432/hdbms",
            (
                f"mongodb://hdbms:{password}@localhost:27017/hdbms"
                "?authSource=admin"
            ),
            os.getenv("ADMIN_USERNAME", "admin"),
            os.getenv("ADMIN_PASSWORD", "admin"),
            os.getenv("ONEMAP_API_KEY", ""),
        )
