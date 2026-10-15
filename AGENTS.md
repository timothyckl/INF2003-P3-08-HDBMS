# Project Overview

This project builds a database application to study how HDB resale prices relate to property characteristics, time, location, and nearby schools. The relational data sources contain HDB resale transactions, HDB property information, and general school information. The non-relational data sources are GeoJSON datasets for hawker centres and MRT station exits.

## Repository Layout
- `datasets/` contains the datasets obtained from data.gov.sg.
- `docs/` contains the project brief and grading rubric.
- `src/hdbms/` contains the application code.
  - `app.py` is the Streamlit entry point.
  - `database/` contains connections, sessions, queries, and data operations.
  - `models/` contains data models and SQLAlchemy mappings.
  - `pages/` contains Streamlit pages.
  - `services/` contains application rules and analysis logic.
- `src/tests/` contains automated tests.
- `docs/requirements.md` contains the functional and non-functional requirements.
- `requirements.txt` contains the Python dependencies.

# Tech Stack

- Language: Python 
- Frontend: Streamlit
- Relational DB: PostgreSQL via SQLAlchemy ORM
- Non-relational DB: MongoDB via PyMongo Driver 
- Data processing: pandas
- Charts and interactive maps: Plotly and PyDeck via Streamlit

## Development Commands
- Create and activate virtual environment: `python -m venv .venv && source .venv/bin/activate`
- Install: `python -m pip install -r requirements.txt`
- Run: `streamlit run src/hdbms/app.py`
- Format: `black --line-length 79 .`
- Lint/type-check: `flake8 . && mypy .`
- Targeted tests: `pytest src/tests/test_<area>.py -q`
- Full test suite: `pytest -q`

## Working Principles
- Don't Repeat Yourself (DRY)
- Keep It Simple, Stupid (KISS)
- You Ain't Gonna Need It (YAGNI)
- Use object-oriented design for the Streamlit and database layers. Use helper functions when a class adds no value.
- Self-Documenting Code
- PEP8 Formatting Standard

## Constraints
- Get explicit user consent before deleting files/folders or making destructive changes.
