# HDBMS

HDBMS is a database application for prospective HDB resale buyers. It supports searches and comparisons based on price, property details, time, location, and nearby amenities.

The project examines this question:

> How are HDB resale prices associated with property characteristics, time, location, and access to neighbourhood amenities?

## Project Structure

```text
.
├── datasets/                 Source datasets from data.gov.sg
├── docs/                     Project documentation
│   └── requirements.md       Functional and non-functional requirements
├── src/
│   ├── hdbms/                Application package
│   │   ├── app.py            Streamlit entry point
│   │   ├── database/         Connections, sessions, queries, and data operations
│   │   ├── models/           Data models and SQLAlchemy mappings
│   │   ├── pages/            Streamlit pages
│   │   └── services/         Application rules and analysis logic
│   └── tests/                Automated tests
├── AGENTS.md                 Project rules and development commands
└── requirements.txt          Python dependencies
```

The `database/` package manages connections, sessions, queries, and data changes for PostgreSQL and MongoDB. The `models/` package defines relational entities, fields, relationships, and constraints.

The `services/` package validates inputs, checks administrator access, prepares imports, and calculates proximity and comparison results. It calls database repositories for stored data.

The `pages/` package has separate classes for search, comparisons, trends, maps, and administration, with shared filter and amenity controls. These classes render the Streamlit interface and call services. It contains no database queries or dataset-file access. The `app.py` module connects these layers and controls page navigation.

The `frontend/` directory contains the React application, its styles, and
frontend tests. Streamlit remains available as a fallback.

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

## Run locally

The [user manual](docs/user_manual.md) explains setup and the main workflows.
The [2022 transaction correction](docs/2022_transaction_correction.md)
documents the verified missing year and its safe backfill. The corrected CSV
has 240,807 rows, but the imported project database has **not** been updated
yet. For an existing project volume, do not rerun `import`: its snapshot guard
will reject the changed file. The backfill requires separate approval. The
setup and import commands below are for a fresh, empty database.

Requires Python 3.11+ and Docker Compose. From the project directory on
Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e .
```

On macOS or Linux:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
```

If `.env` does not exist, copy `.env.example` to `.env`. Set a private
`ADMIN_PASSWORD` before using Administration. Set `ONEMAP_API_KEY` to your
OneMap API key when preparing coordinates. The database values use local defaults.
You can start the application without this key. HDB and school locations need
coordinate preparation before they appear on maps and in proximity results.

### Configuration

| Setting | Purpose | Local default |
|---|---|---|
| `DB_PASSWORD` | Password shared by the local PostgreSQL and MongoDB containers | `local-development-owner` |
| `ADMIN_USERNAME` | Username for the Administration page | `admin` |
| `ADMIN_PASSWORD` | Password for the Administration page | Required; no default |
| `ONEMAP_API_KEY` | OneMap token for coordinate preparation | Empty |

Do not commit `.env`. The repository contains only `.env.example`.

```sh
docker compose up -d --wait
python -m hdbms.cli setup
python -m hdbms.cli import
python -m hdbms.cli audit
```

Run the same commands in Windows PowerShell after you activate `.venv`.
Run `python -m hdbms.cli geocode` separately if coordinates have not already
been prepared and `ONEMAP_API_KEY` is configured.

In another terminal with the project environment active, start Flask:

```powershell
flask --app hdbms.api:create_app run --host 127.0.0.1 --port 5000
```

To use the React application, install Node.js 22.12 or newer. In a third terminal, run:

```sh
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. Vite forwards `/api` requests to Flask on port
5000. Keep Docker and Flask running. Explore, Compare, Trends, and Admin are
available in React. Viewing needs no login. Sign in under **Admin** with the
username and password configured in `.env` when record maintenance is needed.

The original Streamlit application remains a fallback. In another activated
terminal, run:

```powershell
streamlit run src/hdbms/app.py --server.address 127.0.0.1
```

Open `http://127.0.0.1:8501` for Streamlit.

For example, `http://127.0.0.1:5000/api/transactions?town=ANG%20MO%20KIO&page=1&page_size=50`
returns filtered historical sales. The API uses the existing PostgreSQL data;
this endpoint does not require MongoDB to be available.

Use `/api/transactions/1` to inspect one past sale, or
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

`/api/admin/session` starts a signed browser session and supplies a CSRF token.
Sign in through the React Admin page with the `.env` administrator account.
Protected record endpoints support browsing, reading, creating, updating, and
deleting all five source datasets. The API checks the administrator session in
the service layer and requires the CSRF token on writes. Changes retain the
existing validation and database constraints. Set `HDBMS_FLASK_SECRET_KEY` to
a long random value if sessions must survive a Flask restart; otherwise Flask
generates a new key at startup. Set `HDBMS_COOKIE_SECURE=1` when serving over
HTTPS. Do not expose the local development servers to the public Internet.

Docker stores PostgreSQL and MongoDB data in named volumes. Imported records
and prepared coordinates remain after an application restart, container
restart, or computer restart. The command `docker compose down -v` deletes
these volumes and all stored database data.

Setup creates missing tables and indexes. Imports skip completed snapshots.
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
```

For the React interface, run `npm test` and `npm run build` from `frontend/`.

The default test run skips 17 opt-in integration tests. Fourteen tests ran
without writes after the project import ledgers were confirmed complete.
Three tests write records or create a schema and require isolated temporary
databases. Do not run all 17 against the project databases.
[Verification coverage](docs/verification.md) records the results and safe
test commands.
