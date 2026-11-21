# Verified HDB coordinate correction: applied

On 25 October 2026, an isolated copy of PostgreSQL confirmed a correction for
23 of the 24 ambiguous sold HDB blocks, and the project database then received
the same 23-row update. One sold block, 11297 (`1 TG PAGAR PLAZA`, 37 sales),
remains ambiguous. No MongoDB records needed a change. The final section
records the application and its backup.

## Pinned evidence

The [HDB Existing Building GeoJSON](https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view)
was last updated on 21 June 2026 when downloaded. The full 13,436-feature
download was 57,012,074 bytes with SHA-256
`7c987511548de3a82da403cabca02702031e02ade8703a9e401417883dfeb702`.
The repository retains only the 24 relevant features in
[`hdb_existing_building_geocoding.geojson`](../datasets/hdb_existing_building_geocoding.geojson)
(SHA-256 `c2d1a60950132cdd9cbf8fedaf840d3167eb144cdf0ce432c6b39e8e48fcc5db`).
The source has no explicit `crs` member, so GeoJSON uses OGC:CRS84: WGS84
longitude first, latitude second. The matcher rejects an explicit CRS instead
of silently converting it.

[`hdb_onemap_geocoding_candidates.json`](../datasets/hdb_onemap_geocoding_candidates.json)
retains the 24 cached OneMap responses used in the review (SHA-256
`519ff8ed10a2db1a598aa6951676ba416e6e0787dd0d2f7fdc0c83fe60130d8f`).
The [review manifest](../datasets/hdb_geocoding_review.json) records every
candidate, its rejection or support reason, cache checksum, HDB feature ID,
proposed point, and affected sale count. These files allow the review to run
without fetching fresh OneMap results. A future source update requires a new
review and checksum; this pinned result does not claim to be a live address
register.

The initial OneMap-only review found eight blocks with a likely physical site,
seven with multiple candidate points, and nine needing more evidence. The HDB
footprints resolved the location for 23 of the 24 sold blocks. The manifest
retains every original candidate and the reason for accepting or rejecting it.

## Matching rule

For each ambiguous sold block, the resolver checks the normalized OneMap block
number and street against the stored block, a six-digit OneMap postal code,
and the HDB feature with that block number and postal code. It then requires
the OneMap point to lie strictly inside exactly one HDB polygon. Polygon holes
and MultiPolygons follow GeoJSON geometry. Both the source point and its
eight-decimal stored value must be inside. A point on a boundary is rejected.
Responses with identical source coordinates count once. Distinct source
points, even if they would round to the same stored value, leave the block
ambiguous. Address text alone cannot select a point.

The 23 supported blocks are listed below. Each row's exact coordinates and
candidate evidence are in the review manifest; the HDB object ID identifies
the supporting building feature in the pinned GeoJSON.

| Block ID | HDB postal code | HDB object ID | Sales |
|---:|---:|---:|---:|
| 22 | 752359 | 940725 | 33 |
| 783 | 190001 | 949049 | 30 |
| 785 | 190015 | 940458 | 9 |
| 788 | 190003 | 940745 | 29 |
| 840 | 460518 | 936581 | 19 |
| 1262 | 460018 | 936908 | 63 |
| 1265 | 460020 | 942903 | 23 |
| 1302 | 330046 | 947047 | 18 |
| 1304 | 330048 | 946980 | 18 |
| 1615 | 640186 | 944647 | 103 |
| 2795 | 680204 | 941641 | 31 |
| 3609 | 120716 | 942766 | 44 |
| 4233 | 080007 | 935958 | 21 |
| 4723 | 530408 | 944626 | 27 |
| 6598 | 163006 | 946265 | 6 |
| 8597 | 260002 | 938069 | 21 |
| 8598 | 260003 | 944397 | 44 |
| 9711 | 322002 | 942298 | 35 |
| 11421 | 322102 | 945814 | 6 |
| 11423 | 322104 | 940214 | 26 |
| 11425 | 322106 | 947405 | 17 |
| 11533 | 050034 | 940060 | 50 |
| 11574 | 530464 | 944435 | 19 |

Block 11297 (`1 TG PAGAR PLAZA`, 37 sales) stays ambiguous. Two OneMap
points with postal code `082001` lie inside HDB feature `944881`: one is
labelled multi-storey car park and the other Tanjong Pagar Plaza. The footprint
cannot establish which is the correct building point. The original OneMap
`BUILDING` fields are `MULTI STOREY CAR PARK` and `TANJONG PAGAR PLAZA`.
The supplied [HDB Property Information](https://data.gov.sg/datasets/d_17f5382f26140b1fdae0ba2ef6239d2f/view)
row for block 1 records `residential=Y`, `multistorey_carpark=N`, 24 floors,
and 163 dwellings. The separate [HDB Carpark Information](https://data.gov.sg/datasets/d_23f946fa557947f93a8043bbef41dd09/view)
dataset identifies car park `TPM` as `BLK 1/6 TANJONG PAGAR MSCP`.
These records distinguish a residential property from its nearby car park,
but neither identifies the residential tower's exact point within the broad
HDB footprint. Excluding a car-park-labelled point would leave a plausible
OneMap plaza point, yet would rely on the remaining label rather than an
independent point-level HDB building identity. No general car-park exclusion
rule is applied until such evidence is available.

## Isolated verification and application boundary

A separate PostgreSQL database, `hdbms_geo_qa_20261025`, was restored from a
read-only dump of the project database. All 23 reviewed rows were checked
individually, then updated in one database transaction on that copy only.
The original 240,807 transaction IDs, imported records, block IDs, and
relationships were retained. The 48-check source audit passed before and
after the isolated update. Mapped sales rose from 240,078 to **240,770 of
240,807**; the remaining 37 sales belong to block 11297. Map coverage became
9,748 of 9,749 sold blocks. Across all HDB blocks, 13,351 are matched, five
are ambiguous, and two have no coordinate. Explore, Map, Nearby, Compare,
and Sale Detail API routes returned HTTP 200 against the isolated database.

The `geocode-verified` command checks both pinned inputs and requires the
current unresolved block set to match the manifest before any write. Its
default is a read-only review. `--apply` updates only supported block
coordinate rows in a single transaction; the project database additionally
requires `--confirm-project-database`. Run the read-only review before
application, after a fresh PostgreSQL backup has been restored and checked:

```powershell
python -m hdbms.cli geocode-verified
python -m hdbms.cli geocode-verified --apply --confirm-project-database
python -m hdbms.cli audit
```

The command applies only when the current 24 ambiguous sold blocks exactly
match the pinned manifest. After a successful application, rerunning it fails
closed without additional changes because that baseline no longer matches.
For a fresh setup, first import the supplied datasets and prepare baseline
coordinates as described in the README, then check the read-only review.
If new OneMap results produce a different ambiguous set, re-review the
evidence; do not force this manifest onto a different baseline. Do not run
the broad `geocode` command as part of this correction.

On 25 October 2026, the project database received the 23-row update. Before
the write, a new PostgreSQL backup was saved at
`.cache/backups/hdbms_before_verified_geocoding_20261025_211726.dump` with
SHA-256 `7b3d465b51d5129923c8a08bfa966132170c95c251191de0fd8a187c949e6711`.
It restored into a separate database and matched the original transaction
IDs, block IDs, coordinate rows, import ledger, and validated constraints.
The restored copy passed the 48-check audit and the targeted update rehearsal.
The live update changed exactly 23 coordinates. Its audit passed 48 of 48
checks. The final map coverage is 240,770 of 240,807 transactions and 13,351
of 13,358 HDB blocks. Block 11297 still accounts for all 37 unmapped sales.
The backup retains the pre-update state. It is local and outside Git.
