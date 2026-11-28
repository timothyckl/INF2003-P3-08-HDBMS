# Final report evidence and presentation notes

This file collects verified facts for the final report. It is not a submitted
report. The [project brief](../briefs/INF2003_project_description.pdf) limits
the report body to ten pages and the video to ten minutes. Use the final
report template from XSite.

## Application and database design

HDBMS helps a buyer inspect recorded resale prices, property details, and
nearby amenities. PostgreSQL stores transactions, HDB blocks, property
information, and schools. MongoDB stores one document for each hawker centre
and MRT exit. The service layer combines the results. It does not use a
cross-database join or foreign key.

The initial proposal used Streamlit. The delivered interface uses React with
Vite and calls a Flask API. PostgreSQL and MongoDB remain the planned data
stores; React does not connect to either database directly.

The [relational design](../erds/normalisation_erd.md) documents the move from
the source files to BCNF relations. Each resale event has a generated key
because the source contains 318 duplicate occurrences. A block can lack a
property row, so the sale query keeps it through an outer join. PostgreSQL
enforces keys, foreign keys, uniqueness, and domain checks. Read-only views
reuse joins for sales, block addresses, and schools. Price trends use medians
and a window function for the change from the prior month.

The [MongoDB model](../erds/mongodb_schema.md) keeps source GeoJSON features
as separate documents. Each amenity collection has a unique source ID and a
`2dsphere` geometry index. A stored station summary groups exits by station
name. Its `MultiPoint` geometry measures distance to the nearest exit. The
source exits remain distinct records. The summary rebuilds after exit imports
and administrator changes.

MongoDB also calculates fixed accessibility counts for mapped HDB blocks.
Separate two-stage pipelines run on `station_summary` and `hawker_centres`:
`$geoNear` uses each `2dsphere` index to select places within 2 km, then
`$group` sums conditions for distances of at most 500 m, 1 km, and 2 km.
The counts are cumulative and use unrounded geographical distances. The
station summary makes each MRT station count once even when several exits are
nearby. Sale Detail and Compare show the fixed counts separately from the
user-selected Nearby radius. Schools remain in PostgreSQL and are labelled
separately. Empty results are zero; missing block coordinates and MongoDB
failures are unavailable. The API also returns mutually exclusive bands
derived from adjacent cumulative counts.
The [Sale Detail light](../screenshots/accessibility-sale-light.jpg),
[Sale Detail dark](../screenshots/accessibility-sale-dark.jpg), and
[Compare](../screenshots/accessibility-compare-light.jpg) screenshots show
the measured counts in the running application.
An isolated clone of this implementation imported the supplied datasets into
empty PostgreSQL and MongoDB containers without OneMap, restored the bundled
coordinates, passed the 53/53 audit, and returned accessibility data from
Nearby and Compare. See the [verification record](../verification.md).
At application revision `3d6210a`, all 27 opt-in integration cases passed
against isolated databases. A separate Admin API check confirmed that
creating, moving, and removing MRT exits refreshed the station summary and
changed the new counts as expected; two exits of one station still counted
once. The clean source archive was unpacked and repeated setup, import,
coordinate restore, the 53/53 audit, and Nearby and Compare API requests in
empty databases. The Compare screenshot was retaken without the pointer over
the table.

## Data, integrity, and installation

The five supplied datasets contain 240,807 resale transactions, 13,357
property records, 337 schools, 129 hawker centres, and 613 MRT exits. The
[source audit](../data_quality_audit.md) passed 53 of 53 checks on 28 November
2026. It compares source facts with database facts and checks required indexes.
An administrator edit can cause a source mismatch without implying database
corruption.
This is source reconciliation, not a complete proof of internal database
integrity. Constraints and validators provide separate checks on stored data.

A bundled coordinate snapshot restores 13,693 location rows after a fresh
import. It includes five ambiguous and two missing block points. The snapshot
matches records by block number and street or by school postal code and
address. It checks the three relational source-file hashes before one
transaction inserts missing rows. It refuses conflicting existing points.
Restoration accepts LF or CRLF variants of the same CSV content, including
the GitHub ZIP files; import ledgers still record exact source bytes.
On 28 November 2026, separate empty PostgreSQL and MongoDB pairs verified a
fresh Git checkout and a GitHub-generated ZIP. Each imported all five sources,
restored 13,693 coordinates (zero on repeat), returned HTTP 200 for Map,
Nearby, Best Match, and Insights, and passed 53/53 source audit checks. The
checkout also passed all 26 opt-in integration tests. See the
[verification record](../verification.md) for the environment and results.
On a disposable fresh database with no OneMap key, a second restore inserted
zero rows and the audit passed. The map returned 13,351 HDB blocks, 337
schools, 613 exits, and 129 hawker centres. Nearby, Best Match, and Insights
also returned successful API responses. The map base tiles still need an
internet connection.

## Insights example and limits

Insights places sales in distance bands of 0–500 m, 500 m–1 km, 1–2 km,
and 2–5 km. Each reported comparison band needs at least 30 sales from five
blocks. The SQL query calculates median price per square metre in each band.
It also calculates correlation from one median per block, so a block with
many sales does not dominate that calculation. It reports unmapped sales.

For Yishun MRT station, the unfiltered 0–500 m band had 1,924 sales from
93 blocks. Its median was S$4,704.59 per m². The 2–5 km band had 17,159
sales from 611 blocks and a median of S$4,805.97 per m². The block-level
correlation was -0.146. With Yishun, four-room, and January 2020 onward
filters, the 0–500 m band had 485 sales from 82 blocks and a median of
S$5,187.50 per m². The 1–2 km band had 3,375 sales from 261 blocks and a
median of S$5,430.11 per m². The block-level correlation was 0.176.
The controlled 2–5 km band had no sales. These are associations in recorded
transactions. They do not show that distance caused a price difference.
Unmeasured differences between flats and locations can affect the result.

## SQL and NoSQL comparison

The read-only benchmark copies the same 742 amenity points from MongoDB to a
temporary PostgreSQL table. MongoDB uses a `2dsphere` index. PostgreSQL uses
a B-tree index, a bounding box, and a Haversine distance expression. Both
use the same sphere radius. The benchmark checks source IDs, order, counts,
and distances before comparing time. The temporary SQL table disappears when
its connection closes.

On the fresh database, five measured runs followed one warm-up on 28 November
2026. At 1 km, both systems returned the same seven points and count. At
5 km, both returned the same 38. Median nearest-query times were 4.6 ms and
5.0 ms for MongoDB, compared with 6.6 ms at both radii for PostgreSQL.
The count plans used indexes in both systems. These numbers describe this
local workload and the selected configurations. Those two-way numbers came
from a separate fresh-install run and should not be combined with the primary
three-way comparison below.

The three-way run used the same 742 points and the same four questions. A
separate PostGIS 3.5 / PostgreSQL 17 container held a temporary table with a
GiST geography index; MongoDB 7 used its `2dsphere` index and plain
PostgreSQL 17 used a B-tree bounding box. All three returned matching IDs,
counts, order, and distances to 1 mm. Times are medians of five runs after
one warm-up per case, measured in a fixed database order.

| Question | Rows | MongoDB | Plain PostgreSQL | PostGIS |
|---|---:|---:|---:|---:|
| Nearest within 1 km | 7 | 3.27 ms | 4.25 ms | 1.80 ms |
| Count within 1 km | 7 | 2.03 ms | 3.42 ms | 1.89 ms |
| Nearest within 5 km | 38 | 5.77 ms | 7.35 ms | 3.23 ms |
| Count within 5 km | 38 | 3.27 ms | 4.41 ms | 2.88 ms |

The dataset is small. Container CPU and memory limits, cache state, and host
hardware specifications were not recorded or controlled for this run. These
times do not rank the systems generally. PostGIS is an optional benchmark
dependency and is not part of application startup. The
[verification record](../verification.md) gives the full method and plans.

## Security and recovery scope

The local application gives viewers read-only routes. An administrator signs
in before source-record changes. Services also check authorization, so a
direct API call does not bypass the page. Writes use server-side validation.
PostgreSQL changes use transactions. An isolated test forced a foreign-key
failure after an insert and verified that the insert rolled back. MongoDB
validates amenity documents.
The station summary is derived from MRT exits and can be rebuilt after a
refresh failure. An exit write can commit even if its summary refresh fails;
Admin displays a warning and the operator runs `python -m hdbms.cli setup`
to rebuild it. See the [verification record](../verification.md) for tests.

The application uses one local database account and a plain administrator
password comparison from `.env`. It does not claim production security. The
databases do not share a transaction. One block with 37 sales has no supported
coordinate, so those sales appear in non-spatial results but not map points.
The map and price analysis use recorded transactions, not current listings.
The application footer attributes HDB, MOE, NEA, LTA, data.gov.sg, and OneMap
and links the relevant data.gov.sg and OneMap open-data licences. Any reuse of
the datasets or prepared coordinates must preserve the required attribution.

## Suggested report and video focus

Use the BCNF diagram, the MongoDB document model, one map-to-Insights demo,
and the measured SQL/NoSQL comparison. Explain the unmatched property row,
the unresolved block, and the non-causal meaning of Insights. Keep setup
commands and detailed test tables in an appendix. Each team member must
present in the video, with a visible name, as the brief requires.
