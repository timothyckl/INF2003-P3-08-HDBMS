"""Run with python -m hdbms.cli; no secrets appear in diagnostics."""

import argparse

from pymongo.errors import PyMongoError
from sqlalchemy.exc import SQLAlchemyError

from hdbms.config import ROOT, Settings
from hdbms.database.audit import AuditRepository
from hdbms.database.connections import Database
from hdbms.database.imports import ImportRepository
from hdbms.database.locations import LocationRepository
from hdbms.services.imports import Importer
from hdbms.database.setup import configure_databases
from hdbms.models.records import AMENITIES
from hdbms.services.audit import DataAuditService
from hdbms.services.geocoding import Geocoder


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("setup", help="Create local database tables and indexes.")
    sub.add_parser("import", help="Import all five supplied datasets.")
    sub.add_parser("audit", help="Reconcile source files and databases.")
    geo = sub.add_parser("geocode", help="Prepare and cache coordinates.")
    geo.add_argument("--limit", type=int)
    geo.add_argument("--retry-unresolved", action="store_true")
    geo.add_argument(
        "--kind", choices=["all", "blocks", "schools"], default="all"
    )
    args = parser.parse_args()
    settings = Settings.load()
    db = Database(settings)
    try:
        if args.command == "setup":
            configure_databases(db)
            print("Database schema and indexes are ready.")
        elif args.command == "import":
            importer = Importer(ImportRepository(db), ROOT / "datasets")
            print(importer.relational())
            for name in AMENITIES:
                print(importer.amenities(name))
        elif args.command == "geocode":
            if args.limit is not None and args.limit < 1:
                raise ValueError("The lookup limit must be positive.")
            geocoder = Geocoder(
                settings.onemap_api_key, ROOT / ".cache/geocoding"
            )
            print(
                geocoder.prepare(
                    LocationRepository(db),
                    args.limit,
                    args.retry_unresolved,
                    kind=args.kind,
                )
            )
        else:
            report = DataAuditService(
                AuditRepository(db), ROOT / "datasets"
            ).run()
            print("\n".join(report.lines()))
            if not report.passed:
                parser.exit(1, "Data reconciliation failed.\n")
    except (ValueError, RuntimeError, PermissionError) as exc:
        parser.exit(1, f"{exc}\n")
    except (SQLAlchemyError, PyMongoError):
        parser.exit(
            1,
            "Database operation failed. Check configuration, service "
            "health and data constraints. Credentials are not logged.\n",
        )
    finally:
        db.close()


if __name__ == "__main__":
    main()
