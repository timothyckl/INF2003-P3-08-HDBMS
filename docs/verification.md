# Base application verification

This record predates the [2022 transaction correction](2022_transaction_correction.md).
Its database checks and timings describe the original imported snapshot.
For the current React + Flask cleanup, the default Python suite passed 286
tests with 20 opt-in tests skipped; 16 read-only integration tests passed.
The frontend passed 41 tests and its production build succeeded. Black,
Flake8, scoped mypy, and `git diff --check` passed. The current project data
passed 48/48 read-only audit checks: 240,807 transactions, including all
26,720 restored 2022 transactions. The [ambiguous block review](ambiguous_blocks_review.md)
records the 24 sold blocks with unresolved coordinates. Integration tests
that write records or schema remain restricted to isolated databases.
Flask started without Streamlit and served a transaction request with HTTP
200. The React development page also returned HTTP 200. Browser checks showed
Explore's 240,807-sale count, a sale detail, a two-sale Compare view, Trends,
the map's 240,078 mapped sales and 729 unmapped sales, and the Admin sign-in
page. Admin record writes were not exercised against the project databases.

The safe current integration command is:

```powershell
$env:HDBMS_INTEGRATION = "1"
.\.venv\Scripts\python.exe -m pytest -q -m integration -k "not test_import_counts_and_rerun and not test_postgres_crud_rollback and not test_mongo_crud_only_generated_record and not test_initial_setup_in_rolled_back_schema"
Remove-Item Env:HDBMS_INTEGRATION
```

The rest of this document is historical evidence from the original snapshot.

The [bug audit](bug_audit.md) records the defects, fixes, regression tests,
and full dataset timings from the final base application review.
The [data quality audit](data_quality_audit.md) records the complete
source-to-database reconciliation method and results.

| Requirements | Implementation and verification |
|---|---|
| FR-01–05 | Paginated search, property outer joins, selected comparisons and monthly SQL summaries; database and Streamlit integration tests. |
| FR-06–09 | PyDeck map layers, configurable radius, schools and MongoDB amenities, proximity columns in comparisons; geometry, distance and spatial-query tests. |
| FR-10–13 | BCNF SQLAlchemy models, direct schema setup, MongoDB collections and indexes, joins, aggregates, integrity constraints, a correlated dwelling-stock subquery, derived totals and proximity queries. |
| FR-14–20 | Source-record CRUD, one standard administrator account, session-based service checks, validation and atomic writes; CRUD, rollback, permissions and interface tests. |
| FR-21 | Full snapshot parsers, dependency-ordered inserts, import checksums, safe reruns, and a read-only 47-check source reconciliation command. |
| MI-01–04 | One feature per document, retained source identifiers and properties, Point validation and indexed proximity queries. |
| MI-05–08 | Cached OneMap preparation, supplementary coordinate tables, unresolved statuses, service-layer integration and relational school coordinates. |
| MI-09–10 | Geographical distance labels, exits retained separately, station grouping and nearest-exit distances. |
| NFR-01–07 | Streamlit interface, full-dataset pagination and aggregation, role separation, constraints, rejected-write tests, and canonical content reconciliation. |
| NFR-08–14 | Local Docker services, virtual-environment instructions, concise README setup, layer-boundary checks, formatter, lint and type checks. |

Coordinate coverage is a preparation result. It does not prove that every
matched point is geographically accurate. Each coordinate record stores its
match status and lookup source. Unresolved records remain visible in searches
that do not use coordinates. The [data quality audit](data_quality_audit.md)
records the current coordinate counts and remaining gaps.

Prediction, recommendations, neighbourhood scores, routing and deeper statistical modelling remain documented as optional project extensions. They are not yet implemented.

## Recent verification

The default test suite passed 151 tests and skipped 17 opt-in integration
tests. All 17 integration tests passed in two separate runs. Fourteen
read-only tests used the imported project databases. Three tests used separate
temporary PostgreSQL and MongoDB containers with minimal test data. These
three tests covered PostgreSQL changes and rollback, MongoDB changes and
validation, and PostgreSQL schema setup. No application test failed.

The 47-check, read-only source audit passed after integration testing. The
source record counts and content digests matched the supplied files. The
counts for blocks, transactions, schools, hawker centres, and MRT exits stayed
unchanged. Black, Flake8, mypy, and `git diff --check` also passed.

The existing integration fixture uses the project databases by default. The
import rerun test is read-only only when the import ledgers match the source
files and show complete imports. The verified run met that condition. Without
that check, exclude it along with the three write tests. In PowerShell, run
the remaining read-only tests with:

```powershell
$env:HDBMS_INTEGRATION = "1"
python -m pytest -q -m integration -k "not test_import_counts_and_rerun and not test_postgres_crud_rollback and not test_mongo_crud_only_generated_record and not test_initial_setup_in_rolled_back_schema"
Remove-Item Env:HDBMS_INTEGRATION
```

Run the three write tests only with a fixture that points to separate test
databases. The verified run used temporary containers and blocked access to
the project database configuration. The repository does not include a
reusable isolated test runner. Setting `HDBMS_INTEGRATION=1` alone does not
isolate writes.

## Query plan evidence

PostgreSQL plans were measured against the complete imported snapshot with
`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`. The database ran in the local
Docker environment. Times can differ between computers and repeated runs.

| Workflow | Plan evidence | Result | Execution time |
|---|---|---:|---:|
| Filtered four-room search from $400,000 to $600,000 | `ix_resale_transaction_registration_month`, `hdb_block_pkey`, and `street_pkey` index scans | 50 rows | 2.070 ms |
| Monthly trend for 2025 | `ix_resale_transaction_registration_month` index scan and grouped aggregation | 12 months | 8.312 ms |
| Joined transaction and optional property details | Primary-key index scans on the transaction, block, street, and property tables | 1 row | 0.060 ms |

The MongoDB plan used `GEO_NEAR_2DSPHERE` with the `geometry_2dsphere`
index. A one-kilometre MRT-exit query returned three documents in 1 ms. It
examined 71 index keys and only the three returned documents.

These plans show that frequent joins, time filters, and geospatial searches
use their intended indexes on the complete dataset. The application keeps
pagination and grouped summaries in the database instead of loading complete
query results into Streamlit.
