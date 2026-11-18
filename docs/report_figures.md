# Report Figures and Captions

## Use

This file contains the approved figure set for the report and presentation.
Keep each caption with its figure. Crop a screenshot only when the crop keeps
the interface context and the evidence named in the caption.

## Figure 1. System architecture

```mermaid
flowchart LR
    U[Viewer or administrator] --> R[React and Vite interface]
    R -->|HTTP and JSON| F[Flask API]
    F --> S[Application services]
    S --> V[Validation and authorization]
    S --> Q[Analysis and combination rules]
    V --> D[Database repositories]
    Q --> D
    D -->|SQLAlchemy| P[(PostgreSQL)]
    D -->|PyMongo| M[(MongoDB)]
    P --> PR[Sales, properties, schools, and coordinates]
    M --> MR[MRT exits and hawker centres]
```

Caption: The four application layers separate presentation, HTTP handling,
application rules, and persistence. Services combine PostgreSQL records with
MongoDB proximity results without a cross-database foreign key.

## Figure 2. Final relational design

Use the BCNF diagram in
[the normalisation record](erds/normalisation_erd.md#boyce-codd-normal-form-bcnf).

Caption: The final relational design stores each supported fact once. Optional
property information preserves transactions for blocks without a matching
property row, while child tables remove repeated contact, leader, language,
and dwelling-stock groups.

## Figure 3. MongoDB document design

Use one redacted document from each collection. Keep the source identifier,
Point geometry, name, and source properties. Do not include unrelated MongoDB
metadata.

```json
{
  "source_id": "<source identifier>",
  "geometry": {
    "type": "Point",
    "coordinates": [103.8, 1.4]
  },
  "properties": {
    "station_name": "<station name>",
    "exit_code": "<exit code>"
  }
}
```

Caption: Each GeoJSON feature becomes one MongoDB document. A `2dsphere`
index on `geometry` supports ordered `$geoNear` queries in the user workflow.

## Figure 4. Guided exploration

![Explore search, filters, and sale cards](figures/explore.png)

Caption: Explore combines guided search, examples, filters, shareable state,
and sale cards. Each card presents price, price per square metre, and property
facts before the user opens details or adds a sale to comparison.

## Figure 5. Side-by-side comparison

![Comparison summary with signed differences](figures/compare.png)

Caption: Compare uses the first selected sale as a reference and shows signed
differences for each later sale. Factual labels identify values such as the
lowest price without claiming that one home is universally better.

## Figure 6. Cross-database map

![Interactive map with HDB and amenity layers](figures/map.png)

Caption: The map combines PostgreSQL HDB and school coordinates with MongoDB
MRT exits and hawker centres. The radius control limits amenity markers around
the filtered HDB blocks.

## Figure 7. Historical trend analysis

![Monthly resale price trend](figures/trends.png)

Caption: Trends uses SQL aggregation to show mean and median resale prices for
117 months. The figures table retains the exact counts and values behind the
chart.

## Figure 8. Amenity and price analysis

![Admiralty MRT Station Insights result](figures/insights.png)

Caption: Insights reports 35,163 sales within 5 km of Admiralty MRT Station,
99.98 percent map coverage, and four reliable distance groups. The nearest
group recorded a 0.9 percent higher median price per square metre than the
farthest group.

## Figure 9. Responsive interface

![Explore at a 390 pixel viewport](figures/mobile.png)

Caption: The 390 pixel layout keeps the search, examples, filters, results,
and mobile navigation readable without horizontal overflow in the main
content.

## Figure 10. Verification summary

Use this table as a report table or presentation graphic:

| Evidence | Result |
|---|---:|
| Backend tests | 378 passed |
| Frontend tests | 111 passed |
| Safe database integration tests | 18 passed |
| Source and database audit | 48 of 48 passed |
| Mapped resale transactions | 240,770 of 240,807 |
| Lighthouse accessibility | 100 on four main pages |
| Lighthouse best practices | 100 on four main pages |
| Production dependency audit | Zero vulnerabilities |

Caption: Automated, integration, browser, audit, and static quality checks
cover the application from source validation to rendered user workflows.

## Figure selection by page limit

If the 10-page report cannot contain every figure, keep these figures in the
main report:

1. System architecture
2. Final relational design
3. MongoDB document design
4. Comparison or map workflow
5. Insights result
6. Verification summary

Move the other interface screenshots to the appendix. The presentation can
use all screenshots because it does not share the report page limit.
