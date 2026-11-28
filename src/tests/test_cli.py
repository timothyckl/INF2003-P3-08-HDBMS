"""CLI failures report safe context and keep their exit codes."""

import logging
import sys
from types import SimpleNamespace

import pytest
from pymongo.errors import PyMongoError
from sqlalchemy.exc import SQLAlchemyError

from hdbms import cli
from hdbms.errors import DatabaseUnavailable


def fail(error):
    raise error


@pytest.fixture
def cli_database(monkeypatch):
    database = SimpleNamespace(closed=False)

    def close():
        database.closed = True

    database.close = close
    monkeypatch.setattr(
        cli.Settings,
        "load",
        lambda: SimpleNamespace(onemap_api_key="unused-test-token"),
    )
    monkeypatch.setattr(cli, "Database", lambda _settings: database)
    return database


@pytest.mark.parametrize(
    "error,backend",
    [
        (SQLAlchemyError("password=hidden-value"), "PostgreSQL"),
        (PyMongoError("mongodb://hidden-value"), "MongoDB"),
    ],
)
def test_database_operation_failure_is_safe(
    monkeypatch, cli_database, caplog, capsys, error, backend
):
    monkeypatch.setattr(sys, "argv", ["hdbms", "setup"])
    monkeypatch.setattr(cli, "configure_databases", lambda _db: fail(error))

    with (
        caplog.at_level(logging.ERROR),
        pytest.raises(SystemExit) as exit_info,
    ):
        cli.main()

    output = capsys.readouterr()
    assert exit_info.value.code == 1
    assert backend in caplog.text
    assert type(error).__name__ in caplog.text
    assert "setup" in caplog.text
    assert "Database operation failed" in output.err
    assert "hidden-value" not in caplog.text + output.err


def test_translated_database_failure_is_not_reported_as_geocoding(
    monkeypatch, cli_database, caplog, capsys
):
    def translated_failure(_db):
        try:
            raise SQLAlchemyError("password=hidden-value")
        except SQLAlchemyError as exc:
            raise DatabaseUnavailable("PostgreSQL") from exc

    monkeypatch.setattr(sys, "argv", ["hdbms", "setup"])
    monkeypatch.setattr(cli, "configure_databases", translated_failure)

    with (
        caplog.at_level(logging.ERROR),
        pytest.raises(SystemExit) as exit_info,
    ):
        cli.main()

    output = capsys.readouterr()
    assert exit_info.value.code == 1
    assert "PostgreSQL (SQLAlchemyError)" in caplog.text
    assert "Database operation failed" in output.err
    assert "hidden-value" not in caplog.text + output.err
    assert all(record.exc_info is None for record in caplog.records)
    assert cli_database.closed


def test_database_constructor_failure_is_caught(monkeypatch, caplog, capsys):
    monkeypatch.setattr(sys, "argv", ["hdbms", "setup"])
    monkeypatch.setattr(cli.Settings, "load", lambda: object())
    monkeypatch.setattr(
        cli,
        "Database",
        lambda _settings: fail(SQLAlchemyError("password=hidden-value")),
    )

    with (
        caplog.at_level(logging.ERROR),
        pytest.raises(SystemExit) as exit_info,
    ):
        cli.main()

    output = capsys.readouterr()
    assert exit_info.value.code == 1
    assert "PostgreSQL" in caplog.text
    assert "Database operation failed" in output.err
    assert "hidden-value" not in caplog.text + output.err


def test_geocode_runtime_failure_has_safe_exit(
    monkeypatch, cli_database, caplog, capsys
):
    monkeypatch.setattr(sys, "argv", ["hdbms", "geocode"])

    class FailingGeocoder:
        def __init__(self, *_args):
            pass

        def prepare(self, *_args, **_kwargs):
            raise RuntimeError("token=hidden-value")

    monkeypatch.setattr(cli, "Geocoder", FailingGeocoder)

    with (
        caplog.at_level(logging.ERROR),
        pytest.raises(SystemExit) as exit_info,
    ):
        cli.main()

    output = capsys.readouterr()
    assert exit_info.value.code == 1
    assert "Geocoding failed" in output.err
    assert "geocode" in caplog.text
    assert "hidden-value" not in caplog.text + output.err
    assert cli_database.closed


def test_geocode_target_failure_keeps_successful_command_exit(
    monkeypatch, cli_database, capsys
):
    monkeypatch.setattr(sys, "argv", ["hdbms", "geocode"])

    class FailingTargetGeocoder:
        def __init__(self, *_args):
            pass

        def prepare(self, *_args, **_kwargs):
            return {"failed": 1}

    monkeypatch.setattr(cli, "Geocoder", FailingTargetGeocoder)

    assert cli.main() is None
    assert "{'failed': 1}" in capsys.readouterr().out
    assert cli_database.closed


def test_invalid_geocode_limit_keeps_exit_one(
    monkeypatch, cli_database, capsys
):
    monkeypatch.setattr(sys, "argv", ["hdbms", "geocode", "--limit", "0"])

    with pytest.raises(SystemExit) as exit_info:
        cli.main()

    assert exit_info.value.code == 1
    assert "lookup limit must be positive" in capsys.readouterr().err
    assert cli_database.closed


def test_benchmark_command_is_read_only_and_prints_report(
    monkeypatch, cli_database, capsys
):
    calls = []
    monkeypatch.setattr(sys, "argv", ["hdbms", "benchmark", "--runs", "3"])
    monkeypatch.setattr(
        cli, "Queries", lambda db: (calls.append(db), "queries")[1]
    )
    monkeypatch.setattr(
        cli,
        "LocationRepository",
        lambda db: (calls.append(db), "locations")[1],
    )
    monkeypatch.setattr(
        cli,
        "AnalysisService",
        lambda queries, amenities, locations: (
            queries,
            amenities,
            locations,
        ),
    )

    monkeypatch.setattr(
        cli,
        "AmenityComparison",
        lambda db: (calls.append(db), "comparison")[1],
    )

    class Benchmark:
        def __init__(self, queries, locations, analysis, comparison):
            assert queries == "queries"
            assert locations == "locations"
            assert analysis == ("queries", None, "locations")
            assert comparison == "comparison"

        def run(self, runs, throughput_seconds):
            assert (runs, throughput_seconds) == (3, 5)
            return SimpleNamespace(lines=lambda: ["benchmark complete"])

    monkeypatch.setattr(cli, "BenchmarkService", Benchmark)

    assert cli.main() is None
    assert capsys.readouterr().out == "benchmark complete\n"
    assert calls == [cli_database] * 3
    assert cli_database.closed
