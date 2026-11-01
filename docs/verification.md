# Application verification

This record describes the React and Flask application after the 2022 source
correction and the verified HDB coordinate correction. The
[requirements](requirements.md) define the required functions. The
[user manual](user_manual.md) explains how to run and use them.

## Safe checks

Run these commands from the repository root with the project environment
active. The default Python suite uses isolated SQLite fixtures. It skips tests
that require local PostgreSQL and MongoDB services.

```powershell
python -m pytest -q
python -m black --check --line-length 79 src
python -m flake8 src
python -m mypy src/hdbms
git diff --check
cd frontend
npm test
npm run build
```

Run `python -m hdbms.cli audit` from the repository root when the local
databases contain the supplied source data. This command reads the databases
and source files. The [data-quality record](data_quality_audit.md) explains
its 48 checks and the current coordinate coverage.

Set `HDBMS_INTEGRATION=1` only for read-only integration tests against the
imported project databases. The four excluded test names can write records
or schema. Run those tests only against isolated databases.

```powershell
$env:HDBMS_INTEGRATION = "1"
python -m pytest -q -m integration -k "not test_import_counts_and_rerun and not test_postgres_crud_rollback and not test_mongo_crud_only_generated_record and not test_initial_setup_in_rolled_back_schema"
Remove-Item Env:HDBMS_INTEGRATION
```

The default test suite covers SQL and MongoDB repositories with isolated
fixtures and mocks where a service boundary is the subject of the test.
The opt-in integration suite covers imported data, combined PostgreSQL and
MongoDB reads, indexed proximity searches, source reconciliation, and API
responses. The administrator tests use isolated databases for write and
rollback checks. Never run write-producing integration tests against the
imported project databases.

## Requirements and regression coverage

| Requirement | Implementation and evidence |
|---|---|
| FR-01 to FR-05 | Explore search, filters, sale details, Compare, and Trends use joined SQL queries and aggregates. API and React tests cover navigation, ordering, pagination, missing property data, and summary values. |
| FR-06 to FR-09 | The Map shows HDB, school, MRT-exit, and hawker layers. Nearby and Compare combine prices, property details, and geographical distances. Map, nearby, comparison, and React tests cover scope and partial-data states. |
| FR-10 to FR-13 | PostgreSQL holds transactions, blocks, properties, and schools. MongoDB holds separate amenity documents. SQL joins, aggregates, constraints, and indexed geospatial queries support the workflows. Schema, integration, and audit tests cover these rules. |
| FR-14 to FR-21 | Admin uses session login, CSRF protection, validation, and source-record CRUD. Isolated API, repository, rollback, import, and React tests cover authorized and rejected changes. |
| MI-01 to MI-04 | Each amenity feature is a MongoDB document with its source ID and GeoJSON Point. The audit checks the unique and `2dsphere` indexes; isolated tests check validation and CRUD. |
| MI-05 to MI-10 | Coordinate rows keep provenance and unresolved status. Services combine PostgreSQL and MongoDB results. Tests check geocoding, the verified correction, school and amenity distances, and distinct MRT stations. |
| NFR-01 to NFR-14 | React provides the local web interface; Flask enforces API contracts and service authorization. Pagination, database queries, constraints, error handling, setup instructions, layer boundaries, and quality checks support the non-functional requirements. |

The [2022 correction](2022_transaction_correction.md) records the restored
transactions and import-ledger evidence. The
[geocoding correction](hdb_geocoding_correction.md) records pinned coordinate
evidence, the guarded update, and the remaining ambiguous block. Both
corrections have focused regression tests. These documents retain the
recovery procedure for databases created before each correction.

## Performance and remaining limits

Search uses pagination and SQL-side filtering. Trends and map counts use SQL
aggregation. MongoDB proximity queries use `2dsphere` indexes. Earlier local
query plans on the original 214,087-sale snapshot measured about 2 ms for a
filtered search, 8 ms for a monthly trend, and 0.06 ms for a joined sale
detail. These are historical measurements, not response-time guarantees.
Measure the current workload before adding an index or cache.

Keyword search matches word prefixes across a combined address expression, so
it reads every sale rather than an index. On the 240,807-sale database
(November 2026, local Docker, median of five runs through `AnalysisService`),
one Explore results page took about 26 ms without keywords, 120–260 ms for
address searches such as `yishun ring road`, and 500–670 ms for place-name
searches such as `Yishun Secondary School` or `Yishun MRT`. A search that
matches nothing took about 350 ms, because it first checks addresses and then
place names. Map points for the same searches took 80–350 ms. These times are
acceptable for interactive use; an index or cache is not yet justified.

The Map loads its MapLibre code only when opened. Its production chunk remains
above Vite's 500 kB warning threshold. The local map and search workflows
remain usable on the full dataset. `npm audit` reports three advisories in
the development Vitest chain and no production dependency advisories. A
major Vitest upgrade needs separate compatibility testing.
