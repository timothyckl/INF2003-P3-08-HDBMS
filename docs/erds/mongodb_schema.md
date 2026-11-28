# MongoDB Schema and Data Model

MongoDB stores the two supplied GeoJSON datasets, hawker centres and MRT
station exits, plus one collection built from the exits. PostgreSQL stores
the resale, property and school data; the
[normalisation ERDs](normalisation_erd.md) describe that schema. The two
databases share no foreign key and no join (MI-07). The service layer asks
each database separately and combines the answers.

GeoJSON is a standard JSON format for map data. A **feature** is one map
object: a `geometry` (here, a point given as longitude, then latitude) and a
set of `properties` (named values such as a name or an address).

| Collection | One document is | Documents |
|---|---|---:|
| `hawker_centres` | one hawker-centre feature from the source file | 129 |
| `mrt_exits` | one MRT-exit feature from the source file | 613 |
| `station_summary` | one MRT station, built from its exits | 190 |
| `import_runs` | one imported GeoJSON file (a ledger) | 2 |

The 28 November 2026 source audit confirmed these counts in the local project
database; see the [data-quality audit](../data_quality_audit.md).

```mermaid
classDiagram
    class hawker_centres {
        ObjectId _id
        int source_id
        string type
        Point geometry
        object properties
    }
    class mrt_exits {
        ObjectId _id
        int source_id
        string type
        Point geometry
        object properties
    }
    class station_summary {
        string _id
        string name
        array exits
        MultiPoint geometry
    }
    class import_runs {
        string _id
        string checksum
        int row_count
        string status
        date completed_at
    }
    mrt_exits ..> station_summary : built from
```

The dashed arrow is a derivation, not a stored reference. No document holds
a key that points to another document. `station_summary` copies each exit's
`source_id` and exit code and is rebuilt from `mrt_exits` (see
[Refresh rule](#refresh-rule)).

## Source collections

`hawker_centres` and `mrt_exits` keep each source feature as it was supplied.
The import adds `source_id`, a copy of the source's `OBJECTID`, so the
application can find, edit and audit a feature by the identifier the source
gives it (MI-02). MongoDB also adds its own `_id`.

### `hawker_centres`

Example (most `properties` left out):

```json
{
  "source_id": 119361,
  "type": "Feature",
  "geometry": {
    "type": "Point",
    "coordinates": [103.73773841154456, 1.3434881852952274]
  },
  "properties": {
    "OBJECTID": 119361,
    "NAME": "Jurong East Street 24 Blk 254 (Yuhua Village Market and Food Centre)",
    "ADDRESS_MYENV": "Blk 254, Jurong East Street 24, Singapore 600254",
    "ADDRESSPOSTALCODE": "600254",
    "STATUS": "Existing"
  }
}
```

| Field | Type | Required | Meaning |
|---|---|---|---|
| `_id` | ObjectId | Yes (added by MongoDB) | MongoDB's own document key |
| `source_id` | whole number, at least 1 | Yes | The source `OBJECTID`; unique |
| `type` | text, always `Feature` | Yes | GeoJSON feature marker |
| `geometry.type` | text, always `Point` | Yes | One point |
| `geometry.coordinates` | two numbers | Yes | Longitude, then latitude |
| `properties.OBJECTID` | whole number | Yes | The source identifier |
| `properties.NAME` | non-empty text | Yes | Hawker-centre name |
| other `properties` | as supplied | No | Address, postal code, status, stall count and other source values |

### `mrt_exits`

Example (complete):

```json
{
  "source_id": 21121,
  "type": "Feature",
  "geometry": {
    "type": "Point",
    "coordinates": [103.88014279914344, 1.3921445374146684]
  },
  "properties": {
    "OBJECTID": 21121,
    "STATION_NA": "LAYAR LRT STATION",
    "EXIT_CODE": "Exit B",
    "INC_CRC": "F757F13626617675",
    "FMEL_UPD_D": "20251202172807"
  }
}
```

| Field | Type | Required | Meaning |
|---|---|---|---|
| `_id` | ObjectId | Yes (added by MongoDB) | MongoDB's own document key |
| `source_id` | whole number, at least 1 | Yes | The source `OBJECTID`; unique |
| `type` | text, always `Feature` | Yes | GeoJSON feature marker |
| `geometry.type` | text, always `Point` | Yes | One point |
| `geometry.coordinates` | two numbers | Yes | Longitude, then latitude |
| `properties.OBJECTID` | whole number | Yes | The source identifier |
| `properties.STATION_NA` | non-empty text | Yes | Station name |
| `properties.EXIT_CODE` | non-empty text | Yes | Exit label, such as `Exit B` |
| other `properties` | as supplied | No | Source change markers (`INC_CRC`, `FMEL_UPD_D`) |

### Validation rules

`python -m hdbms.cli setup` gives each source collection a `$jsonSchema`
validator. A **validator** is a rule set that MongoDB itself checks on every
insert and update, and it refuses a document that breaks it.

- `source_id` must be a whole number of at least 1.
- `type` must be `Feature`.
- `geometry` must be a `Point` with exactly two numbers.
- `properties` must hold `OBJECTID` and the collection's names: `NAME` for
  hawker centres, and `STATION_NA` and `EXIT_CODE` for MRT exits. Each name
  must be non-empty text.

The application checks more before it saves (MI-04): longitude must lie
between −180 and 180 and latitude between −90 and 90, `OBJECTID` must be a
whole number of at least 1, and a stall count, when given, must be a whole
number of 0 or more. The same checks run for imports and for Admin changes.

### Indexes

- A unique index on `source_id`, so no two documents share a source
  identifier.
- A `2dsphere` index on `geometry`. A **2dsphere index** lets MongoDB find
  points by distance on a sphere, so a nearby search reads only the nearby
  points instead of every document (MI-03).

## `station_summary`

`station_summary` stores one document per MRT station. Its `_id` is the
station name, so each station appears once. `exits` lists the station's
exits, and `geometry` holds all their points as one `MultiPoint` (a GeoJSON
shape made of several points).

Example (complete):

```json
{
  "_id": "TUAS CRESCENT MRT STATION",
  "name": "TUAS CRESCENT MRT STATION",
  "exits": [
    {"source_id": 21380, "exit_code": "Exit A"},
    {"source_id": 21381, "exit_code": "Exit B"}
  ],
  "geometry": {
    "type": "MultiPoint",
    "coordinates": [
      [103.64895874126714, 1.3207638171122238],
      [103.64928678910867, 1.3212435963986766]
    ]
  }
}
```

| Field | Type | Required | Meaning |
|---|---|---|---|
| `_id` | text | Yes | Station name; unique |
| `name` | non-empty text | Yes | Station name, for searches and display |
| `exits` | list of at least one exit | Yes | The station's exits, in `source_id` order |
| `exits[].source_id` | whole number, at least 1 | Yes | The exit's `source_id` in `mrt_exits` |
| `exits[].exit_code` | non-empty text | Yes | The exit's `EXIT_CODE` |
| `geometry.type` | text, always `MultiPoint` | Yes | Several points |
| `geometry.coordinates` | list of positions, each two numbers | Yes | One position per exit, in the same order as `exits` |

Its validator enforces the rules in this table. When the collection is
rebuilt, MongoDB keeps the validator. It has a `2dsphere` index on
`geometry`. It needs no unique `source_id` index because `_id` is already the
station name.

### How it is built

One aggregation pipeline on `mrt_exits` builds the whole collection. An
**aggregation pipeline** is a list of stages, where each stage changes the
documents passed to it:

1. `$sort` orders the exits by `source_id`.
2. `$group` makes one document per station name, collecting its exits and
   their points.
3. `$project` shapes each document: the name, the exits, and a `MultiPoint`.
4. `$out` writes the result as `station_summary`, replacing the old
   collection in one step.

### Refresh rule

The summary is rebuilt:

- when `python -m hdbms.cli setup` runs,
- after an MRT-exit import, before the import is marked complete, and
- after every Admin create, edit or delete of an MRT exit.

Because `$out` replaces the collection in one step, a station whose last exit
was deleted disappears, and a reader never sees a half-built summary. There
are about 190 stations, so a rebuild takes well under a second.

If an Admin change to an exit is saved but the rebuild then fails, the change
still stands. Admin says that the station summary could not be refreshed and
that `python -m hdbms.cli setup` rebuilds it. The source audit also rebuilds
the expected summary from the stored exits and compares the two, so a stale
summary fails the audit.

## `import_runs`

`import_runs` is the import ledger for the two GeoJSON files: one document
per file, whose `_id` is the collection name, with the file's checksum (a
fingerprint of its contents), its feature count, a status of `running` or
`complete`, and the completion time. A rerun skips a file already marked
complete, and refuses a file whose checksum has changed. The audit compares
these values with the source files. (PostgreSQL keeps its own ledger for the
three CSV files.)

## Data-model choices

**One document per feature.** Each source feature becomes its own document,
not one large document holding the whole FeatureCollection (MI-01). A nearby
search can then use the index and return only the nearby features, and Admin
can change one feature without rewriting the rest.

**Source records stay as supplied.** The source collections keep every
supplied property and the source identifier (MI-02). Validation names only
the fields the application needs, so new source properties don't break the
import.

**Embedding instead of normalising.** `station_summary` embeds each station's
exits inside the station document. A normalised SQL design would instead put
exits in their own table with a foreign key to a station table, and join them
when needed. Embedding suits MongoDB here because the application always
reads a station together with its exits, and one document answers that
without a join.

**`mrt_exits` stays the source record.** Exits remain separate documents
(MI-10), and Admin edits them there. `station_summary` is derived from them
and never edited directly, so the two cannot disagree for longer than one
rebuild.

**A station's distance is its nearest exit's distance.** `$geoNear` measures
from a point to the nearest point of a `MultiPoint`. So the distance to a
station is the distance to its nearest recorded exit, as MI-10 requires.

**No links between the databases.** PostgreSQL and MongoDB hold different
data and share no key (MI-07). The application uses a block's coordinates
from PostgreSQL to ask MongoDB for nearby amenities, then combines the
results in the service layer.

## Main queries

| Use | Collection | Query |
|---|---|---|
| Nearby hawker centres and MRT exits for a block | `hawker_centres`, `mrt_exits` | `$geoNear` within the radius, nearest first |
| Nearby MRT stations for a block | `station_summary` | `$geoNear` on each station's `MultiPoint`, nearest first |
| Fixed accessibility counts for a block | `station_summary`, `hawker_centres` | Separate `$geoNear` and `$group` pipelines count places within 500 m, 1 km, and 2 km |
| Insights and keyword place search by name | `station_summary`, `hawker_centres` | `$match` on the name (escaped regular expression), then `$project` |
| Insights place choices | `mrt_exits`, `hawker_centres` | `distinct` names |
| Map layers | `mrt_exits`, `hawker_centres` | `find`, sorted by `source_id` |
| Admin browse and edit | `mrt_exits`, `hawker_centres` | `find` with a name filter; insert, replace and delete by `source_id` |
| SQL versus NoSQL benchmark | `mrt_exits`, `hawker_centres` | `$geoNear`, and `$geoWithin` with `$centerSphere` to count points within a radius |

[Verification](../verification.md) gives the measured times, the query plans
and the comparison with PostgreSQL ("SQL versus NoSQL" and "Stored station
summary").

## Fixed accessibility analysis

Sale Detail and Compare show cumulative counts of MRT stations and hawker
centres within 500 m, 1 km, and 2 km of a mapped block. These fixed distances
do not change when a viewer changes the Nearby or Compare radius. Schools stay
in PostgreSQL and are not included in this table. MRT exits remain individual
source documents; the analysis queries `station_summary` so each station
counts once. Its `MultiPoint` distance is the distance to its nearest exit.

The database layer runs the same two-stage pipeline once on `station_summary`
and once on `hawker_centres`. `$geoNear` uses each collection's `2dsphere`
index and limits input to 2 km. `$group` uses `$sum`, `$cond`, and `$lte` on
the unrounded distance for each inclusive threshold. A place exactly 500 m
away belongs in the 500 m count. The service combines the two results and
derives separate bands by subtracting adjacent cumulative counts. The
interface shows cumulative values; the API also returns mutually exclusive
bands as a separate field.

An empty query returns zero counts. An unmapped block or a failed MongoDB
query returns an unavailable status rather than a misleading zero. These
queries read the existing collections and add no stored copy or refresh rule.
