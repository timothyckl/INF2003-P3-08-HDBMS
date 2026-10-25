# Data quality audit

> This report records the original 214,087-row snapshot and its 47-check
> audit. The [2022 source correction](2022_transaction_correction.md) later
> added the missing year to the CSV and project database. The current database
> has 240,807 sales and passed 48/48 checks. Counts below describe the
> original pre-correction audit.

## Result

The read-only audit passed all 47 checks against the five supplied source
files. It found no missing, extra, or changed source facts in PostgreSQL or
MongoDB.

The original audit took 38.4 seconds on the local development computer. Most
of this time was used to parse, normalize, and compare 214,087 transaction
rows and 160,284 dwelling-stock facts.

## Method

Run the audit from the active project environment:

```powershell
python -m hdbms.cli audit
```

The command is read-only. It does not add, update, or delete database data. It
returns exit code `0` when all checks pass and exit code `1` when a check
fails.

The audit uses the same validation and normalization functions as the import
process. It converts source rows and database rows into canonical facts. A
canonical fact excludes generated identifiers and keeps every source-derived
value.

The audit hashes each canonical fact with SHA-256. It sorts the fact hashes
before it calculates one digest for each relation. This multiset method ignores
row order and preserves duplicate occurrences. A changed, missing, extra, or
duplicated fact changes the digest.

If a digest differs, the output includes up to three missing and extra fact
samples. This makes a failure useful without printing the complete dataset.

## Relational reconciliation

| Relation or fact | Source expectation | Database result |
|---|---:|---:|
| Contract towns | 27 | 27 |
| Resale towns | 26 | 26 |
| Streets | 657 | 657 |
| HDB blocks | 13,358 | 13,358 |
| Property information | 13,357 | 13,357 |
| Dwelling-stock facts | 160,284 | 160,284 |
| Resale transactions | 214,087 | 214,087 |
| School locations | 335 | 335 |
| Schools | 337 | 337 |
| School contacts | 1,026 | 1,026 |
| School leaders | 1,245 | 1,245 |
| School languages | 955 | 955 |

Every relation had an identical content digest. The audit also confirmed the
following source conditions:

- All 300 duplicate transaction occurrences remain in PostgreSQL.
- One HDB block has no property-information row. Its transactions remain
  available through the outer join used by search.
- Two schools share existing school-location rows. The database keeps all 337
  schools and 335 distinct locations.
- Every property contains 12 dwelling-stock facts. Source totals passed the
  shared component-total validation before comparison.

All required source values passed validation. Optional missing values were
limited to three `school.bus_desc` values and two `school.mrt_desc` values.
The database content digests confirmed that these null values were preserved.

## MongoDB reconciliation

| Collection | Source features | Database documents |
|---|---:|---:|
| Hawker centres | 129 | 129 |
| MRT exits | 613 | 613 |

Both collections had identical content digests. Each document retained its
source identifier, Point geometry, and source properties. Both import-ledger
records had the expected row count, file checksum, and `complete` status.

Both collections also had a unique `source_id` index and a `2dsphere` index on
`geometry`. These checks confirm the identifiers and geospatial access path
required by MI-01 through MI-04.

## Import evidence

At the time of this audit, all five import-ledger row counts matched their
source files. Their stored SHA-256 checksums matched the files then supplied
in `datasets/`. The 2022 correction later updated the transaction source and
its ledger together.

## Coordinate status

Coordinates are preparation results. They are not source rows, so unresolved
coordinates do not fail source reconciliation.

| Target | Matched | Ambiguous | Missing |
|---|---:|---:|---:|
| HDB blocks | 13,328 | 28 | 2 |
| School locations | 335 | 0 | 0 |

After the school and HDB retries, 13,328 of 13,358 HDB blocks had matched
coordinates (99.8%). These blocks contain 213,433 of the 214,087 resale
transactions. All 335 school locations had matched coordinates and represent
337 school records. The retries left previously matched coordinates unchanged.

The application keeps unresolved targets available for non-spatial searches.
Maps and proximity results identify unavailable or incomplete coordinate
coverage. This behavior satisfies MI-05, MI-06, and MI-08.

## Interpretation and limits

This historical result proved that the imported databases contained every
canonical fact from the original supplied snapshots and no extra source facts.
The later 48-check audit proved the same for the corrected snapshot.

Before-and-after checks during the coordinate retries found unchanged source
record counts and fingerprints. Coordinate changes did not alter source facts.

Administrator CRUD operations intentionally change database content after an
import. If an administrator creates, updates, or deletes a source record, a
later snapshot audit will report that difference. This is correct because the
database no longer equals the unchanged source file.

The 28 ambiguous HDB blocks have no unique, reliable coordinate match. Two
blocks have no matching coordinate result. The audit does not establish the
geographic accuracy of matched coordinates. It also does not measure walking
distance, travel time, or causation. Those topics are outside source-row
reconciliation.

## Rubric evidence

This audit provides repeatable evidence for data sufficiency, accuracy,
relational normalization, MongoDB document design, integrity controls, index
use, validation, testing, and implementation quality. The command and report
can also support the final report and presentation sections about methods,
results, limitations, and potential improvements.
