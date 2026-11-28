"""Recompute the Table 5 Insights results for Yishun MRT with haversine
distances instead of the flat-earth approximation. Read-only."""
import json, math, os, sys, statistics
import psycopg
import numpy as np

ROOT = sys.argv[1]
M, R = 111320, 6371008.8
BANDS = (500, 1000, 2000, 5000)
exits = [f["geometry"]["coordinates"] for f in
         json.load(open(f"{ROOT}/datasets/LTAMRTStationExitGEOJSON.geojson"))["features"]
         if f["properties"]["STATION_NA"] == "YISHUN MRT STATION"]
pts = [(lat, lon) for lon, lat in exits]
scale = math.cos(math.radians(sum(p[0] for p in pts) / len(pts)))


def hav(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    dn, de = math.sin((p2 - p1) / 2), math.sin(math.radians(d - b) / 2)
    return 2 * R * math.asin(math.sqrt(dn * dn + math.cos(p1) * math.cos(p2) * de * de))


def flat(a, b, c, d):
    return math.hypot((a - c) * M, (b - d) * M * scale)


def median(v):
    return float(np.percentile(v, 50))


# Defaults to the project's Docker PostgreSQL (compose.yaml, .env.example).
# Set HDBMS_EVIDENCE_DSN to use another copy of the loaded database.
DEFAULT_DSN = ("host=127.0.0.1 port=5432 user=hdbms "
               "password=local-development-owner dbname=hdbms")
DSN = os.environ.get("HDBMS_EVIDENCE_DSN", DEFAULT_DSN)
con = psycopg.connect(DSN)
for label, where in [("All towns and flats", ""),
                     ("Yishun, 4-room, from Jan 2020",
                      "AND s.town='YISHUN' AND s.flat_type='4 ROOM' AND s.registration_month>='2020-01'")]:
    rows = con.execute(
        "SELECT s.block_id, c.latitude::float, c.longitude::float, s.resale_price::float, "
        f"s.price_per_sqm::float FROM sale_details s JOIN block_coordinate c ON c.block_id = s.block_id "
        f"WHERE c.status = 'matched' {where}").fetchall()
    print(label)
    for name, fn in (("flat-earth", flat), ("haversine", hav)):
        cache, bands, blocks = {}, {i: [] for i in range(4)}, {}
        for b, la, lo, price, psm in rows:
            if b not in cache:
                cache[b] = min(fn(la, lo, p, q) for p, q in pts)
            d = cache[b]
            if d > BANDS[-1]:
                continue
            i = next(k for k, lim in enumerate(BANDS) if d <= lim)
            bands[i].append((b, psm))
            blocks.setdefault(b, []).append(psm)
        xs = [cache[b] for b in blocks]
        ys = [median(v) for v in blocks.values()]
        r = float(np.corrcoef(xs, ys)[0, 1])
        cells = []
        for i in range(4):
            v = bands[i]
            cells.append(f"{len(v)}/{len({b for b, _ in v})}/" +
                         (f"{median([p for _, p in v]):.2f}" if v else "-"))
        print(f"  {name:10s} " + "  ".join(cells) + f"  r={r:.3f}")
