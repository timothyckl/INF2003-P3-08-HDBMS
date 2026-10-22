"""Resumable OneMap address lookup, used only during preparation."""

import hashlib
import json
import logging
import re
import time
from pathlib import Path

import requests

logger = logging.getLogger(__name__)

ROAD_WORDS = {
    "AVE": "AVENUE",
    "RD": "ROAD",
    "ST": "STREET",
    "DR": "DRIVE",
    "CRES": "CRESCENT",
    "CTRL": "CENTRAL",
    "CTR": "CENTRE",
    "CL": "CLOSE",
    "PL": "PLACE",
    "TER": "TERRACE",
    "GDN": "GARDEN",
    "GDNS": "GARDENS",
    "HTS": "HEIGHTS",
    "BT": "BUKIT",
    "JLN": "JALAN",
    "LOR": "LORONG",
    "UPP": "UPPER",
    "NTH": "NORTH",
    "STH": "SOUTH",
    "KG": "KAMPONG",
    "PK": "PARK",
    "IND": "INDUSTRIAL",
    "MKT": "MARKET",
    "SQ": "SQUARE",
    "TG": "TANJONG",
    "CWEALTH": "COMMONWEALTH",
}


def normalise_address(value):
    value = re.sub(r"\bST\.(?=\s)", "SAINT", value.upper())
    words = re.sub(r"[^A-Z0-9\s]", "", value).split()
    return " ".join(ROAD_WORDS.get(w, w) for w in words)


def normalise_school_name(value):
    return " ".join(value.upper().split())


class Geocoder:
    def __init__(self, api_key, cache: Path):
        self.api_key = api_key
        self.cache = cache
        self.cache.mkdir(parents=True, exist_ok=True)
        self.http = requests.Session()

    def search(self, query, refresh=False):
        path = self.cache / (
            hashlib.sha256(query.encode()).hexdigest() + ".json"
        )
        if path.exists() and not refresh:
            return json.loads(path.read_text())
        if not self.api_key:
            raise PermissionError("ONEMAP_API_KEY is not configured.")
        results = []
        page = 1
        while True:
            for attempt in range(4):
                try:
                    response = self.http.get(
                        "https://www.onemap.gov.sg/api/common/elastic/search",
                        headers={"Authorization": self.api_key},
                        params={
                            "searchVal": query,
                            "returnGeom": "Y",
                            "getAddrDetails": "Y",
                            "pageNum": page,
                        },
                        timeout=20,
                    )
                    if response.status_code in {401, 403}:
                        logger.error(
                            "OneMap authentication failed (HTTP %s).",
                            response.status_code,
                        )
                        raise PermissionError("OneMap authentication failed.")
                    if (
                        response.status_code == 429
                        or response.status_code >= 500
                    ):
                        if attempt == 3:
                            logger.error(
                                "OneMap lookup failed after retries "
                                "(HTTP %s).",
                                response.status_code,
                            )
                        time.sleep(2**attempt)
                        continue
                    response.raise_for_status()
                    data = response.json()
                    if data.get("error"):
                        logger.error("OneMap rejected the request token.")
                        raise PermissionError(
                            "OneMap rejected the request token."
                        )
                    break
                except requests.RequestException as exc:
                    if attempt == 3:
                        logger.error(
                            "OneMap lookup failed after retries (%s).",
                            type(exc).__name__,
                        )
                        raise RuntimeError("OneMap lookup failed.") from None
                    time.sleep(2**attempt)
            else:
                raise RuntimeError("OneMap is temporarily unavailable.")
            results.extend(data.get("results", []))
            if page >= int(data.get("totalNumPages", 0)):
                break
            page += 1
            time.sleep(0.1)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(results))
        temporary.replace(path)
        time.sleep(0.1)
        return results

    def match(
        self,
        query,
        block=None,
        street=None,
        postal=None,
        address=None,
        names=(),
        refresh=False,
    ):
        candidates = self.search(query, refresh=refresh)
        accepted = []
        for candidate in candidates:
            if postal:
                matches = candidate.get("POSTAL") == postal
            else:
                matches = normalise_address(
                    candidate.get("BLK_NO", "")
                ) == normalise_address(block or "") and normalise_address(
                    candidate.get("ROAD_NAME", "")
                ) == normalise_address(
                    street or ""
                )
            if matches:
                try:
                    latitude = float(candidate["LATITUDE"])
                    longitude = float(candidate["LONGITUDE"])
                except (KeyError, TypeError, ValueError):
                    continue
                if -90 <= latitude <= 90 and -180 <= longitude <= 180:
                    accepted.append((candidate, latitude, longitude))
        unique = {(lat, lon) for _, lat, lon in accepted}
        if len(unique) > 1 and block and street:
            expected_address = normalise_address(f"{block} {street}")
            postal_locations = set()
            for candidate, lat, lon in accepted:
                postal_code = str(candidate.get("POSTAL") or "")
                candidate_address = normalise_address(
                    candidate.get("ADDRESS") or ""
                )
                if (
                    re.fullmatch(r"[0-9]{6}", postal_code)
                    and candidate_address.startswith(expected_address + " ")
                    and candidate_address.endswith(f"SINGAPORE {postal_code}")
                ):
                    postal_locations.add((lat, lon))
            if len(postal_locations) == 1:
                unique = postal_locations
        if len(unique) > 1 and postal and address and names:
            expected_names = {normalise_school_name(name) for name in names}
            expected_address = normalise_address(address)
            school_locations = {
                (lat, lon)
                for candidate, lat, lon in accepted
                if normalise_school_name(candidate.get("BUILDING") or "")
                in expected_names
                and normalise_address(
                    f"{candidate.get('BLK_NO') or ''} "
                    f"{candidate.get('ROAD_NAME') or ''}"
                )
                == expected_address
            }
            if len(school_locations) == 1:
                unique = school_locations
        if len(unique) == 1:
            latitude, longitude = unique.pop()
            return dict(
                status="matched", latitude=latitude, longitude=longitude
            )
        return dict(
            status="ambiguous" if accepted else "missing",
            latitude=None,
            longitude=None,
        )

    def prepare(
        self, repository, limit=None, retry=False, progress=print, kind="all"
    ):
        targets = repository.targets(kind)
        counts: dict[str, int] = {}
        processed = 0
        for category, identifier, query, criteria in targets:
            existing = repository.coordinate_status(category, identifier)
            if existing and existing["lookup_address"] == query:
                if existing["status"] == "matched" or (
                    existing["status"] not in {"pending", "failed"}
                    and not retry
                ):
                    continue
            if limit is not None and processed >= limit:
                break
            try:
                result = self.match(
                    query,
                    refresh=retry
                    or bool(
                        existing
                        and existing["status"] in {"pending", "failed"}
                    ),
                    **criteria,
                )
            except RuntimeError:
                result = dict(status="failed", latitude=None, longitude=None)
            repository.save_coordinate(category, identifier, query, result)
            counts[result["status"]] = counts.get(result["status"], 0) + 1
            processed += 1
            if processed % 100 == 0:
                progress(f"Processed {processed} locations: {counts}")
        return counts
