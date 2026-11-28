# Supporting evidence for the report

These two scripts check the distance approximation used by Insights. They are
not part of the application and only read data.

| Script | What it checks | Recorded output | Used in the report |
|---|---|---|---|
| `distance_check.py` | Flat-earth distance against haversine for every mapped block within 5 km of every MRT station (nearest exit), hawker centre and school | `distance_check_output.txt` | Section 3 Insights text and Appendix D.5 (1,255,839 pairs, at most about 5.6 m or 0.113%) |
| `band_sensitivity.py` | Recomputes every Table 5 value (sales, blocks, median price per m², correlation) for Yishun MRT with both distance methods | `band_sensitivity_output.txt` | Section 3 Insights text and Appendix D.5 Table D1 |

## Requirements

- A loaded HDBMS PostgreSQL database (follow the README Quick Start first).
- Python 3.11 or newer with `psycopg` 3 and `numpy`
  (`pip install "psycopg[binary]" numpy`).
- The recorded outputs were produced with Python 3.13, psycopg 3.3.9 and
  numpy 2.5.5 on a local PostgreSQL 16 copy of the supplied data
  (28 November 2026).

## How to run

Run from the project root (the folder that holds `datasets/` and this
`evidence/` folder), passing that folder as the argument:

```
python evidence/distance_check.py .
python evidence/band_sensitivity.py .
```

By default the scripts connect to the project's Docker PostgreSQL
(`127.0.0.1:5432`, user `hdbms`, password from `.env.example`). To use another
database, set `HDBMS_EVIDENCE_DSN`, for example:

```
HDBMS_EVIDENCE_DSN="host=127.0.0.1 port=5432 user=hdbms password=... dbname=hdbms"
```

`distance_check.py` takes a few minutes because it measures every pair. The
output of each script should match its recorded `.txt` file exactly.
