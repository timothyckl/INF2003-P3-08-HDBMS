# Data-quality audit

The current project databases contain 240,807 recorded HDB resale
transactions. The read-only source audit passes 53 of 53 checks against the
five supplied datasets. Run it from the repository root with the local
PostgreSQL and MongoDB services available:

```powershell
python -m hdbms.cli audit
```

The command exits with code `0` when every check passes. It does not change
database records. Administrator changes to imported records can make a later
source audit fail because the database then differs from its source files.

## What the audit compares

The audit uses the same validation and normalization rules as the importer.
It converts source rows and database rows into canonical facts, hashes each
fact with SHA-256, sorts the hashes, and compares one digest per relation.
This preserves duplicate occurrences while ignoring row order. A missing,
extra, changed, or duplicated fact changes the digest. A mismatch reports up
to three missing and extra fact samples.

| Source-derived fact | Current rows |
|---|---:|
| Contract towns | 27 |
| Resale towns | 26 |
| Streets | 657 |
| HDB blocks | 13,358 |
| Property information | 13,357 |
| Dwelling-stock facts | 160,284 |
| Resale transactions | 240,807 |
| School locations | 335 |
| Schools | 337 |
| School contacts | 1,026 |
| School leaders | 1,245 |
| Languages | 3 |
| School languages | 955 |
| Hawker-centre documents | 129 |
| MRT-exit documents | 613 |
| MRT-station summary documents | 190 |

The transaction source includes 318 duplicate occurrences beyond the first
matching source row. PostgreSQL keeps each as a separate transaction with its
own generated ID. One HDB block lacks a property-information row; searches
keep its transactions through an outer join. Two schools share an existing
location, so 337 schools use 335 location rows. Optional source null values
include three school bus descriptions and two MRT descriptions.

The import ledger matches the supplied source checksums and row counts.
The audit also checks the MongoDB source identifiers and `2dsphere` geometry
indexes. It rebuilds the expected MRT-station summary from the stored exits
and compares it with `station_summary`, so a summary left stale after an exit
change fails the audit. The [2022 correction](2022_transaction_correction.md) records the
official source snapshot, the added transactions, and its backup procedure.

## Coordinate coverage

Coordinates are preparation results, not source facts. The audit reports their
status separately. The verified update changed only 23 HDB block-coordinate
rows. The [geocoding correction](hdb_geocoding_correction.md) contains the
pinned evidence and recovery steps.

`datasets/prepared_coordinates.json` now carries all 13,693 prepared location
rows for a fresh installation. Its manifest records SHA-256 checksums for the
three relational source files and the snapshot rows. Each block uses its block
number and street as its identity; each school location uses its postal code
and address. Restore validates every identity and coordinate, preserves
unresolved statuses and provenance, and refuses to replace changed existing
rows. The OneMap-derived points are attributed under the
[OneMap Open Data Licence](https://www.onemap.gov.sg/legal/opendatalicence.html),
which permits redistribution with attribution. The 23 reviewed block points
also use the [HDB Existing Building dataset](https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view).

| Target | Matched | Ambiguous | Missing |
|---|---:|---:|---:|
| HDB blocks | 13,351 | 5 | 2 |
| School locations | 335 | 0 | 0 |

Of 9,749 HDB blocks with recorded sales, 9,748 have mapped coordinates.
Those blocks account for 240,770 of 240,807 transactions. The remaining 37
sales belong to block 11297, whose point remains ambiguous. Other unresolved
blocks have no recorded sales. Search and sale details still include their
records. Maps and proximity views identify unavailable locations.

The source audit proves that imported facts match the supplied snapshots. It
does not prove that every mapped point is geographically correct, measure
walking distance, or establish a cause for a price difference.
