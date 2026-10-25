# 2022 resale transaction correction

The coordinate counts in this record describe the database immediately after
the 2022 backfill. The later [HDB geocoding correction](hdb_geocoding_correction.md)
raised mapped sales to 240,770 without changing transaction records.

## Source and scope

On 25 October 2026, the HDB resale dataset
`d_8b84c4ee58e3cfc0ece0d773c8ca6abc` was retrieved through the
[official data.gov.sg download API](https://guide.data.gov.sg/developer-guide/dataset-apis/download-dataset).
The [dataset page](https://data.gov.sg/datasets/d_8b84c4ee58e3cfc0ece0d773c8ca6abc/view)
identifies the publisher and source. The full download SHA-256 was
`b477eaf8798a2b0a35144846408ea2a25f6b394f6e92755b39b14ba98d150a98`.
The official metadata reported a last update at
`2026-10-25T02:10:18+08:00`. The original project CSV was first committed on
15 October 2026 in commit `58b5f4b`; its retrieval date was not recorded.
The machine-readable provenance and checksums are in
`datasets/transactions_2022_correction.json`.

The project CSV had 214,087 rows from January 2017 through September 2026,
with no rows in any month of 2022. The correction keeps those original bytes
as the start of the file and appends only the 26,720 official 2022 rows.
The corrected CSV has 240,807 rows and SHA-256
`eb5da93279958fe959ff304a86cf0808a01514f7b020a986dc47624ad929c433`.
The 2022 rows include 18 duplicate occurrences; they are retained as separate
transactions. The corrected file has 318 duplicate occurrences in total.
`.gitattributes` keeps this CSV's CRLF line endings on every checkout so its
byte checksum and the original prefix remain stable across operating systems.

| Month | Official rows | Month | Official rows |
|---|---:|---|---:|
| 2022-01 | 2,442 | 2022-07 | 2,361 |
| 2022-02 | 1,895 | 2022-08 | 2,309 |
| 2022-03 | 2,262 | 2022-09 | 2,578 |
| 2022-04 | 2,262 | 2022-10 | 1,958 |
| 2022-05 | 2,154 | 2022-11 | 2,130 |
| 2022-06 | 2,135 | 2022-12 | 2,234 |

The official download had 243,500 rows through October 2026. Compared as a
multiset of all source fields through the project's September 2026 endpoint,
it had 902 additional September 2026 rows and eight old project rows absent
from the current official file: one in August 2025, one in July 2026, three
in August 2026, and three in September 2026. It also had 1,799 October 2026
rows beyond the project period. These differences were deliberately excluded;
the correction does not claim to synchronize the rolling dataset. The cause
of the missing 2022 year in the original project extract is not known.

The eight legacy rows absent from the 25 October official download are listed
below with every source field. They were present in the initially committed
CSV and remain unchanged in the corrected CSV. Their absence from a later
official snapshot does **not** establish that they are invalid. We found no
replacement with the same month and block; the reason for their absence is
unresolved. The project owner explicitly approved retaining all eight for this
2022-only correction.

```csv
month,town,flat_type,block,street_name,storey_range,floor_area_sqm,flat_model,lease_commence_date,remaining_lease,resale_price
2025-08,CLEMENTI,3 ROOM,450,CLEMENTI AVE 3,04 TO 06,68.00,New Generation,1980,53 years 10 months,451888
2026-09,BEDOK,4 ROOM,78,BEDOK NTH RD,01 TO 03,91.00,New Generation,1978,50 years 10 months,505000
2026-09,BISHAN,5 ROOM,216,BISHAN ST 23,07 TO 09,137.00,Model A,1992,64 years 09 months,1148000
2026-09,GEYLANG,3 ROOM,16,EUNOS CRES,07 TO 09,59.00,Improved,1977,49 years 09 months,380800
2026-08,HOUGANG,4 ROOM,138,LOR AH SOO,04 TO 06,103.00,Model A,1984,57 years 02 months,565000
2026-08,SENGKANG,2 ROOM,302B,ANCHORVALE LINK,04 TO 06,44.00,Model A,2007,79 years 11 months,380000
2026-08,WOODLANDS,2 ROOM,182A,WOODLANDS ST 13,13 TO 15,47.00,Model A,2019,92 years 02 months,378888
2026-07,WOODLANDS,3 ROOM,22,MARSILING DR,01 TO 03,67.00,New Generation,1977,50 years,355000
```

## Database effect and safeguards

All 2022 street and block keys already existed in the project's normalized
property or transaction data. The backfill creates no street or block and
does not change any existing identifier, property, school, MongoDB document,
or coordinate. Of the added sales, 26,645 are at mapped blocks and 75 are at
blocks with ambiguous coordinates. After the correction, the same 13,328
blocks have matched coordinates; 240,078 of 240,807 sales can be plotted and
729 cannot. The number of blocks with sales rises to 9,749, including 24
sold blocks with ambiguous coordinates.

`TransactionBackfill` checks the corrected file checksum, the byte-for-byte
original prefix, the official 2022 multiset digest and monthly counts, the
old import ledger, and all existing normalized transaction facts. The SQL
append and transaction-ledger update occur in one database transaction. A
second run sees the new ledger and skips insertion. The normal snapshot
importer still rejects the changed source against an old ledger. The audit
also checks month coverage from January 2017 through August 2026. September
2026 is the latest potentially incomplete month and is not required by that
coverage check.

## Verification and live backfill

On 25 October 2026, a fresh isolated PostgreSQL and MongoDB pair imported the
corrected source directly: 240,807 sales, 657 streets, 13,358 blocks, all
twelve 2022 monthly counts, and 318 duplicate occurrences. Its foreign key
was valid, its transaction ledger matched the corrected file checksum, a
second import skipped, and the source audit passed 48/48 checks. The existing
verified coordinate rows were then copied into this isolated database after
its block and school-location identifiers were confirmed identical. It had
240,078 mapped transactions.

A `pg_dump` backup of the **unchanged project PostgreSQL database** was saved
outside the repository as `hdbms_pre_2022_20261025.dump` (3,706,262 bytes,
SHA-256 `8de8f6d977039d582132f7c428ca092973b4ce911ba9d5abddd6b6c75cf2a408`).
The saved file was restored into a separate PostgreSQL database. Every row,
including generated IDs and coordinates, matched the project database across
all 15 tables. The restored copy then accepted the guarded 2022 backfill
once; its repeat run skipped. All 214,087 original transaction rows and all
13,358 block IDs remained identical. The restored copy had 240,807 sales,
including 26,720 in 2022, with 240,078 mapped, and passed 48/48 audit checks.
The normal importer rejected the changed source before backfill and skipped
after the backfill ledger was updated.

Both isolated database pairs passed all 24 opt-in integration tests. Read-only
HTTP checks for 2022 Explore search, Trends, Map, Sale Detail, Compare,
nearby amenities, and block sales returned 200. At the correction commit, the default Python suite
passed 290 tests with 24 opt-in tests skipped; the React suite passed 41
tests. Black, Flake8, scoped mypy, and the frontend production build passed.
The existing MapLibre bundle-size warning remains. A final read-only check
confirmed that the project database still had 214,087 sales, zero 2022 sales,
and its original ledger checksum before the live backfill.

The project owner then approved the live backfill. Flask was stopped to prevent
administrator writes. The saved backup passed its size and SHA-256 checks.
A new isolated restore matched the live baseline in all 15 tables and five
sequences. The guarded command appended 26,720 sales to the project database;
a second run skipped. Every original transaction row and ID, every block ID,
and all other source and coordinate tables stayed unchanged. The project
database now has 240,807 sales, including 26,720 in 2022 across all twelve
months, and 240,078 mapped sales. Its foreign keys and import ledger are
valid, and the audit passed 48/48 checks. Eight selected read-only integration
tests and live React, Flask, and browser checks passed. No MongoDB document
was changed by the backfill.

The backup is the pre-backfill snapshot. Keep it for rollback evidence. Do not
use it as a current snapshot of the backfilled project database.
