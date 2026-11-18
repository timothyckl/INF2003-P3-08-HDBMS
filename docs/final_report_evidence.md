# Final Report Evidence Pack

## Purpose

This file is the source of truth for the final report, presentation, and video.
Use the verified facts in this file. Do not infer facts from screenshots or
the historical progress report.

The completed application uses React and Vite. The progress report described
Streamlit because it recorded an earlier plan. The final report must describe
the completed React application and can state that the interface changed
during implementation.

## Submission rules

The project brief sets these limits:

- The final report can contain at most 10 pages in Calibri Body at 12 pt.
- The cover page, references, and appendix do not count toward the page limit.
- The presentation video can contain at most 10 minutes at normal speed.
- Every team member must present and show their name.
- The presentation order is background, relational database, NoSQL database,
  demonstration, and optional performance analysis.
- The source package must include the data, source code, and user manual.

Source: [project description](briefs/INF2003_project_description.pdf).

## Rubric target

The rubric gives 10 percent to the proposal, 25 percent to the presentation,
25 percent to the final report, and 40 percent to implementation quality.

The highest implementation band requires an interesting, accurate, and useful
application. It also requires sufficient data, significant work in both
databases, complete modules, and excellent code quality.

Extra credit covers innovative analysis, advanced database techniques, and
advanced user interfaces. The report must show why each technique serves the
buyer workflow. A list of technology names is not enough.

Source: [assessment rubric](briefs/Rubrics.md).

## Project story

Prospective HDB buyers often inspect price records, property facts, and nearby
amenities in separate sources. HDBMS combines these records in one local
application. It helps a user move from a broad search to an evidence-based
comparison.

The user journey is:

1. Search historical resale transactions.
2. Filter the records by price, time, flat, lease, and property attributes.
3. Inspect a sale and its nearby schools, MRT exits, and hawker centres.
4. Select up to four sales and compare their differences.
5. Review price trends across time or towns.
6. Test how recorded prices differ across distance bands around one amenity.

The central question is:

> How are HDB resale prices associated with property characteristics, time,
> location, and access to neighbourhood amenities?

The application reports associations in historical records. It does not claim
that an amenity caused a price difference. It does not list homes for sale.

## Why the project is distinctive

An HDB dashboard is not a new idea by itself. The project becomes distinctive
through its combined workflow and evidence controls:

- It combines five official datasets through two database systems.
- It retains unmatched and unresolved records instead of hiding them.
- It distinguishes MRT exits from MRT stations.
- It uses indexed geospatial queries for real user workflows.
- It compares price per square metre across fixed distance bands.
- It limits the effect of busy blocks through block-level correlation.
- It audits every imported source against the database.
- It documents two source and coordinate corrections with regression tests.

## Data sources

All five source datasets came from data.gov.sg.

| Database | Dataset | Source rows or documents | Use |
|---|---|---:|---|
| PostgreSQL | HDB resale transactions | 240,807 | Prices, dates, flat facts, and trends |
| PostgreSQL | HDB property information | 13,357 | Block and property facts |
| PostgreSQL | General school information | 337 | School facts and locations |
| MongoDB | MRT station exits GeoJSON | 613 | Exit-level proximity queries |
| MongoDB | Hawker centres GeoJSON | 129 | Hawker proximity queries |

The resale file contains 318 duplicate occurrences beyond the first matching
row. The application preserves them because they are source records. It uses a
generated `resale_id` because the supplied columns do not form a reliable key.

One sold block, `82 MACPHERSON LANE`, has no matching property-information
row. Its 37 transactions remain searchable. The interface labels the missing
property information instead of dropping the sales.

Source: [normalisation evidence](erds/normalisation_erd.md) and
[data-quality audit](data_quality_audit.md).

## System architecture

The system has four application layers:

1. React owns presentation, navigation, forms, charts, and maps.
2. Flask endpoints translate HTTP requests and responses.
3. Services own validation, authorization, preparation, and analysis rules.
4. Repositories own SQLAlchemy and PyMongo operations.

PostgreSQL stores structured transactions, blocks, properties, and schools.
MongoDB stores MRT exits and hawker centres as GeoJSON documents. Services
combine results from both databases. There is no cross-database foreign key
and no SQL join to MongoDB.

This separation supports requirement NFR-14. React never reads a database or
dataset file. The repository layer does not depend on services or React.

## Relational database design

The relational design progresses from 1NF to 3NF and BCNF. The final 3NF
design also satisfies the supported BCNF dependencies for this data snapshot.

Important design decisions include:

- `school_location` stores a shared postal-code and address fact once.
- Contact, leader, language, and dwelling-stock groups have child tables.
- `street` stores each street and contract-town relation once.
- `hdb_block` stores each `(street_id, blk_no)` pair once.
- Property information is optional for a block.
- `lease_commence_year` stays on each transaction because one block has two
  conflicting source values.
- Total dwelling units are calculated from dwelling-stock rows.

The database uses primary keys, foreign keys, unique constraints, not-null
constraints, and check constraints. Examples include positive prices and
areas, valid storey bounds, valid years, and valid coordinate ranges.

Source: [normalisation evidence](erds/normalisation_erd.md) and
`src/hdbms/models/schema.py`.

## Advanced PostgreSQL work

Three read-only views remove repeated join definitions:

- `block_address` joins blocks, streets, and town names.
- `sale_details` joins sale, address, and optional property facts.
- `school_profile` joins schools, locations, and optional coordinates.

`sale_details` includes a correlated scalar subquery for total dwelling units.
It also calculates price per square metre. PostgreSQL expands the view and
removes joins that a query does not use.

The query layer demonstrates:

- Inner and outer joins
- `EXISTS` queries
- Aggregate queries and grouped summaries
- Scalar and table subqueries
- `percentile_cont` for SQL medians
- `corr` for Pearson correlation
- Reusable views
- Composite and selective indexes
- Query-plan inspection

The application keeps missing property facts through outer joins. This choice
supports FR-04 and prevents a clean inner join from deleting valid sales.

Source: `src/hdbms/database/queries.py`,
`src/hdbms/models/schema.py`, and
[application verification](verification.md).

## MongoDB design

MongoDB contains separate `mrt_exits` and `hawker_centres` collections. Each
source GeoJSON feature becomes one document. The application does not store a
whole FeatureCollection as one document.

Each document keeps:

- The source identifier
- GeoJSON Point geometry
- Longitude before latitude
- The source name and address fields
- The station exit code or hawker stall count when available

Both collections have a unique source-identifier index and a `2dsphere` index
on `geometry`. The proximity pipeline starts with `$geoNear`. It returns
documents in distance order.

MRT exits remain separate records. Station counts group exits by station name.
The distance to a station means the distance to its nearest recorded exit.

The measured MongoDB plan reports `GEO_NEAR_2DSPHERE`. It examined 17 index
keys and four documents for the benchmark query.

Source: [requirements](requirements.md),
`src/hdbms/database/locations.py`, and
[application verification](verification.md).

## Cross-database workflow

The base workflow starts with one resale transaction. PostgreSQL returns its
block, property details, sale history, school coordinates, and price facts.
MongoDB returns nearby MRT exits and hawker centres. The service layer combines
the results and labels partial data.

The same pattern supports:

- Sale details
- The interactive map
- Side-by-side comparison
- Place-name search
- Amenity and price Insights

MongoDB therefore supports required user functions. It is not only used as
file storage.

## Main interface functions

Explore provides guided search, autocomplete suggestions, example searches,
filters, paging, list and map views, and shareable URLs. Sale cards show price,
price per square metre, flat facts, and comparison actions.

Compare accepts two to four sales. Its summary uses Sale 1 as the reference.
It shows signed differences and labels the lowest or highest values where the
label is factual. It does not label a price or distance as universally better.

Trends groups records by month or town. It shows sale counts, mean and median
prices, mean price per square metre, a chart, and a figures table.

Insights accepts a school, MRT station, or hawker centre. It reports coverage,
distance groups, medians, reliability, and block-level correlation. Its main
sentence explains the observed nearest-to-farthest difference.

Administration supports browse, read, create, update, and delete operations
for all five datasets. The interface includes search, paging, transaction
filters, sorting, field forms, and synchronized JSON editing.

## Responsive design and accessibility

The interface uses a consistent green, navy, white, and amber palette. Large
headings, summary strips, panels, status colors, and spacing form a visible
hierarchy. Motion is short and respects `prefers-reduced-motion`.

The mobile interface uses a menu drawer, collapsible filters, stacked forms,
and horizontal comparison areas. A live 390 px browser test found no overflow
in the main content after the final responsive correction.

The interface uses labels, landmarks, live status regions, keyboard controls,
combobox semantics, focus indicators, and accessible chart layers. Lighthouse
13 scored Explore, Trends, Insights, and Administration at 100 for
accessibility and 100 for best practices on 19 November 2026.

## Insights method

Insights uses four fixed geographical distance bands:

1. 0 to 500 m
2. 500 m to 1 km
3. 1 to 2 km
4. 2 to 5 km

A group is reliable when it contains at least 30 sales from five HDB blocks.
Fixed bands prevent a user from changing boundaries to favour a result.

The main comparison uses median price per square metre. The median reduces the
effect of extreme prices and different flat sizes. Pearson correlation uses
one median value for each block. A block with many sales cannot dominate the
calculation.

The method does not control every property and location difference. The
result is descriptive. It does not prove statistical significance or cause.

## Verified analytical findings

The full monthly series contains 117 groups from January 2017 to September
2026. The median recorded resale price increased from S$405,000 to S$640,000.
This is a 58.0 percent increase across the displayed endpoints. The finding
does not adjust for changes in the mix of flats sold.

The unfiltered Admiralty MRT Station result contains 35,163 sales within 5 km.
All four groups meet the reliability rule. The nearest group has a median
price of S$4,819.82 per square metre. The farthest group has S$4,776.79. The
nearest value is 0.9 percent higher. The block-level correlation is 0.1230.

The Admiralty Primary School result contains 33,420 sales within 5 km. All
four groups are reliable. The nearest value is S$4,500.00 per square metre.
The farthest value is S$4,754.10. The nearest value is 5.3 percent lower. The
block-level correlation is 0.1343.

The Adam Road Food Centre result contains 23,226 sales within 5 km. Two groups
meet the reliability rule. The nearest value is S$6,823.56 per square metre.
The farthest reliable value is S$6,666.67. The nearest value is 2.4 percent
higher. The block-level correlation is -0.1317.

These examples show why the application must not claim that proximity always
raises or lowers price. Different places produce different observed patterns.

## Data quality and coordinate coverage

The source audit passes 48 of 48 checks. It compares counts, content digests,
duplicate preservation, import ledgers, checksums, indexes, and coordinates.

The current coordinate status is:

- 13,351 matched HDB blocks
- Five ambiguous HDB blocks
- Two missing HDB block coordinates
- 335 matched school locations
- 240,770 mapped transactions out of 240,807
- 37 transactions without a confirmed map position

Mapped transactions represent about 99.98 percent of all sales. Unmapped
sales remain available for non-spatial search and analysis.

The 2022 correction restored one missing year and increased the transaction
count from 214,087 to 240,807. The coordinate correction reviewed ambiguous
sold blocks against pinned evidence. Both corrections have focused regression
tests and recovery records.

Sources: [data-quality audit](data_quality_audit.md),
[2022 transaction correction](2022_transaction_correction.md), and
[HDB geocoding correction](hdb_geocoding_correction.md).

## Security and integrity

Viewer functions require no account. Changes require the configured local
administrator account. The browser receives a signed session and CSRF token.
The service layer enforces authorization before every write, including calls
that bypass the page.

Imports and administrator writes use the same validation rules. A failed
validation does not change a record. Repository transactions roll back failed
writes. Database constraints provide a second integrity layer.

The local demonstration uses a plain password comparison by project scope.
The report must not present this design as suitable for a public deployment.
Password hashing and account management are stated future improvements.

## Testing evidence

The final quality commands on 19 November 2026 produced:

- 378 backend tests passed
- 22 opt-in integration tests skipped by default
- 111 frontend tests passed
- 18 safe read-only integration tests passed on the full databases
- 48 of 48 data-audit checks passed
- Black passed on 66 files
- Flake8 passed
- mypy passed on 40 source files
- The Vite production build passed
- `git diff --check` passed
- The production dependency audit reported zero vulnerabilities

The default backend tests use isolated SQLite fixtures, repository fakes, and
service mocks where appropriate. The integration suite covers PostgreSQL,
MongoDB, combined reads, indexes, audits, and API contracts. Write-producing
integration tests must use disposable databases.

The live browser workflow also confirmed Explore, guided place search,
Compare, Map, Trends, Insights, sale details, the Admin gate, and a 390 px
mobile viewport.

## Performance evidence

The read-only benchmark uses Yishun four-room sales from January 2020 near
Yishun MRT. It runs once for warm-up and then records five runs.

The 19 November 2026 medians are:

| Operation | Median |
|---|---:|
| Filtered sale count | 13.5 ms |
| Filtered result page | 26.7 ms |
| Monthly price trends | 21.7 ms |
| Matching map blocks | 37.4 ms |
| Amenity price Insights | 138.0 ms |
| Nearby hawker centres | 1.9 ms |

The PostgreSQL Insights plan took 166.5 ms. It used sequential, index, and
bitmap scans where suitable. The MongoDB query used `GEO_NEAR_2DSPHERE`.

Keyword searches read a combined address expression. Earlier representative
place-name searches took about 500 to 670 ms. This remains interactive for the
local dataset. An index or cache is not justified by the measured workload.

## Known limits

The report must state these limits:

- Historical association does not establish causation.
- Straight-line distance is not walking distance or travel time.
- Fixed distance bands do not prove statistical significance.
- The analysis does not control every property and neighbourhood difference.
- Five HDB blocks remain ambiguous and two lack coordinates.
- One block lacks property information.
- Keyword search is slower than ordinary filtered search.
- MapLibre produces a production chunk above Vite's 500 kB warning level.
- Five high advisories remain in local development tools through `picomatch`.
- The production dependency audit reports no vulnerabilities.
- The local password design is not suitable for a public service.

## Future work

Future work can include:

- PostgreSQL full-text or trigram indexing after a measured need
- A controlled regression model for price analysis
- Confidence intervals and formal statistical tests
- Preference-based recommendations
- Walking distance or travel time from a routing source
- Password hashing and managed administrator accounts
- A deployment design with HTTPS and production servers

These ideas are outside the completed base scope. The final report must not
describe them as implemented.

## Requirements traceability

| Requirement group | Evidence |
|---|---|
| FR-01 to FR-05 | Explore, sale details, Compare, Trends, and joined SQL queries |
| FR-06 to FR-09 | Interactive map, four layers, distances, and combined comparisons |
| FR-10 to FR-13 | PostgreSQL, MongoDB, views, joins, aggregates, constraints, and geospatial indexes |
| FR-14 to FR-21 | Protected CRUD, validation, rollback, setup, and five-dataset import |
| MI-01 to MI-04 | Separate amenity documents, source fields, validation, and `2dsphere` indexes |
| MI-05 to MI-10 | Coordinate provenance, unresolved states, service combination, and station grouping |
| NFR-01 to NFR-14 | React interface, authorization, integrity, local setup, quality, and layer separation |
| AF-05 | Fixed distance bands, SQL medians, coverage, and block-level correlation |

Source: [requirements](requirements.md) and
[application verification](verification.md).

## Evidence for extra credit

The extra-credit case rests on connected work, not feature count:

- Advanced SQL includes views, subqueries, medians, correlation, aggregates,
  constraints, and query-plan analysis.
- Advanced NoSQL includes per-feature documents, `2dsphere` indexes,
  `$geoNear`, validation, and explain-plan evidence.
- Data analytics includes reliable distance groups and block-level
  correlation with explicit limits.
- The interface includes guided search, charts, comparison differences,
  responsive maps, accessible controls, and restrained motion.
- The audit and correction records provide reproducibility and integrity.

## Recommended report figures

Use no more than the figures needed to prove the design:

1. Final system architecture
2. Final relational ERD
3. MongoDB document and `2dsphere` index example
4. Explore search and filter interface
5. Compare summary with signed differences
6. Interactive map with the four data layers
7. Trends chart
8. Insights result with distance groups
9. PostgreSQL and MongoDB plan evidence
10. Test, audit, and benchmark summary

Each caption must state what the figure proves. A caption such as
"Application screenshot" does not provide evidence.

## Claims that must remain exact

Do not change these statements during report generation:

- The data contains historical transactions, not current listings.
- Distances are geographical straight-line distances.
- The analysis reports association, not cause.
- The completed frontend uses React and Vite, not Streamlit.
- PostgreSQL stores sales, properties, and schools.
- MongoDB stores MRT exits and hawker centres.
- The final source audit passes 48 of 48 checks.
- The final default suites pass 378 backend and 111 frontend tests.
- The application implements AF-05. AF-01 to AF-04 are future work.

## Source map

Use these files when more detail is required:

- [README](../README.md): Setup, architecture, API, and development commands
- [Requirements](requirements.md): FR, MI, AF, and NFR definitions
- [Verification](verification.md): Tests, plans, performance, and limits
- [User manual](user_manual.md): Complete workflows and interface behavior
- [Normalisation ERD](erds/normalisation_erd.md): Dependencies and final schema
- [Unnormalised ERD](erds/unnormalised_erd.md): Source structures
- [Data-quality audit](data_quality_audit.md): Counts and reconciliation
- [Transaction correction](2022_transaction_correction.md): Restored 2022 data
- [Geocoding correction](hdb_geocoding_correction.md): Coordinate evidence
- [Project brief](briefs/INF2003_project_description.pdf): Submission rules
- [Rubric](briefs/Rubrics.md): Assessment criteria and extra credit
