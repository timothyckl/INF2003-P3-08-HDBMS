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
python -m hdbms.cli benchmark --runs 5
git diff --check
cd frontend
npm test
npm run build
```

On 19 November 2026, the default suite passed 378 tests and skipped 22
integration tests. The React suite passed 111 tests. Black, Flake8, mypy, the
production build, and `git diff --check` also passed. A clean `npm ci` install
produced the same test and build results.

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

On 19 November 2026, the read-only command above passed 18 integration tests
against the complete project databases. The database audit passed all 48
source, index, import-ledger, and coordinate checks.

## Requirements and regression coverage

| Requirement | Implementation and evidence |
|---|---|
| FR-01 to FR-05 | Explore search, filters, sale details, Compare, Trends, and Insights use joined SQL queries and aggregates. API and React tests cover navigation, ordering, pagination, missing property data, and summary values. |
| FR-06 to FR-09 | The Map shows HDB, school, MRT-exit, and hawker layers. Nearby, Compare, and Insights combine prices, property details, and geographical distances. Map, nearby, comparison, insights, and React tests cover scope and partial-data states. |
| FR-10 to FR-13 | PostgreSQL holds transactions, blocks, properties, and schools. MongoDB holds separate amenity documents. SQL joins, aggregates, constraints, and indexed geospatial queries support the workflows. The read-only views `block_address`, `sale_details`, and `school_profile` hold the block, sale, and school joins that searches, Compare, Trends, the map, Admin, imports, and the audit reuse. `test_views.py` checks them, and the read-only integration test `test_views_cover_every_base_row` checks that each keeps one row per block, sale, or school in PostgreSQL. Tests fail on any SQLAlchemy warning, and the application refuses to run a query that names a table it never joins, so a query cannot silently mix a view with a table. Schema, integration, and audit tests cover these rules. |
| FR-14 to FR-21 | Admin uses session login, CSRF protection, validation, and source-record CRUD. Isolated API, repository, rollback, import, and React tests cover authorized and rejected changes. |
| MI-01 to MI-04 | Each amenity feature is a MongoDB document with its source ID and GeoJSON Point. The audit checks the unique and `2dsphere` indexes; isolated tests check validation and CRUD. |
| MI-05 to MI-10 | Coordinate rows keep provenance and unresolved status. Services combine PostgreSQL and MongoDB results. Tests check geocoding, the verified correction, school and amenity distances, and distinct MRT stations. |
| NFR-01 to NFR-14 | React provides the local web interface; Flask enforces API contracts and service authorization. Pagination, database queries, constraints, error handling, setup instructions, layer boundaries, and quality checks support the non-functional requirements. |
| AF-05 | Insights compares fixed distance bands around a selected school, MRT station, or hawker centre. It calculates SQL medians and a block-level Pearson correlation, reports coordinate coverage, and states the minimum sample rule. API, service, SQL, integration, and React tests cover the analysis. |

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

Moving the sale queries onto the `sale_details` view changed no results.
Before and after the change (November 2026, local Docker, 240,807 sales),
133 read-only query results were compared: every Explore filter alone and
combined, address, number, flat-type, floor-area and place-name searches,
Trends by month and town, the matching and all-blocks map, Compare, and
the administrator's resale list. All 133 were identical, row for row and
in the same order. The total time for those queries was 12.9 s before and
13.4 s after (median of three runs each), within normal run-to-run
variation. PostgreSQL expands the view into each query and drops the parts
a query does not use: `EXPLAIN SELECT count(*) FROM sale_details` joins
only `resale_transaction`, `hdb_block`, and `street`, skipping the town and
property joins and the dwelling-unit subquery.

Keyword search matches word prefixes across a combined address expression, so
it reads every sale rather than an index. On the 240,807-sale database
(November 2026, local Docker, median of five runs through `AnalysisService`),
one Explore results page took about 26 ms without keywords, 120–260 ms for
address searches such as `yishun ring road`, and 500–670 ms for place-name
searches such as `Yishun Secondary School` or `Yishun MRT`. A search that
matches nothing took about 350 ms, because it first checks addresses and then
place names. Map points for the same searches took 80–350 ms. These times are
acceptable for interactive use; an index or cache is not yet justified.

The repeatable read-only benchmark uses Yishun four-room sales from January
2020 near Yishun MRT. On 19 November 2026, five runs after one warm-up took a
median 13.5 ms for a filtered count, 26.7 ms for a result page, 21.7 ms for
monthly trends, 37.4 ms for map blocks, 138.0 ms for amenity Insights, and
1.9 ms for nearby hawker centres. The PostgreSQL Insights plan took 166.5 ms.
The MongoDB plan reports `GEO_NEAR_2DSPHERE`, 17 examined keys, and four
examined documents. These are local measurements, not response-time
guarantees.

On 19 November 2026, Lighthouse 13 scored Explore, Trends, Insights, and
Administration at 100 for accessibility and 100 for best practices. A live
Chrome workflow also completed guided search, two-sale comparison, the map,
Trends, Insights, sale details, the administrator gate, and a 390 px mobile
view. The mobile main content had no horizontal overflow.

The Insights bands are fixed at 500 m, 1 km, 2 km, and 5 km. A comparison
group needs 30 sales from five blocks. Fixed bands keep results comparable.
The minimum rule reduces weak comparisons but does not prove statistical
significance. Correlation uses one median price per m² for each block, so a
block with many sales does not control the result.

The Map loads its MapLibre code only when opened. Its production chunk remains
above Vite's 500 kB warning threshold. The local map and search workflows
remain usable on the full dataset. `npm audit --omit=dev` reports no production
dependency advisories. Vite 8.3.8 and Vitest 5.1.1 remove the earlier critical
and moderate development findings. The full audit still reports five high
development findings through `picomatch` 4.0.7. No fixed package release is
available as of 18 November 2026. The findings affect local build and test
tools, not the production dependency set.
