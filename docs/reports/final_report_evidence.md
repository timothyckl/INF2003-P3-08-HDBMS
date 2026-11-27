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

## Data, integrity, and installation

The five supplied datasets contain 240,807 resale transactions, 13,357
property records, 337 schools, 129 hawker centres, and 613 MRT exits. The
[source audit](../data_quality_audit.md) passed 53 of 53 checks on 28 November
2026. It compares source facts with database facts and checks required indexes.
An administrator edit can cause a source mismatch without implying database
corruption.

A bundled coordinate snapshot restores 13,693 location rows after a fresh
import. It includes five ambiguous and two missing block points. The snapshot
matches records by block number and street or by school postal code and
address. It checks the three relational source-file hashes before one
transaction inserts missing rows. It refuses conflicting existing points.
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
local workload and the selected configurations. An optional follow-up run
tested PostGIS on the same 742 points in a separate disposable database. Its
GiST index supported the 1 km count; all four answers matched MongoDB and
plain PostgreSQL. In the final run, PostGIS median times were 1.80, 1.89,
3.23, and 2.88 ms
for the 1 km nearest, 1 km count, 5 km nearest, and 5 km count questions.
The small dataset, fixed measurement order, and uncontrolled container caches
prevent a general speed ranking. The [verification record](../verification.md)
gives the complete three-way table and method.

## Security and recovery scope

The local application gives viewers read-only routes. An administrator signs
in before source-record changes. Services also check authorization, so a
direct API call does not bypass the page. Writes use server-side validation.
PostgreSQL changes use transactions. An isolated test forced a foreign-key
failure after an insert and verified that the insert rolled back. MongoDB
validates amenity documents.
The station summary is derived from MRT exits and can be rebuilt after a
refresh failure. See the [verification record](../verification.md) for tests.

The application uses one local database account and a plain administrator
password comparison from `.env`. It does not claim production security. The
databases do not share a transaction. One block with 37 sales has no supported
coordinate, so those sales appear in non-spatial results but not map points.
The map and price analysis use recorded transactions, not current listings.

## Suggested report and video focus

Use the BCNF diagram, the MongoDB document model, one map-to-Insights demo,
and the measured SQL/NoSQL comparison. Explain the unmatched property row,
the unresolved block, and the non-causal meaning of Insights. Keep setup
commands and detailed test tables in an appendix. Each team member must
present in the video, with a visible name, as the brief requires.
