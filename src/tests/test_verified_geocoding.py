"""Verified block matching and atomic writes use isolated test data."""

import hashlib
import json
from decimal import Decimal

import pytest

from hdbms.database.locations import LocationRepository
from hdbms.database.records import RecordRepository
from hdbms.models.schema import BlockCoordinate
from hdbms.services.administration import AdministrationService
from hdbms.services.verified_geocoding import (
    HdbFootprints,
    PinnedOneMapCandidates,
    SOURCE_FULL_SHA256,
    VerifiedBlockResolver,
    verify_review_manifest,
)


def footprint(postal, outer, holes=(), block="406", object_id=1):
    return {
        "type": "Feature",
        "properties": {
            "BLK_NO": block,
            "POSTAL_COD": postal,
            "OBJECTID": object_id,
        },
        "geometry": {
            "type": "Polygon",
            "coordinates": [outer, *holes],
        },
    }


def square(west, south, east, north):
    return [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
    ]


def catalog(tmp_path, features):
    path = tmp_path / "footprints.geojson"
    raw = json.dumps(
        {"type": "FeatureCollection", "features": features}
    ).encode()
    path.write_bytes(raw)
    return HdbFootprints(path, hashlib.sha256(raw).hexdigest())


def candidate(postal, latitude, longitude, **changes):
    result = dict(
        BLK_NO="406",
        ROAD_NAME="ANG MO KIO AVENUE 10",
        POSTAL=postal,
        LATITUDE=str(latitude),
        LONGITUDE=str(longitude),
    )
    result.update(changes)
    return result


def resolver(tmp_path, footprints, candidates):
    query = "406 ANG MO KIO AVE 10"
    path = tmp_path / "candidates.json"
    raw = json.dumps(
        {
            "type": "OneMapCachedResults",
            "lookups": [
                {
                    "query": query,
                    "cache_sha256": "a" * 64,
                    "results": candidates,
                }
            ],
        }
    ).encode()
    path.write_bytes(raw)
    return VerifiedBlockResolver(
        PinnedOneMapCandidates(path, hashlib.sha256(raw).hexdigest()),
        footprints,
    )


def block():
    return dict(
        block_id=1,
        blk_no="406",
        street_name="ANG MO KIO AVE 10",
        lookup_address="406 ANG MO KIO AVE 10",
        sales=1,
    )


def test_only_postal_matched_point_inside_wgs84_footprint_is_supported(
    tmp_path,
):
    footprints = catalog(
        tmp_path,
        [
            footprint(
                "560406",
                square(103.799, 1.299, 103.801, 1.301),
                holes=[square(103.8004, 1.3004, 103.8006, 1.3006)],
            )
        ],
    )
    candidates = [
        candidate("560406", "1.300000004", "103.800000004"),
        candidate("560406", 1.302, 103.8),
        candidate("560406", 1.3005, 103.8005),
        candidate("999999", 1.3, 103.8),
        candidate("560406", 1.3, 103.8, ROAD_NAME="OTHER ROAD"),
    ]
    review = resolver(tmp_path, footprints, candidates).review(block())
    assert review["status"] == "matched"
    assert review["proposed"] == dict(
        postal="560406",
        hdb_object_id=1,
        latitude="1.30000000",
        longitude="103.80000000",
    )
    assert [item["reason"] for item in review["candidates"]] == [
        "supported",
        "no_footprint_match",
        "no_footprint_match",
        "no_footprint_match",
        "different_block_or_street",
    ]


def test_two_distinct_points_inside_same_footprint_remain_ambiguous(
    tmp_path,
):
    footprints = catalog(
        tmp_path,
        [footprint("560406", square(103.799, 1.299, 103.801, 1.301))],
    )
    review = resolver(
        tmp_path,
        footprints,
        [
            candidate("560406", 1.3001, 103.8001),
            candidate("560406", 1.3008, 103.8008),
        ],
    ).review(block())
    assert review["status"] == "ambiguous"
    assert review["proposed"] is None
    assert [c["reason"] for c in review["candidates"]] == [
        "supported",
        "supported",
    ]


def test_distinct_raw_points_are_not_collapsed_by_storage_precision(
    tmp_path,
):
    footprints = catalog(
        tmp_path,
        [footprint("560406", square(103.799, 1.299, 103.801, 1.301))],
    )
    review = resolver(
        tmp_path,
        footprints,
        [
            candidate("560406", "1.300000001", "103.800000001"),
            candidate("560406", "1.300000002", "103.800000002"),
        ],
    ).review(block())
    assert review["status"] == "ambiguous"


def test_storage_precision_must_keep_point_inside_footprint(tmp_path):
    footprints = catalog(
        tmp_path,
        [
            footprint(
                "560406",
                square("103.799", "1.299", "103.8000000065", "1.301"),
            )
        ],
    )
    review = resolver(
        tmp_path,
        footprints,
        [candidate("560406", "1.3", "103.800000006")],
    ).review(block())
    assert review["status"] == "ambiguous"
    assert review["candidates"][0]["reason"] == "no_footprint_match"


def test_multipolygon_excludes_boundaries_and_reversed_coordinates(tmp_path):
    feature = footprint("560406", square(103.799, 1.299, 103.8, 1.3))
    feature["geometry"] = {
        "type": "MultiPolygon",
        "coordinates": [
            [square(103.799, 1.299, 103.8, 1.3)],
            [square(103.801, 1.301, 103.802, 1.302)],
        ],
    }
    footprints = catalog(tmp_path, [feature])
    review = resolver(
        tmp_path,
        footprints,
        [
            candidate("560406", 1.3015, 103.8015),
            candidate("560406", 1.3, 103.8),
            candidate("560406", 103.8015, 1.3015),
        ],
    ).review(block())
    assert review["status"] == "matched"
    assert [row["reason"] for row in review["candidates"]] == [
        "supported",
        "no_footprint_match",
        "invalid_coordinate",
    ]


def test_checksum_and_coordinate_reference_system_are_required(tmp_path):
    path = tmp_path / "footprints.geojson"
    raw = json.dumps(
        {
            "type": "FeatureCollection",
            "crs": {"type": "name", "properties": {"name": "EPSG:3414"}},
            "features": [],
        }
    ).encode()
    path.write_bytes(raw)
    with pytest.raises(ValueError, match="checksum"):
        HdbFootprints(path, "0" * 64)
    with pytest.raises(ValueError, match="WGS84"):
        HdbFootprints(path, hashlib.sha256(raw).hexdigest())


def test_review_manifest_rejects_cache_or_plan_drift(tmp_path):
    footprints = catalog(
        tmp_path,
        [footprint("560406", square(103.799, 1.299, 103.801, 1.301))],
    )
    review_resolver = resolver(
        tmp_path, footprints, [candidate("560406", 1.3, 103.8)]
    )
    review = review_resolver.review(block())
    manifest = tmp_path / "review.json"
    manifest.write_text(
        json.dumps(
            {
                "source_dataset_id": ("d_16b157c52ed637edd6ba1232e026258d"),
                "source_full_sha256": SOURCE_FULL_SHA256,
                "footprint_sha256": footprints.sha256,
                "onemap_candidates_sha256": review_resolver.candidates.sha256,
                "blocks": [review],
            }
        )
    )
    verify_review_manifest(
        manifest, footprints, review_resolver.candidates, [review]
    )
    changed = dict(review, cache_sha256="0" * 64)
    with pytest.raises(ValueError, match="review has changed"):
        verify_review_manifest(
            manifest, footprints, review_resolver.candidates, [changed]
        )


def test_verified_writes_are_atomic_and_leave_other_blocks_unresolved(
    db, auth, signed_in, transaction
):
    administration = AdministrationService(RecordRepository(db), auth)
    sale = administration.save("transactions", transaction)
    assert sale > 0
    with db.session.begin() as session:
        session.add(
            BlockCoordinate(
                block_id=1,
                lookup_address="406 ANG MO KIO AVE 10",
                source="OneMap",
                status="ambiguous",
            )
        )
    repository = LocationRepository(db)
    target = repository.ambiguous_sold_blocks()
    assert len(target) == 1 and target[0]["sales"] == 1
    review = dict(
        target[0],
        status="matched",
        proposed=dict(latitude="1.30000000", longitude="103.80000000"),
    )
    stale = dict(review, block_id=999)
    with pytest.raises(ValueError, match="has changed"):
        repository.apply_verified_block_matches([review, stale])
    assert repository.coordinate_status("blocks", 1)["status"] == ("ambiguous")
    assert repository.apply_verified_block_matches([review]) == 1
    assert repository.block_coordinate(1) == dict(
        latitude=1.3, longitude=103.8
    )
    with db.session() as session:
        row = session.get(BlockCoordinate, 1)
        assert row.latitude == Decimal("1.30000000")
        assert row.source == "OneMap + HDB Existing Building"
