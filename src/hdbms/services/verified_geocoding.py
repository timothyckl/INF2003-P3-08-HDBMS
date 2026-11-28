"""Review ambiguous blocks against pinned HDB building footprints."""

import hashlib
import json
import re
from decimal import Decimal, InvalidOperation
from typing import Any

from hdbms.services.geocoding import normalise_address

COORDINATE_PRECISION = Decimal("0.00000001")
SOURCE_DATASET = "d_16b157c52ed637edd6ba1232e026258d"
SOURCE_FULL_SHA256 = (
    "7c987511548de3a82da403cabca02702031e02ade8703a9e401417883dfeb702"
)
PINNED_FOOTPRINT_SHA256 = (
    "c2d1a60950132cdd9cbf8fedaf840d3167eb144cdf0ce432c6b39e8e48fcc5db"
)
PINNED_ONEMAP_SHA256 = (
    "519ff8ed10a2db1a598aa6951676ba416e6e0787dd0d2f7fdc0c83fe60130d8f"
)


def _coordinate(value, limit):
    try:
        number = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError("Invalid geographical coordinate.") from None
    if not number.is_finite() or abs(number) > limit:
        raise ValueError("Invalid geographical coordinate.")
    return number


def _ring(points):
    if len(points) < 4:
        raise ValueError("A footprint ring needs at least four points.")
    ring = tuple(
        (_coordinate(point[0], 180), _coordinate(point[1], 90))
        for point in points
    )
    if ring[0] != ring[-1]:
        raise ValueError("A footprint ring must be closed.")
    return ring


def _polygons(geometry):
    kind = geometry.get("type")
    if kind == "Polygon":
        polygons = [geometry["coordinates"]]
    elif kind == "MultiPolygon":
        polygons = geometry["coordinates"]
    else:
        raise ValueError("HDB footprint must be a polygon.")
    if not polygons:
        raise ValueError("HDB footprint has no polygons.")
    result = []
    for polygon in polygons:
        if not polygon:
            raise ValueError("HDB footprint has an empty polygon.")
        result.append(tuple(_ring(ring) for ring in polygon))
    return tuple(result)


def _ring_position(longitude, latitude, ring):
    """Return inside, outside, or boundary using GeoJSON longitude first."""
    inside = False
    for index, (x2, y2) in enumerate(ring):
        x1, y1 = ring[index - 1]
        cross = (longitude - x1) * (y2 - y1) - (latitude - y1) * (x2 - x1)
        if (
            cross == 0
            and min(x1, x2) <= longitude <= max(x1, x2)
            and (min(y1, y2) <= latitude <= max(y1, y2))
        ):
            return "boundary"
        if (y1 > latitude) != (y2 > latitude):
            crossing = x1 + (x2 - x1) * (latitude - y1) / (y2 - y1)
            if longitude < crossing:
                inside = not inside
    return "inside" if inside else "outside"


def _contains(longitude, latitude, polygons):
    for polygon in polygons:
        if _ring_position(longitude, latitude, polygon[0]) != "inside":
            continue
        if all(
            _ring_position(longitude, latitude, hole) == "outside"
            for hole in polygon[1:]
        ):
            return True
    return False


class HdbFootprints:
    """A checksum-pinned WGS84 subset of official HDB building polygons."""

    def __init__(self, path, expected_sha256):
        raw = path.read_bytes()
        self.sha256 = hashlib.sha256(raw).hexdigest()
        if self.sha256 != expected_sha256:
            raise ValueError("HDB footprint checksum does not match.")
        source = json.loads(raw)
        if source.get("type") != "FeatureCollection" or "crs" in source:
            raise ValueError("Expected GeoJSON in default WGS84 coordinates.")
        self.by_address: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for feature in source["features"]:
            properties = feature["properties"]
            block = str(properties["BLK_NO"]).upper()
            postal = str(properties["POSTAL_COD"])
            if not re.fullmatch(r"[0-9]{6}", postal):
                raise ValueError("HDB footprint has an invalid postal code.")
            key = block, postal
            self.by_address.setdefault(key, []).append(
                {
                    "object_id": properties["OBJECTID"],
                    "polygons": _polygons(feature["geometry"]),
                }
            )

    def matching(self, block, postal, latitude, longitude):
        return [
            feature["object_id"]
            for feature in self.by_address.get((block.upper(), postal), [])
            if _contains(longitude, latitude, feature["polygons"])
            and _contains(
                longitude.quantize(COORDINATE_PRECISION),
                latitude.quantize(COORDINATE_PRECISION),
                feature["polygons"],
            )
        ]


class PinnedOneMapCandidates:
    """The 24 cached OneMap responses retained for reproducible review."""

    def __init__(self, path, expected_sha256):
        raw = path.read_bytes()
        self.sha256 = hashlib.sha256(raw).hexdigest()
        if self.sha256 != expected_sha256:
            raise ValueError("OneMap candidate checksum does not match.")
        source = json.loads(raw)
        if source.get("type") != "OneMapCachedResults":
            raise ValueError("Unexpected OneMap candidate format.")
        self.by_query = {row["query"]: row for row in source["lookups"]}
        if len(self.by_query) != len(source["lookups"]):
            raise ValueError("OneMap lookups must have distinct queries.")

    def lookup(self, query):
        row = self.by_query[query]
        return row["cache_sha256"], row["results"]


class VerifiedBlockResolver:
    """Produce a review plan; never fetch or change coordinates."""

    def __init__(self, candidates, footprints):
        self.candidates = candidates
        self.footprints = footprints

    def review(self, block):
        query = block["lookup_address"]
        cache_sha256, candidates = self.candidates.lookup(query)
        evidence: list[dict[str, Any]] = []
        supported: dict[tuple[Decimal, Decimal, int], dict[str, Any]] = {}
        for index, candidate in enumerate(candidates):
            entry = {
                "index": index,
                "postal": str(candidate.get("POSTAL") or ""),
                "building": candidate.get("BUILDING") or "",
                "latitude": str(candidate.get("LATITUDE") or ""),
                "longitude": str(candidate.get("LONGITUDE") or ""),
            }
            evidence.append(entry)
            if normalise_address(candidate.get("BLK_NO") or "") != (
                normalise_address(block["blk_no"])
            ) or normalise_address(candidate.get("ROAD_NAME") or "") != (
                normalise_address(block["street_name"])
            ):
                entry["reason"] = "different_block_or_street"
                continue
            postal = str(entry["postal"])
            if not re.fullmatch(r"[0-9]{6}", postal):
                entry["reason"] = "no_postal_code"
                continue
            try:
                latitude = _coordinate(entry["latitude"], 90)
                longitude = _coordinate(entry["longitude"], 180)
            except ValueError:
                entry["reason"] = "invalid_coordinate"
                continue
            matches = self.footprints.matching(
                block["blk_no"], postal, latitude, longitude
            )
            if len(matches) != 1:
                entry["reason"] = (
                    "no_footprint_match"
                    if not matches
                    else "multiple_footprints"
                )
                continue
            point = {
                "postal": postal,
                "hdb_object_id": matches[0],
                "latitude": str(latitude.quantize(COORDINATE_PRECISION)),
                "longitude": str(longitude.quantize(COORDINATE_PRECISION)),
            }
            entry["reason"] = "supported"
            entry["hdb_object_id"] = matches[0]
            supported[(latitude, longitude, matches[0])] = point
        proposed = (
            next(iter(supported.values())) if len(supported) == 1 else None
        )
        return {
            "block_id": block["block_id"],
            "blk_no": block["blk_no"],
            "street_name": block["street_name"],
            "lookup_address": query,
            "sales": block["sales"],
            "cache_sha256": cache_sha256,
            "status": "matched" if proposed else "ambiguous",
            "proposed": proposed,
            "candidates": evidence,
        }

    def plan(self, repository):
        return [
            self.review(block) for block in repository.ambiguous_sold_blocks()
        ]


def verify_review_manifest(path, footprints, candidates, plan):
    manifest = json.loads(path.read_text())
    if (
        manifest.get("source_dataset_id") != SOURCE_DATASET
        or manifest.get("source_full_sha256") != SOURCE_FULL_SHA256
        or manifest.get("footprint_sha256") != footprints.sha256
        or manifest.get("onemap_candidates_sha256") != candidates.sha256
        or manifest.get("blocks") != plan
    ):
        raise ValueError("Verified geocoding review has changed.")
    return manifest
