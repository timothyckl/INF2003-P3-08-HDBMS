# HDBMS: Analysis of HDB Resale Prices and Neighbourhoods

Team P3-08

Timothy Chia Kai Lun, Pham Anh Bao Khang, Dalton Chng Cheng Hao,
Wong De Yong Edmund, and Ang Ben Rong

## Abstract

HDBMS is a database application for people who study Singapore HDB resale
records. It combines prices, property facts, time, location, and nearby
amenities in one interface. PostgreSQL stores structured sales, property, and
school data. MongoDB stores GeoJSON records for MRT exits and hawker centres.
The application supports guided search, filtering, comparison, trends, maps,
protected administration, and amenity-price analysis.

The project uses five official datasets and 240,807 resale transactions. Its
relational design progresses to BCNF under the supported dependencies. MongoDB
uses one document per GeoJSON feature and indexed geospatial queries. A source
audit passes 48 of 48 checks, and 99.98 percent of transactions have confirmed
coordinates. The final quality run passes 378 backend tests, 111 frontend
tests, and 18 read-only database integration tests.

The analysis shows different price patterns around different amenities. For
example, the nearest Admiralty MRT group recorded a 0.9 percent higher median
price per square metre than the farthest group. The nearest Admiralty Primary
School group recorded a 5.3 percent lower value. These results describe
historical associations. They do not show that distance caused the price
difference.

## 1. Background and objectives

Prospective HDB buyers often inspect prices, flat facts, and neighbourhood
amenities in separate sources. This makes a direct comparison slow and can
hide missing or inconsistent data. HDBMS combines these records through one
buyer-focused workflow.

The project asks:

> How are HDB resale prices associated with property characteristics, time,
> location, and access to neighbourhood amenities?

The application lets a viewer search historical transactions, compare selected
sales, inspect nearby amenities, review trends, and analyse price patterns
around one place. An administrator can maintain imported source records after
sign-in. All viewer functions remain available without an account.

The project has three technical objectives. First, it must use relational and
non-relational databases for meaningful functions. Second, it must preserve
source meaning and missing data. Third, it must remain responsive and clear on
the complete supplied datasets.

## 2. Datasets

The project uses five datasets from data.gov.sg. PostgreSQL stores three
structured datasets. MongoDB stores two GeoJSON datasets.

| Dataset | Database | Records | Main use |
|---|---|---:|---|
| HDB resale transactions | PostgreSQL | 240,807 | Prices, dates, flat facts, and trends |
| HDB property information | PostgreSQL | 13,357 | Block and property facts |
| General school information | PostgreSQL | 337 | School facts and locations |
| MRT station exits | MongoDB | 613 | Exit-level proximity queries |
| Hawker centres | MongoDB | 129 | Hawker proximity queries |

The resale source contains 318 duplicate occurrences after the first matching
row. The project preserves them because they are separate source records. It
generates `resale_id` because the supplied fields do not form a reliable
transaction key.

One sold block, `82 MACPHERSON LANE`, has no property-information row. Its 37
transactions remain searchable. Property details for those sales are labelled
unavailable. This design avoids deleting valid sales through an inner join.

The property source contains 13,357 unique block and street pairs. The school
source contains 337 schools at 335 locations. Two pairs of schools share an
address and postal code. The model stores these shared location facts once.

## 3. System architecture

[Insert Figure 1 from the figure guide: system architecture.](report_figures.md#figure-1-system-architecture)

The application uses four layers. React owns presentation, navigation, user
input, charts, and maps. Flask translates HTTP requests and responses.
Services own validation, authorization, preparation, and analysis rules.
Repositories own SQLAlchemy and PyMongo operations.

PostgreSQL stores transactions, blocks, properties, schools, and supplementary
coordinate mappings. MongoDB stores MRT exits and hawker centres. Services
call both repository types and combine their results. The design does not use
a cross-database foreign key or an SQL join to MongoDB.

This separation reduces coupling. React never reads a dataset file or database
connection. Database code does not depend on services or interface code. The
same service rules protect requests from the page and direct API calls.

## 4. Relational database design

The relational design starts with source-shaped relations and progresses from
1NF to 3NF. The final design also satisfies BCNF for the supported dependencies
in the supplied snapshot.

[Insert Figure 2 from the figure guide: final relational design.](report_figures.md#figure-2-final-relational-design)

The main normalisation decisions are:

- `school_location` stores a shared postal code and address once.
- Child tables store school contacts, leaders, and languages.
- `street` stores the contract-town relation once.
- `hdb_block` stores each block and street combination once.
- Property information remains optional for each block.
- Child rows store sold and rental dwelling counts.
- The application calculates total dwelling units from those child rows.

The model does not assume unsupported dependencies. One block contains two
different lease-commencement years in the resale source. Therefore,
`lease_commence_year` remains on each transaction. The school source also shows
that `dgp_code` does not determine `zone_code`, so they remain location facts.

The schema uses primary keys, foreign keys, unique constraints, not-null
constraints, and check constraints. These rules reject invalid prices, floor
areas, storey bounds, years, dwelling counts, and coordinates. Application
validation provides readable messages before the database constraint acts.

### 4.1 Views and advanced SQL

Three read-only views centralise repeated joins. `block_address` joins blocks,
streets, and optional town names. `sale_details` adds sale and optional property
facts. `school_profile` joins schools, locations, and optional coordinates.

The `sale_details` view contains a correlated scalar subquery for total
dwelling units. It also calculates price per square metre. PostgreSQL expands
the view at query time and removes parts that the calling query does not use.

The application demonstrates joins, outer joins, `EXISTS`, grouped aggregates,
scalar subqueries, table subqueries, medians, and correlation. PostgreSQL
calculates medians with `percentile_cont`. It calculates block-level Pearson
correlation with `corr`. These queries support Trends and Insights rather than
existing only as isolated database examples.

## 5. MongoDB design and integration

MongoDB contains separate `mrt_exits` and `hawker_centres` collections. Each
GeoJSON feature becomes one document. A document keeps the source identifier,
Point geometry, and relevant source properties.

[Insert Figure 3 from the figure guide: MongoDB document design.](report_figures.md#figure-3-mongodb-document-design)

GeoJSON coordinates use longitude before latitude. Both collections have a
unique source-identifier index and a `2dsphere` index on `geometry`. Proximity
queries start with `$geoNear` and return documents in distance order.

MRT exits remain separate documents. A station count groups exits by station
name. Distance to a station means distance to its nearest recorded exit. The
interface labels exit counts and station counts separately.

MongoDB supports place-name search, maps, sale details, comparison, and
Insights. It is not used only as file storage. The measured explain plan uses
`GEO_NEAR_2DSPHERE` and examines 17 index keys and four documents for the
benchmark query.

## 6. Application functions and interface

Explore provides guided search, autocomplete suggestions, examples, filters,
paging, and shareable URLs. A viewer can switch between list and map views.
Each sale card shows its month, address, price, flat type, floor area, and
price per square metre.

![Guided Explore interface](figures/explore.png)

Sale details combine transaction facts, optional property facts, other sales
at the block, and nearby amenities. Unresolved coordinates and unavailable
collections produce explicit status messages. A missing spatial result does
not remove the underlying transaction.

Compare accepts up to four sales. It keeps the selection in the browser tab
and preserves its order. The summary uses Sale 1 as the reference and shows
signed differences. Labels such as lowest price describe the records without
claiming that one home is better for every buyer.

![Comparison with signed differences](figures/compare.png)

The map combines PostgreSQL HDB and school coordinates with MongoDB MRT exits
and hawker centres. A radius control limits amenity markers near the displayed
blocks. Clusters keep dense areas readable.

![Four-layer map](figures/map.png)

Trends provides monthly and town summaries. It reports sale count, mean price,
median price, and mean price per square metre. The figures table keeps the
exact values behind the chart.

![Monthly resale trend](figures/trends.png)

Administration supports browse, read, create, update, and delete operations
for all five datasets. A signed session and CSRF token protect writes. Field
forms and JSON editing use the same validation rules as imports.

### 6.1 Responsive design and accessibility

The interface uses a consistent visual hierarchy. Green identifies primary
actions, navy supports headings, and amber marks active navigation and
analytical observations. Motion is short and respects
`prefers-reduced-motion`.

The mobile interface uses a menu drawer, collapsible filters, stacked forms,
and horizontal comparison regions. A 390 pixel browser test found no overflow
in the main content.

![Mobile Explore interface](figures/mobile.png)

The interface includes labels, landmarks, live status regions, keyboard
controls, visible focus, and combobox semantics. Lighthouse 13 scored Explore,
Trends, Insights, and Administration at 100 for accessibility and 100 for best
practices.

## 7. Amenity and price analysis

Insights groups mapped sales into four fixed geographical distance bands:
0 to 500 m, 500 m to 1 km, 1 to 2 km, and 2 to 5 km. A group needs at least 30
sales from five blocks before the interface marks it reliable.

Fixed bands support fair comparison between places. Median price per square
metre reduces the effect of extreme prices and different flat sizes. Pearson
correlation uses one median value for each block, so a busy block cannot
control the result.

![Admiralty MRT Station analysis](figures/insights.png)

The full Admiralty MRT Station result contains 35,163 sales within 5 km. All
four groups meet the reliability rule. The nearest group records S$4,819.82
per square metre, compared with S$4,776.79 in the farthest group. The nearest
value is 0.9 percent higher. The block-level correlation is 0.1230.

The Admiralty Primary School result contains 33,420 sales. The nearest median
is S$4,500.00 per square metre, compared with S$4,754.10 in the farthest group.
The nearest value is 5.3 percent lower. The correlation is 0.1343.

The Adam Road Food Centre result contains 23,226 sales. Two groups meet the
reliability rule. The nearest median is S$6,823.56 per square metre, compared
with S$6,666.67 in the farthest reliable group. The nearest value is 2.4
percent higher. The correlation is -0.1317.

These results do not show one universal proximity effect. Other flat,
neighbourhood, and time differences can influence the values. The analysis
does not prove statistical significance or cause.

The monthly trend contains 117 groups from January 2017 to September 2026.
The endpoint median increases from S$405,000 to S$640,000, or 58.0 percent.
This comparison does not adjust for changes in the mix of flats sold.

## 8. Data quality, testing, and performance

The read-only audit compares source counts, content digests, duplicates,
import ledgers, checksums, indexes, and coordinates. It passes 48 of 48 checks.
The database maps 240,770 of 240,807 transactions, or about 99.98 percent.

The coordinate records contain 13,351 matched HDB blocks, five ambiguous
blocks, and two missing coordinates. All 335 school locations have matched
coordinates. Unmapped sales remain available for non-spatial functions.

The project also records two corrections. The transaction correction restored
the missing 2022 records and raised the count from 214,087 to 240,807. The
geocoding correction reviewed ambiguous sold blocks against pinned evidence.
Focused regression tests protect both corrections.

| Quality evidence | Result |
|---|---:|
| Backend tests | 378 passed |
| Frontend tests | 111 passed |
| Safe database integration tests | 18 passed |
| Source and database audit | 48 of 48 passed |
| Black | 66 files passed |
| Flake8 and mypy | Passed |
| Production dependency audit | Zero vulnerabilities |

The live browser workflow covers guided search, comparison, map, Trends,
Insights, sale details, the administrator gate, and mobile layout. Write tests
use isolated or disposable databases. They do not change the imported project
database.

The repeatable benchmark uses Yishun four-room sales from January 2020 near
Yishun MRT. The table shows the median of five runs after one warm-up.

| Operation | Median time |
|---|---:|
| Filtered sale count | 13.5 ms |
| Filtered result page | 26.7 ms |
| Monthly trends | 21.7 ms |
| Matching map blocks | 37.4 ms |
| Amenity Insights | 138.0 ms |
| Nearby hawker centres | 1.9 ms |

The PostgreSQL Insights plan takes 166.5 ms on the local dataset. It uses
sequential, index, and bitmap scans where suitable. Keyword place searches
can take about 500 to 670 ms, but they remain usable in local interaction.

## 9. Security, limitations, and reflection

Viewer functions do not require an account. Changes require the configured
local administrator account. The service layer enforces the signed session,
CSRF token, and validation rules before every write. Database transactions
roll back failed changes.

The demonstration compares the administrator password as plain text by agreed
scope. This design is not suitable for a public service. A public deployment
requires password hashing, account management, HTTPS, and production servers.

The main analytical limits are:

- Straight-line distance is not walking distance or travel time.
- Association does not establish cause.
- Reliability rules do not prove statistical significance.
- The model does not control every property and neighbourhood difference.
- Seven HDB blocks do not have confirmed coordinates.
- One block lacks property information.
- Keyword search is slower than ordinary filtering.

The implementation favours explicit missing states over silent data removal.
This decision makes the interface more complex, but it protects the meaning
of the source. Fixed analysis rules also reduce user freedom, but they make
different place results easier to compare.

Future work can add measured search indexing, formal statistical models,
confidence intervals, preference-based recommendations, and routing data.
These features need new evidence and are not part of the completed scope.

## 10. Conclusion

HDBMS meets the required relational, non-relational, administration, analysis,
and interface functions. PostgreSQL supports structured joins, constraints,
views, medians, and correlation. MongoDB supports document validation and
indexed proximity queries.

The project contributes more than a database viewer. It provides a connected
decision journey from search to comparison and amenity-price analysis. It also
preserves missing data, reconciles source files, and states analytical limits.

The results show that amenity proximity does not have one simple relationship
with recorded HDB prices. Different places produce different patterns. The
application helps a user inspect those patterns without presenting them as
causal evidence.

## References

1. Housing and Development Board. Resale flat prices from January 2017 onward.
   data.gov.sg.
2. Housing and Development Board. HDB property information. data.gov.sg.
3. Ministry of Education. General information of schools. data.gov.sg.
4. Land Transport Authority. MRT station exits GeoJSON. data.gov.sg.
5. National Environment Agency. Hawker centres GeoJSON. data.gov.sg.
6. PostgreSQL Global Development Group. PostgreSQL 17 documentation.
7. MongoDB Inc. MongoDB 7 geospatial query documentation.

## Appendix A. Reproducibility

The [README](../README.md) contains setup and startup commands. The
[user manual](user_manual.md) explains every workflow. The
[verification record](verification.md) lists safe quality commands. The
[evidence pack](final_report_evidence.md) contains the exact facts behind this
draft.

## Appendix B. Team contributions

The group must replace this note with the actual final contributions before
submission. Use completed work and repository evidence, not the assignments
from the progress report. Include design, data, backend, frontend, testing,
documentation, presentation, and video work where applicable.
