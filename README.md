# HDBMS

HDBMS is a database application for prospective HDB resale buyers. It supports searches and comparisons based on price, property details, time, location, and nearby amenities.

The project examines this question:

> How are HDB resale prices associated with property characteristics, time, location, and access to neighborhood amenities?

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

The `services/` package coordinates searches, comparisons, administration, and analysis.

The `pages/` package contains the Streamlit interface. The `app.py` module starts the application and controls page navigation.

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
