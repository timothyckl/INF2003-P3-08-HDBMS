"""Run with python -m hdbms.cli; no secrets appear in diagnostics."""

import argparse
import logging

from pymongo.errors import PyMongoError
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError

from hdbms.config import ROOT, Settings
from hdbms.database.audit import AuditRepository
from hdbms.database.comparison import AmenityComparison
from hdbms.database.connections import Database
from hdbms.database.coordinate_snapshot import CoordinateSnapshotRepository
from hdbms.database.imports import ImportRepository
from hdbms.database.locations import LocationRepository
from hdbms.database.queries import Queries
from hdbms.services.imports import Importer
from hdbms.database.setup import configure_databases
from hdbms.errors import DatabaseUnavailable, RecordConflict
from hdbms.models.records import AMENITIES
from hdbms.services.audit import DataAuditService
from hdbms.services.analysis import AnalysisService
from hdbms.services.coordinate_snapshot import CoordinateSnapshot
from hdbms.services.geocoding import Geocoder
from hdbms.services.performance import BenchmarkService
from hdbms.services.verified_geocoding import (
    HdbFootprints,
    PINNED_FOOTPRINT_SHA256,
    PINNED_ONEMAP_SHA256,
    PinnedOneMapCandidates,
    VerifiedBlockResolver,
    verify_review_manifest,
)
from hdbms.services.transaction_backfill import TransactionBackfill

logger = logging.getLogger(__name__)


def _build_parser():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("setup", help="Create local database tables and indexes.")
    sub.add_parser("import", help="Import all five supplied datasets.")
    sub.add_parser("audit", help="Reconcile source files and databases.")
    export = sub.add_parser(
        "export-coordinates",
        help="Export prepared coordinates for offline setup.",
    )
    export.add_argument("--output", required=True)
    sub.add_parser(
        "restore-coordinates", help="Restore the bundled coordinate snapshot."
    )
    benchmark = sub.add_parser(
        "benchmark", help="Measure the main read-only database workflows."
    )
    benchmark.add_argument("--runs", type=int, default=5)
    benchmark.add_argument(
        "--throughput-seconds",
        type=int,
        default=5,
        help="Seconds per throughput run; 0 skips throughput.",
    )
    backfill = sub.add_parser(
        "backfill-2022", help="Append verified missing 2022 transactions."
    )
    backfill.add_argument("--confirm-project-database", action="store_true")
    geo = sub.add_parser("geocode", help="Prepare and cache coordinates.")
    geo.add_argument("--limit", type=int)
    geo.add_argument("--retry-unresolved", action="store_true")
    geo.add_argument(
        "--kind", choices=["all", "blocks", "schools"], default="all"
    )
    verified = sub.add_parser(
        "geocode-verified",
        help="Review cached ambiguous HDB blocks against pinned footprints.",
    )
    verified.add_argument("--apply", action="store_true")
    verified.add_argument("--confirm-project-database", action="store_true")
    return parser


def _validate_command(parser, args, settings):
    if args.command == "backfill-2022" and not args.confirm_project_database:
        parser.error("Backfill requires --confirm-project-database.")
    if args.command == "geocode-verified":
        if args.confirm_project_database and not args.apply:
            parser.error("Project database confirmation requires --apply.")
    if (
        args.command == "geocode-verified"
        and args.apply
        and make_url(settings.postgres_url).database == "hdbms"
        and not args.confirm_project_database
    ):
        parser.error("Project database update requires confirmation.")


def _setup(_args, _settings, db, _parser):
    configure_databases(db)
    print("Database schema and indexes are ready.")


def _import(_args, _settings, db, _parser):
    importer = Importer(ImportRepository(db), ROOT / "datasets")
    print(importer.relational())
    for name in AMENITIES:
        print(importer.amenities(name))


def _geocode(args, settings, db, _parser):
    if args.limit is not None and args.limit < 1:
        raise ValueError("The lookup limit must be positive.")
    geocoder = Geocoder(settings.onemap_api_key, ROOT / ".cache/geocoding")
    print(
        geocoder.prepare(
            LocationRepository(db),
            args.limit,
            args.retry_unresolved,
            kind=args.kind,
        )
    )


def _geocode_verified(args, _settings, db, _parser):
    footprints = HdbFootprints(
        ROOT / "datasets/hdb_existing_building_geocoding.geojson",
        PINNED_FOOTPRINT_SHA256,
    )
    candidates = PinnedOneMapCandidates(
        ROOT / "datasets/hdb_onemap_geocoding_candidates.json",
        PINNED_ONEMAP_SHA256,
    )
    repository = LocationRepository(db)
    resolver = VerifiedBlockResolver(candidates, footprints)
    plan = resolver.plan(repository)
    verify_review_manifest(
        ROOT / "datasets/hdb_geocoding_review.json",
        footprints,
        candidates,
        plan,
    )
    matched = sum(row["status"] == "matched" for row in plan)
    print(
        f"Reviewed {len(plan)} ambiguous sold blocks: "
        f"{matched} supported, {len(plan) - matched} unresolved."
    )
    if args.apply:
        print(
            "Applied",
            repository.apply_verified_block_matches(plan),
            "verified block coordinates.",
        )


def _backfill(_args, _settings, db, _parser):
    print(
        TransactionBackfill(
            ImportRepository(db),
            AuditRepository(db),
            ROOT / "datasets",
        ).run()
    )


def _benchmark(args, _settings, db, _parser):
    queries = Queries(db)
    locations = LocationRepository(db)
    analysis = AnalysisService(queries, None, locations)
    report = BenchmarkService(
        queries, locations, analysis, AmenityComparison(db)
    ).run(args.runs, args.throughput_seconds)
    print("\n".join(report.lines()))


def _audit(_args, _settings, db, parser):
    report = DataAuditService(AuditRepository(db), ROOT / "datasets").run()
    print("\n".join(report.lines()))
    if not report.passed:
        parser.exit(1, "Data reconciliation failed.\n")


def _coordinate_snapshot(args, _settings, db, _parser):
    snapshot = CoordinateSnapshot(
        CoordinateSnapshotRepository(db), ROOT / "datasets"
    )
    path = (
        args.output
        if args.command == "export-coordinates"
        else ROOT / "datasets/prepared_coordinates.json"
    )
    if args.command == "export-coordinates":
        print("Exported", snapshot.export(path), "coordinate rows.")
    else:
        print("Restored", snapshot.restore(path), "coordinate rows.")


COMMAND_HANDLERS = {
    "setup": _setup,
    "import": _import,
    "audit": _audit,
    "export-coordinates": _coordinate_snapshot,
    "restore-coordinates": _coordinate_snapshot,
    "benchmark": _benchmark,
    "backfill-2022": _backfill,
    "geocode": _geocode,
    "geocode-verified": _geocode_verified,
}


def main():
    parser = _build_parser()
    args = parser.parse_args()
    settings = Settings.load()
    _validate_command(parser, args, settings)
    db = None
    try:
        db = Database(settings)
        COMMAND_HANDLERS[args.command](args, settings, db, parser)
    except (ValueError, PermissionError) as exc:
        parser.exit(1, f"{exc}\n")
    except (
        DatabaseUnavailable,
        RecordConflict,
        SQLAlchemyError,
        PyMongoError,
    ) as exc:
        translated = isinstance(exc, (DatabaseUnavailable, RecordConflict))
        backend = getattr(
            exc,
            "backend",
            "MongoDB" if isinstance(exc, PyMongoError) else "PostgreSQL",
        )
        logger.error(
            "The %s command failed in %s (%s).",
            args.command,
            backend,
            type(exc.__cause__ if translated else exc).__name__,
        )
        parser.exit(
            1,
            "Database operation failed. Check configuration, service "
            "health and data constraints.\n",
        )
    except RuntimeError:
        logger.error("The %s command failed (RuntimeError).", args.command)
        message = (
            "Geocoding failed. Check OneMap availability.\n"
            if args.command == "geocode"
            else "Operation failed. Check local services.\n"
        )
        parser.exit(1, message)
    finally:
        if db is not None:
            db.close()


if __name__ == "__main__":
    main()
