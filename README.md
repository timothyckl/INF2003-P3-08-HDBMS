# HDBMS

HDBMS is a database application for prospective HDB resale buyers. It supports searches and comparisons based on price, property details, time, location, and nearby amenities.

The project examines this question:

> How are HDB resale prices associated with property characteristics, time, location, and access to neighbourhood amenities?

## Quick Start

Install Python 3.11 or newer, Node.js 22.12 or newer, and Docker with Docker
Compose. Run the commands from the project directory. Docker must be running.
The supplied coordinates need no OneMap account or API key.

On Windows PowerShell, prepare Python and the frontend. If `.env` already
exists, keep it and skip the last command:

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python --version
python -m pip install -e .
npm --prefix frontend ci
Copy-Item .env.example .env
```

The version command must show Python 3.11 or newer. Edit `.env` and set a
private `ADMIN_PASSWORD` before using Administration. Keep `.env` private.

On macOS or Linux, prepare Python and the frontend. If `.env` already exists,
keep it and skip the last command:

```sh
python3 -m venv .venv
source .venv/bin/activate
python --version
python -m pip install -e .
npm --prefix frontend ci
cp .env.example .env
```

Edit `.env` and set `ADMIN_PASSWORD`. Run these database commands in order on
either system:

```sh
docker compose up -d --wait
python -m hdbms.cli setup
python -m hdbms.cli import
python -m hdbms.cli restore-coordinates
python -m hdbms.cli audit
```

`setup` creates database tables, indexes, and views. `import` loads the five
source datasets. `restore-coordinates` adds the supplied block and school
locations. `audit` checks the imported data against the source files and
reports any difference. With the supplied data, it ends with
`53/53 checks passed`.

On Windows, run `.\start.cmd` from the project directory. It opens the app in
your default browser when React is ready. On macOS or Linux, run
`npm --prefix frontend start` and open <http://127.0.0.1:5173>. Choose
**Explore**. Viewing needs no login. The [user manual](docs/user_manual.md)
explains each page. The sections below explain the setup, stored data, and
maintenance commands in more detail.

For a first-run check, make sure that Explore lists sales and that opening a
sale shows its details. If either step fails, use
[If Something Is Unavailable](docs/user_manual.md#if-something-is-unavailable)
to identify the missing service or data.

## Project Structure

```text
.
├── datasets/                 Source datasets from data.gov.sg
├── docs/                     Project documentation
│   └── requirements.md       Functional and non-functional requirements
├── frontend/                 React application and tests
├── src/
│   ├── hdbms/                Application package
│   │   ├── api/              Flask endpoints
│   │   ├── cli.py            Database commands
│   │   ├── database/         Connections, sessions, queries, and data operations
│   │   ├── errors.py         Database errors shared without driver details
│   │   ├── models/           Data models and SQLAlchemy mappings
│   │   └── services/         Application rules and analysis logic
│   └── tests/                Automated tests
├── AGENTS.md                 Project rules and development commands
└── requirements.txt          Python dependencies
```

The `database/` package manages connections, sessions, queries, and data changes for PostgreSQL and MongoDB. The `models/` package defines relational entities, fields, relationships, and constraints.

The `services/` package validates inputs, checks administrator access, prepares imports, and calculates proximity and comparison results. It calls database repositories for stored data.

The `api/` package exposes Flask endpoints that call the services. The
`frontend/` directory contains the React views, shared controls, styles, and
frontend tests. React calls the API; it does not access the databases or
source files directly.

## Datasets

### Relational Datasets

| Filename | Official source |
|---|---|
| `Generalinformationofschools.csv` | [General information of schools, MOE](https://data.gov.sg/datasets/d_688b934f82c1059ed0a6993d2a829089/view) |
| `HDBPropertyInformation.csv` | [HDB Property Information, HDB](https://data.gov.sg/datasets/d_17f5382f26140b1fdae0ba2ef6239d2f/view) |
| `ResaleflatpricesbasedonregistrationdatefromJan2017onwards.csv` | [Resale flat prices from January 2017 onward, HDB](https://data.gov.sg/datasets/d_8b84c4ee58e3cfc0ece0d773c8ca6abc/view) |

### Non-Relational Datasets

| Filename | Official source |
|---|---|
| `HawkerCentresGEOJSON.geojson` | [Hawker Centres (GEOJSON), NEA](https://data.gov.sg/datasets/d_4a086da0a5553be1d89383cd90d07ecd/view) |
| `LTAMRTStationExitGEOJSON.geojson` | [LTA MRT Station Exit (GEOJSON), LTA](https://data.gov.sg/datasets/d_b39d3a0871985372d7e1637193335da5/view) |

## Configuration and startup details

On Windows, `py -3` selects the newest installed Python 3 version. If it
selects a version below 3.11, install a newer version first. If `py` is
unavailable, use a `python` command that points to Python 3.11 or newer.
The database commands in Quick Start work on a fresh, empty database.
An unchanged, completed import is skipped when you run it again.

| Setting | Purpose | Local default |
|---|---|---|
| `DB_PASSWORD` | Password shared by the local PostgreSQL and MongoDB containers | `local-development-owner` |
| `ADMIN_USERNAME` | Username for the Administration page | `admin` |
| `ADMIN_PASSWORD` | Password for the Administration page | Required; no default |
| `ONEMAP_API_KEY` | OneMap token for coordinate preparation | Empty |

Do not commit `.env`. The repository contains only `.env.example`.

Run `npm --prefix frontend ci` again only after a dependency change.
`start.cmd` runs `docker compose up -d --wait`, starts the frontend launcher,
and opens the website in the default browser. The launcher runs Flask with
the Python in the project's `.venv`, so the environment does not need to be
active; without a `.venv`, it
uses `python`
(`python3` on macOS and Linux). It shows both servers' output, labelled `api`
and `web`; press Ctrl+C to stop both. To run them separately instead, start Flask with
`flask --app hdbms.api:create_app run --host 127.0.0.1 --port 5000` and React
with `npm run dev` in `frontend/`.

Vite forwards `/api` requests to Flask on port 5000. Keep Docker running.
Viewing needs no login. Sign in under **Admin** with the username and password
from `.env` when you need to change records.

## Data preparation and corrections

The [2022 transaction correction](docs/2022_transaction_correction.md)
documents the restored year and its recovery procedure. The corrected CSV and
project database each have 240,807 sales. The
[HDB geocoding correction](docs/hdb_geocoding_correction.md) records 23
verified coordinates and their pinned evidence. The project database maps
240,770 sales; block 11297 remains unresolved. The
[data-quality audit](docs/data_quality_audit.md) explains the 53 checks.

`setup` also creates three read-only SQL views: `block_address` (each HDB
block with its street and town), `sale_details` (each resale sale with its
address, property information and price per m²; searches, Compare, Trends
and the map read it) and `school_profile` (each school with its location
and map coordinate). They store no data. Run `setup` again on an existing
database to add them; it changes no records. The views' SQL is in the
[normalisation ERDs](docs/erds/normalisation_erd.md#views).

`restore-coordinates` checks the three relational source-file checksums and
every block and school identity before writing any point. It restores matched
and unresolved statuses in one PostgreSQL transaction. Rerunning it changes
nothing; if existing coordinates differ, it refuses to overwrite them. The
source check accepts equivalent LF and CRLF line endings in a downloaded ZIP
or Git checkout. Import ledgers retain byte-for-byte source checksums, so use
the same dataset copy for import and subsequent source audits. The
bundled snapshot has 13,693 rows. With the supplied data it restores 13,351
matched blocks and all 335 school locations; seven blocks remain unresolved.

The bundled prepared coordinates make OneMap registration unnecessary for the
supplied datasets. Run `python -m hdbms.cli geocode` only to prepare coordinates
from a changed source dataset with your own `ONEMAP_API_KEY`. After fresh
geocoding, run `python -m hdbms.cli geocode-verified` to review the pinned
24-block evidence. The command expects the original 24 ambiguous sold blocks.
It rejects a different baseline, including the project database after its
successful correction. The correction record explains the guarded application
command. To export a new complete snapshot after preparation, run
`python -m hdbms.cli export-coordinates --output path/to/new-snapshot.json`.
The export command refuses an existing output file.

## API reference

Every path starts with `/api`. "Sale filters" means `q` (search words),
`town`, `flat_type`, `flat_model`, `street_name`, `month_from`, `month_to`,
`price_min`, `price_max`, `area_min`, `area_max`, `storey_min`, `storey_max`,
`lease_min_months`, `completed_from`, and `residential`. Admin writes also
need the `X-CSRF-Token` header from `/api/admin/session`. `<kind>` is one of
`transactions`, `properties`, `schools`, `hawker_centres`, or `mrt_exits`.

| Method | Path | Main parameters | Sign-in |
|---|---|---|---|
| GET | `/transactions` | Sale filters, `sort`, `priority` (with `sort=best_match`), `page`, `page_size` (1–200) | No |
| GET | `/transactions/<sale_id>` | — | No |
| GET | `/price-distribution` | Sale filters | No |
| GET | `/blocks/<block_id>/sales` | Sale filters, `scope=all`, `page`, `page_size` | No |
| GET | `/blocks/<block_id>/nearby` | `radius_m` (1–20,000; default 1,000) | No |
| GET | `/map/points` | Sale filters, `scope=all` | No |
| GET | `/compare` | `ids` (1–4 sale IDs), `radius_m` | No |
| GET | `/filter-options` | — | No |
| GET | `/trends` | Sale filters, `by=month` or `by=town` | No |
| GET | `/insights/places` | — | No |
| GET | `/insights` | `place`, `kind`, sale filters | No |
| GET | `/admin/session` | — | No |
| POST | `/admin/login` | JSON `username`, `password` | No |
| POST | `/admin/logout` | — | Yes |
| GET | `/admin/counts` | — | Yes |
| GET | `/admin/records/<kind>` | `q`, `page`, `page_size` (1–50); transactions also take sale filters, `sort`, `order` | Yes |
| GET | `/admin/records/<kind>/template` | — | Yes |
| GET | `/admin/records/<kind>/<id>` | — | Yes |
| POST | `/admin/records/<kind>` | JSON record | Yes |
| PUT | `/admin/records/<kind>/<id>` | JSON record | Yes |
| DELETE | `/admin/records/<kind>/<id>` | JSON `{"confirmed": true}` | Yes |

For example, `http://127.0.0.1:5000/api/transactions?town=ANG%20MO%20KIO&page=1&page_size=50`
returns filtered historical sales. The API uses the existing PostgreSQL data;
this endpoint does not require MongoDB to be available. Add
`sort=newest|oldest|price_high|price_low|best_match` to choose the order;
without it, the closest matches to a search come first, then the newest sales.
`best_match_available` says whether `sort=best_match` can score the matching
sales: at least one and at most 2,000 HDB blocks must have a confirmed location
and three or more matching sales. If it is false, `sort=best_match` returns the
newest sales first.
`/api/price-distribution` takes the same filters and returns the number of
matching sales in 24 equal price bands. It ignores `price_min` and `price_max`,
so Explore can show where the chosen price range sits.

Use `/api/transactions/1` to inspect one past sale (its property information
lists the block's dwelling units by flat type and tenure as `dwelling_mix`), or
`/api/blocks/1/sales?page=1&page_size=50` to list sales at an HDB block.
Block sales accept the same filters as transaction search. Set `scope=all` to
list all recorded sales at that block without filters. These endpoints are
read-only and also work without MongoDB.

`/api/map/points` returns distinct HDB blocks and the school, MRT-exit, and
hawker-centre GeoJSON layers. It defaults to matching all filtered past sales
across every search page. Use `scope=all` without sale filters to include HDB
blocks with no recorded sale. The response reports unmapped blocks and sales;
an unavailable MongoDB collection is marked separately from an empty one.

`/api/blocks/1/nearby?radius_m=1000` lists nearby schools, MRT exits and
stations, and hawker centres for an existing block. The optional `radius_m`
accepts whole metres from 1 to 20,000; the default is 1,000. Counts distinguish
complete results, incomplete school coordinates, and unavailable data.
Its `accessibility` field gives fixed cumulative counts of distinct MRT
stations and hawker centres within 500 m, 1 km, and 2 km. These counts do not
change with `radius_m`; each Compare sale includes the same field.

`/api/compare?ids=1,2&radius_m=1000` compares one to four distinct past
sales in the requested order. It returns the existing sale and block details,
optional property information, and the same proximity statuses as the nearby
endpoint. Missing selected sales cause a `404` instead of a partial comparison.

`/api/filter-options` supplies town, flat-type, flat-model, and street choices
for Explore from PostgreSQL. Explore stores active filters and the page in the
URL, so links, reloads, and browser history restore the same search.

`/api/trends?by=month&town=ANG%20MO%20KIO` returns monthly resale price
summaries for matching past sales. Use `by=town` for town summaries. Each group
includes a transaction count, mean and median price, and mean price per m².
Monthly groups also give `median_change_percent`: the median's change from the
previous listed month, or `null` for the first month.

`/api/insights/places` returns the schools, MRT stations, and hawker centres
that the Insights place picker can use. `/api/insights?place=YISHUN%20MRT%20STATION&kind=MRT%20station`
groups mapped sales into fixed distance bands around one place. It returns
median prices, median prices per m², sale and block counts, map coverage, and
a block-level correlation. Transaction filters can narrow the sales. The
result describes an association in recorded sales. It does not prove that
distance caused the price difference.

`/api/transactions?town=BEDOK&flat_type=4%20ROOM&sort=best_match&priority=mrt`
orders the matching sales by their block's relative score, best first, with
each block's cheapest sale first; equal scores put the lower median price per
m² first, and sales at blocks that cannot be scored come last. `top_blocks`
lists the five best blocks with their medians, nearest distances, score and
component scores. Each sale then has `match_score` and
`match_components`: five scores from 0 to 100 for historical price per m²,
remaining lease, and straight-line distance to the nearest MRT exit, school
and hawker centre. `priority` weights them and is `balanced` (the default),
`price`, `mrt` or `amenities`. A measure without data drops out of the
weighting. The scores compare only the matching blocks. They do not predict
prices or measure neighbourhood quality.

`/api/admin/session` starts a signed browser session and supplies a CSRF token.
Sign in through the React Admin page with the `.env` administrator account.
Protected record endpoints support browsing, reading, creating, updating, and
deleting all five source datasets. Browse with `q`, `page` and `page_size`
(at most 50). Resale transactions also accept the transaction-search filters
`sort=id|month|price` with `order=asc|desc` (record number ascending by
default), and their `q` also matches prices, sale months, and sale numbers
written with `#` (such as `%23214086`, URL-encoded), for example
`/api/admin/records/transactions?q=Jan%202017&town=ANG%20MO%20KIO&sort=month&order=desc`.
`/api/admin/counts` returns the number of records in each dataset; an
unavailable MongoDB collection has `null` rather than a count.
An MRT-exit create, update, or delete that is saved but cannot rebuild the
station summary still succeeds; its response adds a `warning` that says to run
`python -m hdbms.cli setup`.
The API checks the administrator session in
the service layer and requires the CSRF token on writes. Changes retain the
existing validation and database constraints. Set `HDBMS_FLASK_SECRET_KEY` to
a long random value if sessions must survive a Flask restart; otherwise Flask
generates a new key at startup. Set `HDBMS_COOKIE_SECURE=1` when serving over
HTTPS. Do not expose the local development servers to the public Internet.

## Stored data

Docker stores PostgreSQL and MongoDB data in named volumes. Imported records
and prepared coordinates remain after an application restart, container
restart, or computer restart. The command `docker compose down -v` deletes
these volumes and all stored database data.

Setup creates missing tables and indexes. Imports skip completed snapshots.
MongoDB also keeps `station_summary`, one document per MRT station built
from `mrt_exits`. Setup, MRT-exit imports, and administrator changes to an
exit rebuild it, so run `setup` once on a database imported before it
existed.
The audit command performs a read-only comparison between the five source
files and both databases. It exits with an error if it finds a missing, extra,
changed, or duplicated source fact. See the
[data quality audit](docs/data_quality_audit.md) for its method and results.

Coordinate preparation handles school locations first. It caches OneMap results
and resumes when rerun. Unmatched locations remain visible in non-spatial
searches. To request fresh OneMap results for unresolved locations, use
`python -m hdbms.cli geocode --retry-unresolved`.

## Development checks

```sh
pytest -q
black --check --line-length 79 src
flake8 src
mypy src/hdbms
python -m hdbms.cli benchmark --runs 5 --throughput-seconds 5
```

For the React interface, run `npm test` and `npm run build` from `frontend/`.

The default test run skips opt-in integration tests. Some integration tests
write records or create schemas, so run them only against isolated databases.
The [verification guide](docs/verification.md) lists read-only checks that
can run against the project databases.

The benchmark is read-only. It uses one named profile so results remain
comparable between runs. The profile measures Yishun four-room sales from
January 2020 near Yishun MRT. It also reports PostgreSQL and MongoDB query-plan
evidence, and asks both databases the same amenity-proximity question to
compare their answers, times and plans. Finally, it measures throughput:
concurrent workers repeat a request for the given seconds (`0` skips this).
Run it only after the supplied data is available in both databases.
