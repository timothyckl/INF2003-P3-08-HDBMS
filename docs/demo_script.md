# Demonstration Script

## Purpose and duration

This script supports Slides 6, 8, and 9. The complete live demonstration takes
about 2 minutes and 40 seconds. Rehearse the same clicks before recording.

Do not change imported records during the main demonstration. If the group
demonstrates create, update, and delete operations, use a disposable database
copy and record that section separately.

## Preflight

Complete these steps before recording:

1. Run `docker compose up -d --wait` from the repository root.
2. Run `python -m hdbms.cli audit` and keep the 48 of 48 result as evidence.
3. Start Flask on `127.0.0.1:5000`.
4. Start Vite from `frontend/` with `npm run dev`.
5. Open `http://127.0.0.1:5173` in a clean browser tab.
6. Set browser zoom to 100 percent.
7. Use a 1440 by 900 or larger recording area.
8. Close personal tabs, notifications, password tools, and unrelated windows.
9. Make sure that the comparison selection is empty.
10. Make sure that the Admin page is signed out.

## Segment 1. Relational search and detail

Target time: 35 seconds

1. Open Explore.
2. Select `YISHUN` in the Town filter.
3. Point to the result count and the first sale card.
4. State that filtering and paging run in PostgreSQL.
5. Point to resale price, floor area, and price per square metre.
6. Open `666 YISHUN AVE 4`.
7. Point to the transaction, optional property, and nearby sections.

Narration:

Explore searches 240,807 historical transactions through the reusable
`sale_details` view. The detail page keeps sale facts, optional property facts,
and nearby status separate. A missing property row does not remove a sale.

## Segment 2. Guided place search and map

Target time: 40 seconds

1. Return to Explore.
2. Choose the `Admiralty MRT Station` example.
3. State that place-name search finds HDB blocks within 1 km.
4. Select Map.
5. Point to the HDB, school, MRT-exit, and hawker-centre controls.
6. Point to the 2 km radius and the layer counts.
7. Select one visible HDB cluster or marker if recording time permits.

Narration:

PostgreSQL provides HDB and school coordinates. MongoDB uses `$geoNear` on
`2dsphere` indexes for MRT exits and hawker centres. The service layer combines
the records. Distances are straight-line distances, not routes.

## Segment 3. Comparison

Target time: 30 seconds

1. Switch back to Results.
2. Add the first two sales to comparison.
3. Select Compare selected.
4. Point to the common 1 km nearby radius.
5. Point to the signed price, price-per-square-metre, area, and lease changes.

Narration:

Compare keeps the selected order and uses Sale 1 as the reference. The summary
shows signed differences and factual labels. It does not decide which sale is
best for every buyer.

## Segment 4. Trends

Target time: 20 seconds

1. Open Trends.
2. Keep Month selected.
3. Point to the 240,807 sales and 117 months.
4. Point to the mean and median lines.
5. State the endpoint median change from S$405,000 to S$640,000.

Narration:

PostgreSQL groups the transactions and calculates the median with
`percentile_cont`. The 58.0 percent endpoint increase does not adjust for
changes in the types of flats sold.

## Segment 5. Insights

Target time: 35 seconds

1. Open Insights.
2. Choose `Admiralty MRT Station`.
3. Point to included sales, included blocks, coverage, and reliable groups.
4. Read the observed-result sentence.
5. Scroll to the distance table if recording time permits.
6. Open Technical details and point to correlation.

Narration:

The analysis uses fixed distance bands and needs 30 sales from five blocks in
each reliable group. The nearest group records a 0.9 percent higher median
price per square metre. The result is an association, not causal evidence.

## Segment 6. Administration

Target time: 20 seconds

1. Open Admin.
2. State that viewers cannot change source records.
3. Sign in only if the screen recording does not reveal the password.
4. Show the five dataset choices and the record browser.
5. Open one record and point to the field form and JSON view.
6. Do not save or delete a project-database record.

Narration:

The service layer enforces the administrator session and CSRF token before a
write. Imports and administrator changes share validation. Failed database
operations roll back.

## Optional CRUD recording

Use a disposable database copy for this segment. Do not use the imported
project databases.

1. Create a generated test record.
2. Show that an invalid edit is rejected.
3. Save one valid edit.
4. Delete only the generated test record after explicit confirmation.
5. Show that the record no longer appears.

Narration:

The same repository and service path supports create, read, update, and delete
operations for PostgreSQL and MongoDB records. Validation acts before saving,
and database constraints protect relational integrity.

## Backup plan

Keep these files open before recording:

- `figures/explore.png`
- `figures/compare.png`
- `figures/map.png`
- `figures/trends.png`
- `figures/insights.png`
- `figures/mobile.png`

If the live map fails, use the final map screenshot and explain the four
layers. If a database stops, use the benchmark and audit results. Do not spend
recording time repairing a service.

## Final rehearsal record

Record these values after the last rehearsal:

| Item | Final value |
|---|---|
| Total video duration | Fill after rehearsal |
| Segment 1 duration | Fill after rehearsal |
| Segment 2 duration | Fill after rehearsal |
| Segment 3 duration | Fill after rehearsal |
| Segment 4 duration | Fill after rehearsal |
| Segment 5 duration | Fill after rehearsal |
| Segment 6 duration | Fill after rehearsal |
| Backup screenshots tested | Yes or no |
| Every member visible and named | Yes or no |
