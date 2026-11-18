# Presentation Plan

## Delivery target

The final video target is 8 minutes and 50 seconds. This leaves more than one
minute for transitions or a short delay. Do not let the submitted video exceed
10 minutes.

Every member must speak and show their name. Put the current speaker's name in
the lower-left corner. Keep the name clear of captions and application controls.

The proposed assignments follow the progress-report work areas. The group must
confirm the assignments against the final contribution record.

## Visual system

Use a 16:9 slide size. Use the application palette:

- Navy `#153d52` for headings
- Green `#067361` for database and application flows
- Amber `#e3a13b` for findings and active states
- Off-white `#edf3f1` for the background
- Dark ink `#102c35` for body text

Use one sans-serif font throughout the deck. Use at least 30 pt for headings
and 20 pt for body text. Limit each slide to one main claim and one main visual.

Use screenshots from [the figure guide](report_figures.md). Do not use source
code screenshots when a short SQL or JSON excerpt communicates the same fact.

## Slide plan

### Slide 1. Title and team

Time: 0:00 to 0:20

Proposed presenter: Timothy

Title: HDBMS: From HDB resale records to neighbourhood evidence

Show:

- Team P3-08
- All five names
- One clean Explore screenshot

Speaker note:

HDBMS combines historical HDB sales, property facts, schools, MRT exits, and
hawker centres. The application helps a user move from search to a supported
comparison of price, property, time, and neighbourhood.

### Slide 2. Problem, story, and question

Time: 0:20 to 1:00

Proposed presenter: Timothy

Title: One buyer journey across fragmented public data

Show a six-step path:

1. Search
2. Inspect
3. Compare
4. Map
5. Review trends
6. Analyse an amenity

Research question:

> How are HDB resale prices associated with property characteristics, time,
> location, and access to neighbourhood amenities?

Speaker note:

The application reports historical associations. It does not list homes for
sale, and it does not claim that an amenity caused a price difference.

### Slide 3. Datasets and architecture

Time: 1:00 to 1:50

Proposed presenter: Khang

Title: Five official datasets, two databases, one service layer

Show:

- 240,807 resale transactions
- 13,357 property rows
- 337 schools
- 613 MRT exits
- 129 hawker centres
- The system architecture diagram

Speaker note:

PostgreSQL stores structured transactions, property facts, schools, and
coordinate mappings. MongoDB stores one document per MRT-exit or hawker
GeoJSON feature. Services combine the repository results.

### Slide 4. Relational design and normalisation

Time: 1:50 to 2:45

Proposed presenter: Khang

Title: Preserve every sale without repeating each fact

Show the final ERD. Highlight:

- Shared school locations
- Normalised contact, leader, language, and dwelling rows
- Unique block and street identity
- Optional property information
- Generated transaction identity

Speaker note:

The source contains 318 duplicate occurrences and one sold block without
property information. The model preserves both cases. The final design
satisfies BCNF for the supported dependencies in this snapshot.

### Slide 5. Advanced PostgreSQL implementation

Time: 2:45 to 3:40

Proposed presenter: Dalton

Title: SQL techniques support the visible analysis

Show a compact mapping:

| Technique | User function |
|---|---|
| Outer joins | Keep sales without property rows |
| Three views | Reuse block, sale, and school joins |
| `percentile_cont` | Median price trends and bands |
| `corr` | Block-level distance correlation |
| Scalar subquery | Total dwelling units |
| Constraints | Reject invalid source changes |

Speaker note:

The advanced SQL is part of Explore, Trends, Compare, Admin, and Insights. It
is not a set of disconnected demonstration queries.

### Slide 6. Relational workflow demonstration

Time: 3:40 to 4:35

Proposed presenter: Dalton

Title: Search, filter, compare, and maintain structured records

Demonstrate:

1. Open Explore with the Yishun filter.
2. Show a card and its price per square metre.
3. Open one sale detail.
4. Show property facts and other sales at the block.
5. Show the Admin record browser without changing the project database.

Speaker note:

The administrator API applies session, CSRF, validation, constraints, and
transaction rollback. Write demonstrations use a disposable database copy.

### Slide 7. MongoDB design and geospatial queries

Time: 4:35 to 5:30

Proposed presenter: Edmund

Title: GeoJSON documents make proximity a database operation

Show:

- One MRT-exit document
- One hawker-centre document
- Unique source identifier index
- `2dsphere` geometry index
- `$geoNear` as the first pipeline stage
- `GEO_NEAR_2DSPHERE` plan evidence

Speaker note:

MRT exits stay distinct. A station count groups exits by name and uses the
nearest exit as the station distance. This avoids treating six exits as six
stations.

### Slide 8. Cross-database map and comparison

Time: 5:30 to 6:25

Proposed presenter: Edmund

Title: PostgreSQL facts and MongoDB amenities meet in one workflow

Demonstrate:

1. Search for Admiralty MRT Station.
2. Open the map.
3. Point out HDB, school, MRT-exit, and hawker layers.
4. Add two sales to comparison.
5. Show signed differences and the common nearby radius.

Speaker note:

The service layer retrieves structured facts and coordinates from PostgreSQL.
It retrieves nearby amenities from MongoDB and combines the results for the
interface.

### Slide 9. Amenity and price Insights

Time: 6:25 to 7:35

Proposed presenter: Ben

Title: Proximity does not produce one universal price pattern

Show the Admiralty MRT Station Insights screenshot. State:

- 35,163 included sales
- 99.98 percent map coverage
- Four reliable groups
- S$4,819.82 per square metre in the nearest group
- S$4,776.79 in the farthest group
- 0.9 percent observed difference
- 0.1230 block-level correlation

Then contrast the Admiralty Primary School result. Its nearest group records a
5.3 percent lower value than its farthest group.

Speaker note:

Fixed bands and minimum samples make the results comparable. They do not prove
significance or cause. Other flat and neighbourhood differences remain.

### Slide 10. Integrity, tests, and performance

Time: 7:35 to 8:15

Proposed presenter: Ben

Title: Evidence from source file to rendered workflow

Show:

- 48 of 48 audit checks passed
- 378 backend tests passed
- 111 frontend tests passed
- 18 safe integration tests passed
- 100 Lighthouse accessibility on four pages
- 26.7 ms median result page
- 138.0 ms median Insights query
- Zero production dependency vulnerabilities

Speaker note:

The audit compares source counts, content digests, ledgers, checksums, indexes,
and coordinates. It detects missing, extra, changed, or duplicated source facts.

### Slide 11. Limits and future work

Time: 8:15 to 8:40

Proposed presenter: Ben

Title: State the limits before the recommendation

Show:

- Straight-line distance is not travel time.
- Association is not cause.
- Seven HDB blocks lack confirmed coordinates.
- One sold block lacks property information.
- The local password design is not a public deployment design.

Future work can add controlled regression, formal statistical tests, routing,
measured search indexes, and production authentication.

### Slide 12. Conclusion

Time: 8:40 to 8:50

Proposed presenter: Timothy

Title: A database application that keeps its evidence visible

Closing statement:

HDBMS connects relational integrity, indexed geospatial data, and a clear buyer
workflow. It helps users inspect historical patterns while preserving missing
data and the limits of the analysis.

## Required comparison between SQL and NoSQL

The brief asks for a rigorous comparison. Use this table on Slide 7 or in the
speaker notes:

| Topic | PostgreSQL | MongoDB |
|---|---|---|
| Data shape | Structured relations | GeoJSON feature documents |
| Integrity | Foreign keys, unique and check constraints | Document validation and unique indexes |
| Main queries | Joins, aggregates, medians, and correlation | `$geoNear` proximity pipeline |
| Spatial source | Supplementary block and school coordinates | Native amenity Point geometry |
| User role | Price, property, school, and trend facts | MRT-exit and hawker proximity |
| Combination | Service layer | Service layer |

Do not claim that one database is universally better. Each database fits a
different data shape and part of the same workflow.

## Final slide review

Before recording, make sure that:

1. Every speaker name appears while that member speaks.
2. Every number matches `final_report_evidence.md`.
3. All screenshots use the final green and navy interface.
4. The presentation follows the required order.
5. The video remains below 10 minutes.
6. No slide claims that proximity caused a price change.
7. The SQL and NoSQL comparison is visible, not only spoken.
8. The conclusion states a result and its implication.
