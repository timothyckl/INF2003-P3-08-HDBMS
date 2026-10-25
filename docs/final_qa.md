# Milestone 2G verification

> This is the verification record before the missing 2022 data was found.
> The results below describe the earlier 214,087-sale snapshot. The
> [2022 correction](2022_transaction_correction.md) later brought the project
> database to 240,807 sales and passed 48/48 checks.

This checklist describes the local React + Flask application on the imported
project dataset. It records the checks used for the earlier migration review.
Streamlit was still present when those checks ran and was later removed.
The [user manual](user_manual.md) explains startup and use.
No unmet required function was found in the checks below. Data and toolchain
limits are stated after the checklist rather than repeated in each row.

## Functional requirements

| Requirement | Implementation | Verification |
|---|---|---|
| FR-01 | Explore and `/api/transactions` search past sales. | Browser search; `test_api.py`, `Explore.test.jsx`. |
| FR-02 | Transaction and optional property filters; 20 results per Explore page; URL state. | Browser filter, reload, pagination; `test_api.py`, `Explore.test.jsx`. |
| FR-03 | Ordered selection of one to four sales and Compare. | Browser four-sale view; `test_compare_api.py`, `Compare.test.jsx`. |
| FR-04 | Sale Detail shows sale, block, optional property, and nearby facts. | Browser detail; `test_api.py`, `SaleDetail.test.jsx`. |
| FR-05 | Monthly and town price charts and exact figures. | Browser chart; `test_trends_api.py`, `Trends.test.jsx`, read-only median check. |
| FR-06 | Interactive, clustered Explore map. | Browser desktop/mobile map; `ExploreMap.test.jsx`. |
| FR-07 | Matching or all-block map plus school, MRT-exit, hawker layers. | Browser scopes/layers; `test_map_api.py`; 47-check data audit. |
| FR-08 | Radius-based school and amenity details for a selected block. | Browser detail; `test_nearby_api.py`, read-only integration. |
| FR-09 | Compare shows price and property details beside proximity. | Browser Compare; `test_compare_api.py`, `Compare.test.jsx`. |
| FR-10 | PostgreSQL transaction, property, school, and coordinate tables. | `test_integration.py`, schema/constraint tests, source audit. |
| FR-11 | MongoDB MRT-exit and hawker-centre documents. | Source audit, indexed Mongo proximity and isolated CRUD tests. |
| FR-12 | Shared joined SQL queries feed search, details, map, and trends. | Query and API tests; grouped map and trend totals reconcile. |
| FR-13 | Joins, aggregates, constraints, correlated dwelling total, spatial indexes. | Query plan evidence in `verification.md`; integration and audit checks. |
| FR-14 | Admin creates source records in five datasets. | `test_admin_api.py`; isolated PostgreSQL and MongoDB writes. |
| FR-15 | Admin browses, searches, and reads source records. | `test_admin_api.py`, `Admin.test.jsx`, read-only five-dataset integration. |
| FR-16 | Admin updates source records. | `test_admin_api.py`; isolated PostgreSQL and MongoDB writes. |
| FR-17 | Admin deletes only after explicit confirmation. | `test_admin_api.py`, `Admin.test.jsx`; isolated writes. |
| FR-18 | Flask session plus service-layer administrator checks. | `test_admin_api.py`, `test_administration.py`, viewer-denial integration. |
| FR-19 | Source parsers validate imports and administrator changes. | `test_validation.py`, `test_imports.py`, 47-check audit. |
| FR-20 | Invalid changes fail without stored side effects. | API, rollback, and isolated CRUD tests. |
| FR-21 | Setup, validated five-source import, safe rerun, source audit. | `test_imports.py`, `test_audit.py`, 47/47 live audit checks. |

## MongoDB and coordinate integration

| Requirement | Implementation and verification |
|---|---|
| MI-01 | Two separate GeoJSON feature collections; import tests and audit. |
| MI-02 | Source IDs/properties and longitude-latitude Points retained; import and map API tests. |
| MI-03 | `2dsphere` indexes and distance-ordered Mongo queries; audit and integration plan evidence. |
| MI-04 | Source ID, required-field, and Point validation; invalid isolated CRUD tests. |
| MI-05 | Supplementary block and school coordinate tables with source/status; geocoding tests and audit. |
| MI-06 | Ambiguous/missing coordinates stay unresolved and sales searchable; map reconciliation below. |
| MI-07 | Services combine PostgreSQL sale/school facts with MongoDB amenities; nearby/Compare integration. |
| MI-08 | School records remain in PostgreSQL; coordinate coverage and proximity integration. |
| MI-09 | UI labels distances geographical, not walking; browser Detail/Compare and frontend tests. |
| MI-10 | Individual exits and distinct station counts; nearest station distance uses its nearest recorded exit; nearby tests and UI. |

## Nonfunctional requirements

| Requirement | Evidence or limit |
|---|---|
| NFR-01–02 | React pages provide Explore, Compare, Trends, Admin; browser desktop/mobile review. |
| NFR-03 | Full 214,087-sale dataset stays paginated; map clusters 13,328 mapped blocks; local timing below. |
| NFR-04–05 | Viewers can read but cannot write; session, CSRF, and service authorization tests. |
| NFR-06–07 | SQL constraints, source validation, atomic rollback, rejected-write tests. |
| NFR-08 | Docker, Flask, React, and fallback Streamlit run locally. |
| NFR-09–10 | README and user manual give setup, configuration, startup, and workflows. |
| NFR-11–12 | Black, Flake8, scoped mypy, frontend tests and build pass. |
| NFR-13 | Source, supplied datasets, README, and documentation are retained. |
| NFR-14 | Database repositories own queries; services own rules; Flask validates HTTP; React presents API data. |

## Map coverage reconciliation

The read-only source audit confirms 13,358 blocks and 214,087 transactions.
A separate read-only PostgreSQL query grouped all blocks by coordinate status
and counted their transactions through `resale_transaction.block_id`:

| Coordinate status | All blocks | Blocks with sales | Sales |
|---|---:|---:|---:|
| Matched | 13,328 | 9,713 | 213,433 |
| Ambiguous | 28 | 24 | 654 |
| Missing | 2 | 0 | 0 |

Thus matching scope correctly reports **9,713/9,737 blocks** and
**213,433/214,087 sales** mapped. All 24 sold unmapped blocks have ambiguous
geocoding; missing-coordinate blocks have no recorded sales. Four additional
ambiguous blocks have no sales. There are no orphan transaction-to-block
relationships, matched coordinate rows with null latitude/longitude, or
unresolved coordinate rows carrying coordinates. `Queries.map_blocks()` uses
the same joined filter rules as transaction search and groups sales in SQL;
the API excludes only rows without a confirmed coordinate. For example,
block 1615 (186 BOON LAY AVE) is ambiguous but its 91 sales remain available
through `/api/blocks/1615/sales` and Explore search. No coordinate or imported
record was changed.

## Browser, performance, and security findings

- Desktop and phone views were inspected for Explore, Detail, Compare, Map,
  Trends, and the Admin sign-in screen. No page-level horizontal overflow or
  browser console errors were observed. Four-sale Compare scrolls within its
  labelled comparison region on phones. Authenticated Admin CRUD was verified
  by automated UI tests and isolated API/database tests; it was not manually
  exercised in a browser against the imported project databases.
- At this milestone, the original Streamlit workflows remained present. React
  added persistent Explore URLs, ordered comparison selections, all-block map
  scope, and searchable Admin records. Later cleanup removed Streamlit.
- One local full-dataset measurement: matching map SQL 411 ms, API 614 ms,
  2,541,402 response bytes; all-block map SQL 402 ms, API 659 ms, 3,399,823
  response bytes. Browser clustering and zoom rendered without a visible stall.
  Times vary by machine and warm cache. The lazy map JavaScript chunk is
  1,056.73 kB minified (289.78 kB gzip); Vite emits a size warning, but the
  measured local experience does not justify a new viewport API or cache.
- `npm audit` reports three advisories in the development Vitest chain:
  `vitest` and `tinypool` (critical), `@vitest/mocker` (moderate).
  `npm audit --omit=dev` reports zero production dependency advisories.
  The audit suggests Vitest 5.0.5, a major upgrade. It was not applied without
  compatibility testing. Keep the development server local and plan a
  separately verified test-runner upgrade before using untrusted test inputs.
  Advisory details: [mock path access](https://github.com/advisories/GHSA-82fw-gwwq-j7x9),
  [mock registration](https://github.com/advisories/GHSA-qxg6-89mg-rqv8),
  [worker options](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3), and
  [run options](https://github.com/advisories/GHSA-85c8-ppgw-ccpr).

## Final checks

- Python: 287 passed, 24 opt-in integration tests skipped in the default run.
- React: 41 tests passed; production build succeeded with the map chunk warning.
- Read-only project integration: 18 passed. PostgreSQL write/rollback and
  schema checks: 2 passed against a disposable, separate PostgreSQL database,
  which was removed after the checks. MongoDB Admin CRUD: 2 passed against
  disposable databases. No temporary QA PostgreSQL database remains.
- Read-only source audit: 47/47 checks passed. Black, Flake8, `mypy src/hdbms`,
  and `git diff --check` passed.

Remaining limits are the data's 30 unresolved block locations, the large but
lazy map bundle, and the development-only dependency advisories. The app is
ready for a local presentation with Docker, Flask, and React running. This was
the readiness result for the earlier migration milestone; the current database
state is documented in the [2022 correction](2022_transaction_correction.md).
