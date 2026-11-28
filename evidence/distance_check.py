"""Compare the Insights flat-earth distance with haversine for every mapped
block within 5 km of every place Insights can analyse: MRT stations (nearest
exit), hawker centres and schools. Read-only."""
import json, math, os, sys
from itertools import groupby
import psycopg

ROOT = sys.argv[1]
M = 111320            # metres per degree, as in hdbms.database.queries
R = 6371008.8         # mean Earth radius, as in the application's haversine


def haversine(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    dn = math.sin((p2 - p1) / 2)
    de = math.sin(math.radians(d - b) / 2)
    return 2 * R * math.asin(math.sqrt(dn * dn + math.cos(p1) * math.cos(p2) * de * de))


def features(name):
    return json.load(open(f"{ROOT}/datasets/{name}"))["features"]


# Defaults to the project's Docker PostgreSQL (compose.yaml, .env.example).
# Set HDBMS_EVIDENCE_DSN to use another copy of the loaded database.
DEFAULT_DSN = ("host=127.0.0.1 port=5432 user=hdbms "
               "password=local-development-owner dbname=hdbms")
DSN = os.environ.get("HDBMS_EVIDENCE_DSN", DEFAULT_DSN)
con = psycopg.connect(DSN)
places = {"MRT stations": {}, "hawker centres": {}, "schools": {}}
for f in features("LTAMRTStationExitGEOJSON.geojson"):
    lon, lat = f["geometry"]["coordinates"]
    places["MRT stations"].setdefault(f["properties"]["STATION_NA"], []).append((lat, lon))
for f in features("HawkerCentresGEOJSON.geojson"):
    lon, lat = f["geometry"]["coordinates"]
    places["hawker centres"].setdefault(f["properties"]["NAME"], []).append((lat, lon))
for name, lat, lon in con.execute(
        "SELECT school_name, latitude::float, longitude::float FROM school_profile "
        "WHERE coordinate_status = 'matched'"):
    places["schools"][name] = [(lat, lon)]
blocks = con.execute("SELECT latitude::float, longitude::float FROM block_coordinate "
                     "WHERE status = 'matched'").fetchall()
for kind, named in places.items():
    pairs, worst, worst_rel = 0, 0.0, 0.0
    for pts in named.values():
        scale = math.cos(math.radians(sum(p[0] for p in pts) / len(pts)))  # same as the app
        for la, lo in blocks:
            h = min(haversine(la, lo, p, q) for p, q in pts)
            if h > 5000:
                continue
            e = min(math.hypot((la - p) * M, (lo - q) * M * scale) for p, q in pts)
            pairs += 1
            worst = max(worst, abs(e - h))
            worst_rel = max(worst_rel, abs(e - h) / h if h > 1 else 0)
    print(f"{kind}: places={len(named)} blocks={len(blocks)} pairs_within_5km={pairs} "
          f"max_abs_diff_m={worst:.1f} max_rel_diff_pct={worst_rel*100:.3f}")
