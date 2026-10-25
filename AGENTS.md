# Project Overview

This project builds a database application to study how HDB resale prices relate to property characteristics, time, location, and nearby schools. The relational data sources contain HDB resale transactions, HDB property information, and general school information. The non-relational data sources are GeoJSON datasets for hawker centres and MRT station exits.

## Repository Layout
- `datasets/` contains the datasets obtained from data.gov.sg.
- `docs/` contains the project brief and grading rubric.
- `frontend/` contains the React interface and its tests.
- `src/hdbms/` contains the application code.
  - `api/` contains the Flask endpoints.
  - `cli.py` contains database setup, import, audit, and geocoding commands.
  - `database/` contains connections, sessions, queries, and data operations.
  - `models/` contains data models and SQLAlchemy mappings.
  - `services/` contains application rules and analysis logic.
- `src/tests/` contains automated tests.
- `docs/requirements.md` contains the functional and non-functional requirements.
- `requirements.txt` contains the Python dependencies.

# Tech Stack

- Language: Python 
- Frontend: React and Vite
- API: Flask
- Relational DB: PostgreSQL via SQLAlchemy ORM
- Non-relational DB: MongoDB via PyMongo Driver 
- Charts and interactive maps: Recharts and MapLibre

## Development Commands
- Create a virtual environment: `python -m venv .venv`
- Install Python: `python -m pip install -e .`
- Install frontend: `cd frontend && npm ci`
- Start the API: `flask --app hdbms.api:create_app run --host 127.0.0.1 --port 5000`
- Start React from `frontend/`: `npm run dev`
- Format check: `black --check --line-length 79 src`
- Lint/type-check: `flake8 src && mypy src/hdbms`
- Targeted tests: `pytest src/tests/test_<area>.py -q`
- Full test suite: `pytest -q`
- Frontend tests and build from `frontend/`: `npm test && npm run build`

## Working Principles
- Don't Repeat Yourself (DRY)
- Keep It Simple, Stupid (KISS)
- You Ain't Gonna Need It (YAGNI)
- Use object-oriented design for database layers. Use helper functions when a class adds no value.
- Self-Documenting Code
- PEP8 Formatting Standard

## Constraints
- Get explicit user consent before deleting files/folders or making destructive changes.
