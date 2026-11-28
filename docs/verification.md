# Application verification

This record describes the React and Flask application after the 2022 source
correction and the verified HDB coordinate correction. The
[requirements](requirements.md) define the required functions. The
[user manual](user_manual.md) explains how to run and use them.

## Final accessibility acceptance (28 November 2026)

The tested application revision was `feat/mongo-accessibility` at `3d6210a`.
All **27 opt-in integration cases passed** (433 other cases deselected) with
`HDBMS_INTEGRATION=1`. An in-process settings override directed every case
to isolated PostgreSQL 17 and MongoDB 7 rehearsal containers on ports 5543
and 27027. This included the previously omitted write-capable cases. The
source audit still passed 53/53 checks after the run.

A separate administrator check used a disposable MongoDB database with the
normal Admin API and station-summary rebuild. Creating an exit 300 m away
gave station counts `[1, 1, 1]`. Adding a second exit to the same station
kept those counts at `[1, 1, 1]`. Moving the first exit beyond 2 km left the
second at 1.5 km and changed counts to `[0, 0, 1]`. Removing both exits left
`[0, 0, 0]`. Hawker-centre create, move, and delete likewise changed counts
from `[1, 1, 1]` to `[0, 0, 1]` to `[0, 0, 0]`. The probe used no project
database records. These results confirm the new aggregation reads the
refreshed station summary after administrator changes.

The clean 183-file source archive made from `3d6210a` passed its CRC and
manifest checks and was unpacked into a new directory. It excluded agent
files and module briefs while retaining every documented Quick Start input.
Python 3.12.2 installed the extracted package in a new virtual environment;
`npm ci` and the Vite production build passed. With no OneMap key, the normal
`setup`, five-dataset `import`, `restore-coordinates`, and `audit` handlers ran
against a second empty PostgreSQL 17 and MongoDB 7 pair on ports 5544 and
27028 through an in-process settings override. Restore added 13,693 rows and
the audit passed 53/53. Explore transactions, Map, Nearby, and two-sale
Compare API requests returned HTTP 200; Nearby and both Compare items included
the accessibility result. The fixed-port `start.cmd` was not launched from
this extracted copy because the existing local app occupied ports 5000 and
5173. On 28 November 2026, two team members each installed a fresh copy of
`main` on their own machine by following the README Quick Start. `start.cmd`
served the app on both machines, as recorded in the final report's Section 5
and Table G1.

The [retaken Compare screenshot](screenshots/accessibility-compare-light.jpg)
shows the two properties, their Nearby figures, and their cumulative counts
without a cursor over the table. The retained Sale Detail captures show the
[light](screenshots/accessibility-sale-light.jpg) and
[dark](screenshots/accessibility-sale-dark.jpg) themes.

## MongoDB accessibility enhancement (28 November 2026)

The new fixed-distance analysis uses one `$geoNear` then `$group` pipeline on
`station_summary` and another on `hawker_centres`. The `2dsphere` index limits
each input to 2 km. Conditional sums count places at or below 500 m, 1 km,
and 2 km using unrounded distances. The API identifies these as cumulative
counts and separately returns mutually exclusive bands. The UI shows the
cumulative counts on Sale Detail and each Compare card. It labels MRT stations
and hawker centres only; schools remain in the existing PostgreSQL-backed
Nearby results. The counts do not depend on the adjustable Nearby radius.

The new isolated live MongoDB test compared the aggregation with a separate
calculation over individual `$geoNear` results. It passed for a station with
two exits and for both collections. Unit tests checked exact 500 m, 1 km,
and 2 km thresholds. Empty results return zero. Missing block coordinates
and failed collections return unavailable status. `explain` on the new
aggregation pipeline contained `GEO_NEAR_2DSPHERE` for each collection.

Against the imported project databases, block 1 returned cumulative MRT
station counts of 1, 1, and 2 and hawker-centre counts of 0, 1, and 1.
After one untimed call, 20 consecutive local calls had median wall times of
1.229 ms for `station_summary` and 1.059 ms for `hawker_centres`. This is a
small local observation, not a before-and-after speed claim. The two new
queries add work to each Nearby or Compare block request.

The default Python suite passed 433 tests and skipped 27 opt-in integration
cases. A read-only integration selection passed 23 cases, including the new
isolated MongoDB test. The frontend passed 147 tests in 11 files and built
with Vite 8.3.8. Black 25.12.0, Flake8 7.4.1, and mypy 1.20.2 passed.
The project source audit passed 53/53 checks.

A new local clone of implementation commit `8a62333` used Python 3.12.2 in a
new virtual environment with `pip install -e .`, `npm ci`, and a successful
production build. A copied `.env` had an administrator password and no OneMap
key. Empty PostgreSQL 17 and MongoDB 7 containers ran on alternate ports;
an in-process `Settings.load` override sent the ordinary CLI and API handlers
to those containers without touching the project databases. `setup` and
`import` loaded all five datasets, `restore-coordinates` added 13,693 rows,
and `audit` passed 53/53 checks. Explore transactions, Map, Nearby, and a
two-sale Compare request returned HTTP 200. Nearby returned cumulative MRT
station counts `[1, 1, 2]` and hawker-centre counts `[0, 1, 1]`; both Compare
items included accessibility data. This isolated clone rehearsal preceded the
final archive rehearsal recorded above.

The live app was checked in Edge at a narrow desktop width: Sale Detail
showed the counts in light and dark themes, and Compare showed different
counts side by side for two selected sales. Screenshots are
[Sale Detail, light](screenshots/accessibility-sale-light.jpg),
[Sale Detail, dark](screenshots/accessibility-sale-dark.jpg), and
[Compare, light](screenshots/accessibility-compare-light.jpg).

The source distribution archive contains 183 tracked files and passed its ZIP
CRC check. Its manifest contains the Quick Start
inputs (`README.md`, `.env.example`, `compose.yaml`, `start.cmd`, Python package
and dependency files, frontend package and launcher files, all tracked
datasets, and `prepared_coordinates.json`). It excludes `AGENTS.md`,
`.agents/`, `.claude/`, `docs/briefs/`, `.env`, `.venv/`, `node_modules/`, and
`frontend/dist/`. The independent Quick Start checks are recorded above.

## Earlier submission-readiness check (28 November 2026)

This check used `feat/final_refinement` at `2f474ac`, including the README
revision and the page transition. It made no application, schema, or dataset
changes. Earlier database and benchmark results below remain dated evidence;
they were not rerun for this check.

| Check | Result at that revision |
|---|---|
| Frontend tests | 145 passed in 11 files with Vitest 5.1.1 (`npm test`). |
| Production build | Passed with Vite 8.3.8 (`npm run build`). |
| Python format | Black 25.12.0 passed; 72 files unchanged (`python -m black --check --line-length 79 src`). |
| Python lint | Flake8 7.4.1 passed (`python -m flake8 src`). |
| Python types | mypy 1.20.2 passed; 43 source files (`python -m mypy src/hdbms`). |

Explore offers 20, 50, 80, 120, and 150 sales per page. Its selected size
goes in the URL and API request; changing the size resets the page. The
`explore requests the chosen page size and falls back to 20` test checked 80
and an unsupported value. Comparison uses the first sale as its reference.
The tests checked a green 50% price decrease, a red 100% increase, and no
direction indicator for equal values. With no sales, Compare shows an empty
state. With one sale, it asks for another. The selection bar disables
`Compare selected` until two sales are selected; the one-sale page remains
readable when opened directly. The empty and one-sale states passed in the
full frontend suite. The disabled-button condition was inspected in
`selection.jsx`.

A source distribution archive was prepared from tracked files. It contains
178 files, and its ZIP CRC check passed. The manifest was checked for the
README, user manual,
`.env.example`, `compose.yaml`, `start.cmd`, Python package and dependency
files, frontend package files and
launcher, all five source datasets, and `prepared_coordinates.json`. The
archive excludes `.env`, `.venv`, `node_modules`, `frontend/dist`,
`AGENTS.md`, `.agents`, `.claude`, and `docs/briefs`. Those exclusions do not
remove any input named by the documented Quick Start. This archive is the
source package; the final report, slides, and video are separate submission
items. The later two-machine Quick Start checks are recorded above.

## Safe checks

### Fresh installation without OneMap

On 28 November 2026, a disposable PostgreSQL 17 and MongoDB 7 pair with empty
data directories was started on alternate local ports. With no OneMap key, the
normal `setup` and five-dataset `import` completed. The bundled
`prepared_coordinates.json` restored 13,693 block and school location rows;
repeating restore inserted zero rows. The read-only source audit passed all
53 checks. The fresh database returned HTTP 200 for these API workflows:

| Workflow | Fresh-install result |
|---|---|
| Map (`scope=all`) | 13,351 HDB blocks, 337 schools, 613 MRT exits, 129 hawker centres |
| Nearby (`block_id=1`, 1 km) | Mapped block and 337/337 mapped schools |
| Best Match (Bedok four-room, from 2024) | Available, five sales and five top blocks |
| Insights (Yishun MRT station) | 240,770/240,807 mapped sales; 37 unmapped |

The map's street tiles still require internet access from the chosen base-map
provider. The markers, proximity data, scoring, and analysis require no OneMap
account. The source snapshot is tied to the three supplied relational CSV
checksums and refuses conflicting existing coordinates.

The first two CSVs in the preceding GitHub Download ZIP (`6920f4e`) had LF
line endings while the snapshot records their CRLF byte checksums. Changing
only LF to CRLF reproduces the recorded hashes. Restoration accepts either form
for the same bytes and still rejects changed content. Imports and their ledgers
continue to use raw file checksums; an audit must use the same dataset copy
as the import. The ZIP installation is verified separately below.

### Final portability rehearsal (28 November 2026)

The preceding GitHub-generated archive reproduced the defect: the school and
property CSV raw hashes differed from the snapshot, but their LF-to-CRLF
conversions matched exactly. The corrected feature branch archive (`671e332`)
has CRLF for all three pinned CSVs. A disposable copy of its two CSV files was
changed to LF after import; `restore-coordinates` still succeeded and inserted
zero existing rows. The files were returned to archive bytes before the final
audit. Regression tests also exercise both conversion directions, real
content changes, invalid manifests, and tampered rows.

A fresh local Git clone with `core.autocrlf=false` and the downloaded GitHub
ZIP each used a new Python 3.12 virtual environment and `pip install -e .`.
The Windows `py -3` launcher was unavailable to this process, so the installed
Python 3.12 executable created the environments, as the README fallback
allows. Both used `npm ci` and `npm run build` successfully. Each installation
used its own empty PostgreSQL 17 and MongoDB 7 containers on alternate ports
and no OneMap key. The CLI was invoked with an in-process `Settings.load`
override to target only those ports; the setup, import, restore, and audit
handlers were otherwise unchanged. Existing project containers on ports 5432
and 27017 were not used. A second clone with `core.autocrlf=true` confirmed
that all three CSVs match the pinned hashes under both Git configurations.

| Check | Fresh checkout | GitHub ZIP |
|---|---:|---:|
| Import | 240,807 sales, 13,357 properties, 337 schools, 129 hawker centres, 613 MRT exits | Same |
| Coordinate restore, then repeat | 13,693, then 0 | 13,693, then 0 |
| Coordinate status | 13,351 matched, 5 ambiguous, 2 missing blocks; 335 matched school locations | Same |
| Map, Nearby, Best Match, Insights API | HTTP 200 for each | HTTP 200 for each |
| Source reconciliation audit | 53/53 passed | 53/53 passed |

The fresh checkout passed 26 opt-in database integration tests (432 other
cases deselected); its audit passed 53/53 again after those tests. The ZIP
audit also passed 53/53 after the temporary LF conversion was reversed.
The current working tree passed 432 Python tests with 26 integration cases
skipped by default, 145 React tests, the Vite build, Black, Flake8, and mypy.
The original project databases were not tested or changed in this rehearsal.

A second rehearsal cloned the pushed `feat/final_refinement` branch into a new
directory and used another empty PostgreSQL and MongoDB pair. It again
restored 13,693 rows, inserted zero on a repeat, passed 53/53 audit checks,
and returned HTTP 200 for Map, Nearby, Best Match, and Insights. In that
checkout, `npm ci` and `npm run build` passed. A fresh Python 3.12 virtual
environment installed the package with `pip install -e .`. The host's plain
`python` command selected Python 3.10 and was rejected by the declared
Python 3.11 minimum; the Windows manual now uses `py -3` and a version check.

The snapshot tests cover repeated restore, source-file mismatch, conflicting
existing rows, a changed snapshot checksum, and incomplete export. The full
Python suite passed 421 tests and skipped 26 opt-in integration tests. The
React suite passed 137 tests. Black, Flake8, mypy, and the Vite build passed.

### Isolated integration and commit review

On 28 November 2026, another empty PostgreSQL 17 and MongoDB 7 pair ran on
alternate local ports. The test process used those ports through an in-process
`Settings.load` override. It did not connect to the project databases on
ports 5432 and 27017. After setup, five imports, and coordinate restore, all
26 opt-in integration cases passed. The test selection deselected 421 unit and
API cases. It included the four write-capable cases and both parameter values
of the MongoDB administrator test. A source audit after the tests still passed
53 of 53 checks. The test containers had disposable data directories.

The review covered commits `30f708a`, `f3fd291`, `80406dd`, and `af4521f`.
It checked the snapshot format, database transaction, conflict behavior,
source identities, CLI paths, documentation, and source attribution. The
snapshot contains only seven declared fields per row: category, identity,
latitude, longitude, status, source, and lookup address. It contains no
credentials. It has 13,670 OneMap rows and 23 rows that also use HDB Existing
Building evidence. The export now creates its output file exclusively. New
tests reject a duplicate identity and an out-of-range point even when the
snapshot checksum is recomputed. The README now places the export instruction
beside its own explanation. The application footer names all source agencies
and links the data.gov.sg and OneMap licences.

After these fixes, the default Python suite passed 424 tests and skipped the
26 opt-in cases. All 137 React tests, the Vite build, Black, Flake8, mypy,
and `git diff --check` passed.

After the rollback demonstration was added, the isolated selection passed
26 cases with 424 deselected; the default suite passed 424 and skipped 26.
The source audit still passed 53/53 after those integration writes.

The [OneMap API terms](https://www.onemap.gov.sg/legal/apitermsofservice.html)
assign dataset use to its [Open Data Licence](https://www.onemap.gov.sg/legal/opendatalicence.html).
That licence allows distribution with source attribution. The
[data.gov.sg licence](https://developers.data.gov.sg/open-data-licence) has
the same distribution permission and attribution condition. The snapshot hash
detects accidental changes and dataset mismatch; it is not a digital
signature against a maliciously modified package. The prepared coordinates
remain tied to the supplied source versions. The map base tiles still need
internet access.

### Five review priorities

| Priority | Status after review | Remaining limit |
|---|---|---|
| Complete installation | Resolved for supplied datasets. Two empty-database rehearsals restored coordinates without OneMap and exercised the four geospatial workflows. | Base-map tiles need internet. New source files need new coordinate preparation. |
| Final report evidence | Technical evidence is collected in [report evidence](reports/final_report_evidence.md). | The final report, slides, and video are submitted separately. |
| Analytical reliability | Existing tests, SQL review, sample rules, coverage, and a controlled example support exploratory results. | The analysis does not control every confounder or establish causation. |
| SQL versus NoSQL comparison | Same 742 points, matching answers, shared sphere radius, and index plans were checked. A separate PostGIS run checked an indexed spatial alternative. | Timings describe this small local workload, not general database rankings. |
| Integrity, consistency, security, recovery | The isolated write tests, 53-check audit, constraints, validation, session checks, and documented rebuild path passed review. The rollback test also triggers a foreign-key failure and checks that its earlier insert disappears. | A failed station-summary refresh needs operator recovery; one local database account and plain admin password comparison remain within demo scope. |

### Refinement decisions

This table records the review of the comprehensive refinement proposal. The
status describes the repository after the coordinate restore work. An optional
item stays in the backlog until a measured need justifies it.

| Proposal area | Status | Evidence and decision |
|---|---|---|
| Offline coordinate restoration | Already implemented and sufficiently verified | Bundled snapshot, source checksums, fresh database rehearsal, and snapshot tests above. |
| Full Docker deployment of API and React | Optional enhancement | Compose starts both databases; the documented `npm start` starts Flask and React. Containers for the app add no required database evidence. |
| Relational schema and BCNF review | Already implemented and sufficiently verified | [ERDs](erds/normalisation_erd.md), model constraints, and source audit. |
| Materialized analytical views | Optional enhancement | Ordinary views and indexed queries serve current workloads; no measured need for refresh complexity. |
| MongoDB schema and spatial index review | Already implemented and sufficiently verified | [MongoDB model](erds/mongodb_schema.md), `2dsphere` checks, and proximity plan. |
| Station summary rebuild and recovery | Already implemented and sufficiently verified | Setup, imports, and exit CRUD rebuild it; the audit detects stale content. A failed rebuild is reported to Admin. |
| PostgreSQL transaction rollback | Already implemented and sufficiently verified | Repository writes use `session.begin()`; the isolated CRUD test now forces a foreign-key failure after an insert and verifies that both changes roll back. |
| Optimistic concurrency control | Optional enhancement | Current CRUD does not version records. Add only after a demonstrated lost-update risk and API design review. |
| MongoDB conditional version updates | Optional enhancement | Same decision as PostgreSQL concurrency control. |
| Separate database reader, writer, maintenance roles | Optional enhancement | The local scope permits one database account; services and routes enforce access. Role separation touches every connection. |
| Password hashing and rate limiting | Optional enhancement | The local-demo password comparison, signed session, and CSRF protection are documented. Public deployment is outside scope. |
| Administrative audit trail | Optional enhancement | Source reconciliation shows changes but does not attribute an actor. The rubric does not require an actor log. |
| Separate source and integrity audit modes | Optional enhancement | The 53-check audit combines source digests, import ledgers, indexes, and derived-summary checks. A valid Admin edit can cause a source mismatch, but a separate pass result needs defined integrity checks and tests before it can be trusted. The current source audit remains explicit. |
| Controlled Insights comparisons | Already implemented and sufficiently verified | Existing filters, sample rules, coverage, and the measured example in [report evidence](reports/final_report_evidence.md). |
| Multivariable regression | Optional enhancement | Existing Insights states its exploratory limits. A model needs a separate assumptions and interpretation review. |
| PostGIS comparison | High-value, low-risk enhancement, implemented | An opt-in script compares the same 742 points with a GiST spatial index; matching answers and a measured index scan are recorded below. The application schema and workflows are unchanged. |
| Query optimization and scalability experiments | Optional enhancement | Existing execution plans, index trials, and throughput measurements are recorded below. Expand after a measured bottleneck. |
| Failure recovery | Already implemented and sufficiently verified | Safe API errors, relational rollback, idempotent imports, summary rebuild, and source audit cover the local scope. |
| Tests and documentation | Already implemented and sufficiently verified | Backend, frontend, build, audit, user manual, and report evidence are recorded here. |
| Final report, slides, and video | Unmet assessment requirement | The repository has report-ready evidence, but no submitted final deliverables. The team must finish them. |

Run these commands from the repository root with the project environment
active. The default Python suite uses isolated SQLite fixtures. It skips tests
that require local PostgreSQL and MongoDB services.

```powershell
python -m pytest -q
python -m black --check --line-length 79 src
python -m flake8 src
python -m mypy src/hdbms
python -m hdbms.cli benchmark --runs 5 --throughput-seconds 5
git diff --check
cd frontend
npm test
npm run build
```

On 27 November 2026, the default suite passed 416 tests and skipped 26
integration tests. The React suite (Vitest 5.1.1) passed 136 tests. Black,
Flake8, mypy, the production build, and `git diff --check` also passed. Both
`npm audit` commands found no vulnerabilities. The read-only benchmark also
completed. The dated measurements in this document remain reference results,
because timings depend on the current computer load.

Run `python -m hdbms.cli audit` from the repository root when the local
databases contain the supplied source data. This command reads the databases
and source files. The [data-quality record](data_quality_audit.md) explains
its 53 checks and the current coordinate coverage.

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

On 27 November 2026, the read-only command above passed 22 integration tests
against the complete project databases. The database audit passed all 53
source, index, import-ledger, and coordinate checks.

## Requirements and regression coverage

| Requirement | Implementation and evidence |
|---|---|
| FR-01 to FR-05 | Explore search, filters, sale details, Compare, Trends, and Insights use joined SQL queries and aggregates. Trends adds each month's median change with a window function (`LAG() OVER (ORDER BY month)`) in the same query as the medians; an integration test checks every month against its medians. API and React tests cover navigation, ordering, pagination, missing property data, and summary values. |
| FR-06 to FR-09 | The Map shows HDB, school, MRT-exit, and hawker layers. Nearby, Compare, and Insights combine prices, property details, and geographical distances. Map, nearby, comparison, insights, and React tests cover scope and partial-data states. |
| FR-10 to FR-13 | PostgreSQL holds transactions, blocks, properties, and schools. MongoDB holds separate amenity documents. SQL joins, aggregates, constraints, and indexed geospatial queries support the workflows. The read-only views `block_address`, `sale_details`, and `school_profile` hold the block, sale, and school joins that searches, Compare, Trends, the map, Admin, imports, and the audit reuse. `test_views.py` checks them, and the read-only integration test `test_views_cover_every_base_row` checks that each keeps one row per block, sale, or school in PostgreSQL. Tests fail on any SQLAlchemy warning, and the application refuses to run a query that names a table it never joins, so a query cannot silently mix a view with a table. Schema, integration, and audit tests cover these rules. |
| FR-14 to FR-21 | Admin uses session login, CSRF protection, validation, and source-record CRUD. Isolated API, repository, rollback, import, and React tests cover authorized and rejected changes. |
| MI-01 to MI-04 | Each amenity feature is a MongoDB document with its source ID and GeoJSON Point. The audit checks the unique and `2dsphere` indexes; isolated tests check validation and CRUD. |
| MI-05 to MI-08 | Coordinate rows keep provenance and unresolved status. PostgreSQL measures school distances, and MongoDB measures amenity distances. Services combine results from both databases. Geocoding, proximity, and integration tests cover these paths. |
| MI-09 and MI-10 | The interface labels distances as geographical distances. MRT exits remain distinct documents. `station_summary` groups exits by station, and `$geoNear` measures a station from its nearest exit. API and integration tests cover the labels, counts, and distances. |
| NFR-01 to NFR-03 | React provides the local interface for search, comparison, analysis, maps, and administration. Pagination and database-side filtering support the complete datasets. React tests and the recorded accessibility review cover the main pages. |
| NFR-04 and NFR-05 | Flask sessions separate viewer and administrator access. Every administrator service call checks authorization. Viewer routes only read data. API, service, and integration tests cover rejected writes and session behavior. |
| NFR-06 and NFR-07 | PostgreSQL constraints, MongoDB validators, and shared application validation protect stored data. Relational writes use database transactions. Tests cover rejected values, conflicts, and rollback behavior. |
| NFR-08 to NFR-10 | Docker Compose runs both databases on a local computer. The README and user manual describe installation, configuration, startup, and the main workflows. Clean setup and import tests cover the documented commands. |
| NFR-11 to NFR-14 | Black, Flake8, mypy, dependency tests, and named package layers support maintainability. The repository includes the source datasets, application code, tests, README, and user manual. |
| AF-02 and AF-03 | Explore's **Best match** sort orders the filtered sales by their block's score, with a **Priorities** choice of four weightings. PostgreSQL aggregates historical block measures. PostgreSQL and MongoDB provide mapped place coordinates. The service calculates five relative component scores and weights them by the chosen priority. **Top matching blocks** shows the five best blocks with their medians, nearest distances and five component scores, and each block's cheapest sale comes first. Each card shows its relative match, with the five component scores on hover, or **No score**. The option is greyed out unless one to 2,000 blocks can be scored. API, service, repository, integration and React tests cover this workflow. |
| AF-05 | Insights compares fixed distance bands around a selected school, MRT station, or hawker centre. It calculates SQL medians and a block-level Pearson correlation, reports coordinate coverage, and states the minimum sample rule. API, service, SQL, integration, and React tests cover the analysis. |

AF-01 and AF-04 remain future work outside the final project scope. No base
requirement depends on them. AF-02, AF-03, and AF-05 add evidence beyond the
base requirements.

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
(21 November 2026, local Docker, median of five runs through
`AnalysisService`), one Explore results page took about 24 ms without
keywords, 140–240 ms for address searches such as `tampines` or
`yishun ring road`, and 450–540 ms for place-name searches such as
`Yishun Secondary School` or `Yishun MRT`. A search that matches nothing took
about 146 ms, because it first checks addresses and then place names. Map points for the same searches took 80–350 ms. These times are
acceptable for interactive use; an index or cache is not yet justified.

A `pg_trgm` trial measured this (November 2026, median of five
`EXPLAIN ANALYZE` runs, inside a transaction that was rolled back). GIN
trigram indexes on `street.street_name` and `hdb_block.blk_no` were not used:
the count for `yishun ring road` took 117 ms before and after, and `tampines`
110 ms before and 114 ms after. The searched text joins the block number,
street, town, flat type and flat model from three tables and is rebuilt for
every sale, so no single-table index matches it. The scan of the 240,807 sales
itself takes about 7 ms; the rest is building that text. The indexes were
therefore not kept.

Keyword searches now build each address once per block (13,358 blocks)
instead of once per sale, then keep the sales in the matching blocks. A word
can also name a flat type or flat model, so those two columns are still
matched for each sale. On 20 searches the results were identical before and
after, in the same order for every sort (21 November 2026, median of five
`EXPLAIN ANALYZE` runs of the count). The counts took 33–99 ms instead of
55–182 ms: `yishun ring road` 117 to 77 ms, `tampines` 111 to 55 ms, and
`406` 119 to 33 ms. Whole results pages gained less: `tampines` 351 to
140 ms, a search that matches nothing 307 to 146 ms, and `Yishun MRT` 632 to
538 ms, while `yishun ring road` stayed about 235 ms. Matching the flat words
against the distinct flat types and models instead was slower (94–370 ms),
because each word scanned the sales again, so it was not kept.

Three candidate B-tree indexes on `resale_transaction` were measured the same
way (November 2026, median of five `EXPLAIN ANALYZE` runs through the Explore
queries, before and after creating them in a rolled-back transaction):

| Query | Before | After | Index used |
|---|---:|---:|---|
| Result page, highest price first | 192.9 ms | 0.4 ms | `resale_price` |
| Result page, lowest price first | 197.1 ms | 0.5 ms | `resale_price` |
| Count, price at least $1.2M | 12.6 ms | 2.0 ms | `resale_price` |
| Count, floor area at least 150 m² | 11.9 ms | 2.9 ms | `floor_area_sqm` |
| One block's sales page | 0.2 ms | 0.2 ms | `(block_id, registration_month)` |
| Result page, newest first | 4.7 ms | 4.2 ms | none |

The `resale_price` and `floor_area_sqm` indexes are kept in
`src/hdbms/models/schema.py`, and `python -m hdbms.cli setup` adds them to an
existing database. A price sort no longer sorts every sale, because the index
already holds the order. The `(block_id, registration_month)` index was not
kept: the existing `block_id` index already narrows a block to a few dozen
sales, so sorting them costs nothing measurable.

The repeatable read-only benchmark uses Yishun four-room sales from January
2020 near Yishun MRT. On the 240,807-sale database (21 November 2026, five
runs after one warm-up), the median times were 7.3 ms for a filtered count,
14.5 ms for a result page, 11.3 ms for monthly trends, 17.1 ms for map blocks,
68.2 ms for amenity insights, and 0.9 ms for nearby hawker centres. The
PostgreSQL plan reports the scans used by Insights. The MongoDB plan reports
`GEO_NEAR_2DSPHERE`, 17 examined keys, and four examined documents. These are
local measurements, not response-time guarantees.

### SQL versus NoSQL

The benchmark also asks both databases the same proximity question on the
same data: which hawker centres and MRT exits lie within a radius of Yishun
MRT, nearest first, and how many are there. MongoDB answers from its
collections with `$geoNear` (nearest first) and `$geoWithin` with
`$centerSphere` (count), both using the `2dsphere` index. PostgreSQL answers
from a temporary table holding the same 742 points copied from MongoDB, with a
B-tree index on latitude and longitude. A bounding box lets that index narrow
the candidates before a haversine expression measures them. Both sides measure
on MongoDB's 6,378.1 km sphere, so the answers can be compared exactly. The
temporary table disappears when the benchmark's connection closes, so no
stored data changes. Each database queries the two collections separately.

| Question (21 November 2026, median of five) | Rows | Answers | MongoDB | PostgreSQL |
|---|---:|---|---:|---:|
| Nearest first within 1 km | 7 | identical | 2.2 ms | 2.6 ms |
| Count within 1 km | 7 | identical | 1.6 ms | 2.0 ms |
| Nearest first within 5 km | 38 | identical | 2.9 ms | 2.9 ms |
| Count within 5 km | 38 | identical | 1.8 ms | 2.3 ms |

"Identical" means the same source IDs in the same order and distances equal
to the millimetre (they differ by under a nanometre). The count plans show
both databases using their index: MongoDB `FETCH > IXSCAN` examined 10 keys
and 5 documents for the 1 km MRT-exit count, and PostgreSQL used a
`Bitmap Index Scan` under a `Bitmap Heap Scan`.

The times are close because the data is small and both queries are indexed.
This 21 November run is separate from the 28 November three-way run below;
the numbers should not be combined as one experiment.
The difference lies in the work each needs. MongoDB's `2dsphere` index
understands distance on a sphere, so one stage finds, measures and sorts the
points. Plain PostgreSQL has no spherical index without the PostGIS extension.
It needs a hand-written bounding box for its B-tree index and a haversine
expression for the exact distance, and it measures every candidate in the box.
On the other hand, PostgreSQL joins these distances to sales, blocks and
schools in one query (as Insights and keyword place searches do). MongoDB holds
no relational data, so the application combines its results with PostgreSQL's
in the service layer. The application uses each for that strength: MongoDB for
amenity proximity (MI-03) and PostgreSQL for school distances and price
analysis (MI-08, FR-12).

### Optional PostGIS comparison

On 28 November 2026, `scripts/benchmark_postgis.py` ran against a separate,
disposable PostGIS 3.5 / PostgreSQL 17 container, using the isolated MongoDB
and plain PostgreSQL databases from the integration rehearsal. It copied the
same 742 MongoDB amenity points into a temporary PostGIS table with a GiST
index on `geography(Point, 4326)`. `ST_DWithin` selects an indexed candidate
set; `ST_DistanceSphere` with the benchmark's 6,378,100 m radius applies the
exact distance limit and nearest ordering. Each database queried hawker
centres and MRT exits separately. The script stopped with an error if IDs,
nearest order, distances to 1 mm, or counts differed. All four cases agreed.
This is the primary comparative result because all three systems were measured
within the same experiment. PostgreSQL 17, MongoDB 7, and PostGIS 3.5 ran in
local Docker containers. Their CPU and memory limits were not fixed, and host
hardware specifications were not recorded for this run. Each timed case had
one warm-up followed by five measured runs; the table gives their medians.

| Question (median of five runs after warm-up) | Rows | MongoDB | Plain PostgreSQL | PostGIS |
|---|---:|---:|---:|---:|
| Nearest within 1 km | 7 | 3.27 ms | 4.25 ms | 1.80 ms |
| Count within 1 km | 7 | 2.03 ms | 3.42 ms | 1.89 ms |
| Nearest within 5 km | 38 | 5.77 ms | 7.35 ms | 3.23 ms |
| Count within 5 km | 38 | 3.27 ms | 4.41 ms | 2.88 ms |

The PostGIS 1 km MRT-exit count plan used a `Bitmap Index Scan` under a
`Bitmap Heap Scan`. These are local in-process measurements on only 742
points. The three engines were measured in a fixed order, and container
resources and cache state were not controlled. The results demonstrate that
PostGIS is a credible indexed spatial alternative; they do not establish a
general speed ranking or justify changing the application's databases.

The script is opt-in. Set `HDBMS_BENCHMARK_POSTGRES_URL`,
`HDBMS_BENCHMARK_MONGO_URL`, and `HDBMS_BENCHMARK_POSTGIS_URL` to the three
test databases, then run `python scripts/benchmark_postgis.py`. The PostGIS
URL must point to a separate database where the user may create the PostGIS
extension. The script creates temporary comparison tables and rolls back its
PostGIS transaction when finished. Do not point it at a production database.

### Stored station summary

`station_summary` is a MongoDB collection that stores one document per MRT
station: its name, its exits (source ID and exit code), and all their points
as one GeoJSON `MultiPoint` with a `2dsphere` index. One pipeline builds it
from `mrt_exits`: `$sort` by source ID, `$group` by station name, and `$out`.
`$out` replaces the whole collection at once, so a station whose last exit is
removed disappears, and readers never see a half-built summary. The refresh
rule rebuilds it after `setup`, after an MRT-exit import, and after every
administrator create, edit, or delete of an exit. The 190 stations take well
under a second to rebuild. `mrt_exits` stays the source record (MI-10).

The Nearby station list and the Insights and keyword place searches read the
summary. `$geoNear` on a `MultiPoint` measures to its nearest point, so a
station's distance is still that of its nearest exit. Before switching, 630
station rows around 60 places at 500 m, 1 km, and 2 km matched the previous
per-exit grouping exactly (largest difference 0.0 m). The audit rebuilds the
expected summary from the stored exits without `$group` and compares row
count, content, and the `2dsphere` index, so a stale summary fails the audit.

Like the two source collections, `station_summary` has a `$jsonSchema`
validator: a non-empty name, at least one exit with a positive source ID and
exit code, and a `MultiPoint` of two-number positions. `$out` keeps an existing
collection's validator when it rebuilds it, so the rules hold after every
refresh; the disposable-database admin test checks this. If an exit change is
saved but the rebuild fails, the change stands and Admin says the summary
could not be refreshed, with `setup` as the fix, instead of a general database
error.

### Throughput

The benchmark then runs concurrent workers for five seconds each. Every
worker repeats one request as soon as the last one finishes, so the result
shows how much work the databases complete at once, not only how fast one
request is. The workers call the database layer in-process with the
application's connection pool (no HTTP server). On 21 November 2026:

| Request | Workers | Requests/s | p50 | p95 |
|---|---:|---:|---:|---:|
| Explore results page (PostgreSQL) | 1 | 71.5 | 13.9 ms | 15.1 ms |
| Explore results page (PostgreSQL) | 4 | 196.6 | 19.0 ms | 28.9 ms |
| Explore results page (PostgreSQL) | 8 | 234.6 | 32.1 ms | 51.8 ms |
| Nearby hawker centres (MongoDB) | 1 | 956.4 | 1.0 ms | 1.5 ms |
| Nearby hawker centres (MongoDB) | 4 | 2,801.5 | 1.3 ms | 2.1 ms |
| Nearby hawker centres (MongoDB) | 8 | 2,998.5 | 2.5 ms | 4.4 ms |

Four workers nearly triple both throughputs, so both databases serve
requests in parallel. From four to eight workers, throughput grows by only
19% for PostgreSQL and 7% for MongoDB, while median times rise by 70–90%:
the local machine is near its limit, and further requests queue. Even at eight
workers, a p95 of 51.8 ms for Explore means approximately 95% of measured
requests completed within that time. The remaining 5% may have taken longer.

### Distance measures

The application's own school distances use the mean Earth radius
(6,371.0 km), and MongoDB's amenity distances use 6,378.1 km. The two differ
by 0.11%, about 1 m per kilometre. This is small beside the uncertainty of
a block's or school's mapped point, so the application leaves both as they
are.

The Insights bands are fixed at 500 m, 1 km, 2 km, and 5 km. A comparison
group needs 30 sales from five blocks. Fixed bands keep results comparable.
The minimum rule reduces weak comparisons but does not prove statistical
significance. Correlation uses one median price per m² for each block, so a
block with many sales does not control the result.

### Security

The application protects administrator changes, keeps user input out of
query text, and does not reveal database details in errors. Each measure
below names the code that does it and the test that checks it.

| Measure | Code | Test |
|---|---|---|
| Admin sign-in compares the username and password with `secrets.compare_digest`, which is built so that response times do not reveal how much of a guess was right. An empty configured password refuses every sign-in, so there is no default password. | `services/auth.py:15-21` | `test_login_session_and_csrf_are_per_browser` (`test_admin_api.py`) checks a wrong password. No test signs in with an empty configured password. |
| Every administrator service call checks the signed-in session first, also for requests that bypass the page (FR-18). | `services/administration.py` (`_check` calls `auth.require()`) | `test_unauthorised_writes_never_reach_database`, `test_logout_revokes_write_access` (`test_administration.py`); `test_viewer_service_cannot_write` (`test_integration.py`) |
| Every administrator write needs a CSRF token, a secret the page sends in the `X-CSRF-Token` header, so another website cannot make the change through the browser. | `api/admin.py:42` (`_csrf`) | `test_login_session_and_csrf_are_per_browser` |
| Only the administrator API has routes that change data; every viewer route is a `GET` route that only reads (NFR-05). | `api/*.py` | No test lists the routes; `test_unauthorised_writes_never_reach_database` checks that the service refuses writes without a session. |
| SQLAlchemy sends every value as a bound parameter, never as SQL text. Search words keep only letters, digits, and (in Explore) full stops, so a quote or `%` never reaches a query. | `database/queries.py`, `database/records.py`; `services/keywords.py` | `test_parse_ignores_apostrophes_and_punctuation` (`test_keyword_search.py`). No test sends a quote or `%` through to the database. |
| MongoDB name searches escape every letter of a search word before using it in a regular expression. | `database/locations.py:141-145` (`name_filter`, `re.escape`) | `test_mongodb_name_filter_matches_word_starts_and_apostrophes` (`test_keyword_search.py`) |
| Searches are limited to 100 characters and 8 terms, and a sale number too large for any record is refused. | `models/keywords.py:5-6`; `services/keywords.py` (`take_sale_ids`, `LARGEST_ID`) | `test_parse_limits_search_size`, `test_service_rejects_oversized_search_as_bad_request` (`test_keyword_search.py`); `test_a_sale_number_beyond_any_record_is_rejected` (`test_record_search.py`) |
| Database errors become `DatabaseUnavailable` or `RecordConflict`, and the API answers with a fixed message, never the driver's text. | `database/connections.py:46` (`translate_errors`); `api/__init__.py` error handlers | `test_postgresql_failure_has_safe_response` (`test_trends_api.py`), `test_safe_database_and_conflict_errors` (`test_admin_api.py`), `test_database_failure_has_no_sensitive_details` (`test_api.py`) |
| Layer rules stop the API and services from importing the database drivers (NFR-14). | — | `test_layer_dependencies` (`test_layers.py`) |
| PostgreSQL and MongoDB accept connections only from the local computer. | `compose.yaml:9` and `:23` (`127.0.0.1:5432`, `127.0.0.1:27017`) | — |
| The session cookie is signed with a secret key, and can be marked secure for HTTPS. | `HDBMS_FLASK_SECRET_KEY` and `HDBMS_COOKIE_SECURE` (see the README) | — |

**Limits.** This is a local demonstration with one administrator account
whose password is compared as plain text from `.env` (see "Users" in the
[requirements](requirements.md)). The application uses one database account
for every role; NFR-04 does not require separate accounts. The Flask and
Vite development servers are not built for public use, so do not expose them
to the internet.

Lighthouse 13.6.0 accessibility audits ran in mobile mode (November 2026,
headless Chrome) on Explore, the Map, a sale's details, Compare, Trends,
Insights, and Admin both signed out and signed in. The first run scored 100 on
every page except sale details (97): the "This sale" chart key's orange text
had a contrast ratio of 4.18 against white, below the 4.5 minimum. That orange
is now `#9e5a2f` (5.3 against white) wherever it is used as text, and every
page scores 100. A browser check at 375 px width found no horizontal scrolling
on any page, and Compare with two sales, with and without highlighting, had no
text below the contrast minimum.

The Map loads its MapLibre code only when opened. The build puts
`maplibre-gl` in its own file (about 1,050 kB, plus a 520 kB worker), separate
from the app's 7 kB map code, so a change to the app does not invalidate the
cached library. The library cannot be split further, so the warning threshold
is 1,100 kB; the app's own files stay under Vite's default 500 kB. The local
map and search workflows remain usable on the full dataset. On 27 November
2026, with Vite 8.3.8 and Vitest 5.1.1, both `npm audit` and
`npm audit --omit=dev` reported no vulnerabilities.
