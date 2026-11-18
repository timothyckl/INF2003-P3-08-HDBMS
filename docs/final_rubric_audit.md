# Final Rubric and Requirement Audit

## Audit result

The implementation covers every base functional, MongoDB integration, and
non-functional requirement. The evidence supports the excellent band for
project quality and implementation. The final mark still depends on the
submitted report, slides, video, and peer review.

Use this audit after every report or slide revision. A requirement is complete
only when the implementation and its visible evidence agree.

## Rubric audit

| Rubric area | Weight | Current evidence | Final control |
|---|---:|---|---|
| Project proposal | 10% | Clear application, datasets, architecture, ERD, plan, and ownership | Explain the change from planned Streamlit to completed React |
| Presentation | 25% | Timed 12-slide plan, all-member assignments, demo script, and final figures | Confirm speakers and keep the video below 10 minutes |
| Final report | 25% | A 2,475-word draft, evidence pack, figures, findings, limits, and references | Apply the XSite template and make sure that the body stays within 10 pages |
| Project quality and implementation | 40% | Five datasets, two meaningful databases, complete workflows, advanced queries, protected CRUD, tests, audit, and performance evidence | Demonstrate both databases and the combined workflow |

## Extra-credit audit

| Extra-credit area | Evidence | Status |
|---|---|---|
| Innovative idea | Buyer journey from search to comparison and amenity-price analysis | Covered |
| Advanced SQL | Views, outer joins, scalar and table subqueries, medians, correlation, constraints, and plans | Covered |
| Advanced NoSQL | Per-feature documents, validation, `2dsphere`, `$geoNear`, and plan evidence | Covered |
| Data analytics | Fixed distance bands, reliability rules, medians, coverage, and block-level correlation | Covered |
| Advanced interface | Guided search, comparison differences, charts, interactive map, responsive layout, and motion | Covered |
| Accessibility | Keyboard controls, labels, focus, live states, and 100 Lighthouse score | Covered |
| Reproducibility | Audit, correction records, benchmark, setup commands, and package script | Covered |

Extra credit is a grader decision. The presentation must explain the relevance
of each technique. Technology names alone do not prove advanced work.

## Functional requirements

| ID | Requirement | Implementation evidence | Status |
|---|---|---|---|
| FR-01 | Search resale transactions | Explore and `GET /api/transactions` | Covered |
| FR-02 | Filter by transaction and property facts | `TransactionFilters`, SQL filters, and shareable URLs | Covered |
| FR-03 | Compare flats or locations | Two-to-four sale comparison and common nearby radius | Covered |
| FR-04 | Show property details and preserve missing matches | Outer join, sale details, and unavailable labels | Covered |
| FR-05 | Show resale price trends | Monthly and town charts, tables, mean, and median | Covered |
| FR-06 | Provide an interactive map | MapLibre Explore map | Covered |
| FR-07 | Show HDB, school, MRT, and hawker layers | Four layer controls and markers | Covered |
| FR-08 | Inspect amenities within a radius and show distance | Nearby endpoint, radius controls, and distance lists | Covered |
| FR-09 | Combine proximity, prices, and property analysis | Details, Compare, map, and Insights | Covered |
| FR-10 | Use PostgreSQL for structured data | SQLAlchemy schema, views, repositories, and imports | Covered |
| FR-11 | Use MongoDB for supplied GeoJSON | Separate MRT-exit and hawker collections | Covered |
| FR-12 | Combine price trends, property details, and locations | Service layer and joined analysis queries | Covered |
| FR-13 | Demonstrate joins, aggregates, constraints, and geospatial indexes | Queries, schema, `2dsphere`, plans, and tests | Covered |
| FR-14 | Administrator create | Protected create endpoint for five datasets | Covered |
| FR-15 | Administrator read | Protected browser and read endpoint | Covered |
| FR-16 | Administrator update | Protected update endpoint and editor | Covered |
| FR-17 | Administrator delete | Protected delete endpoint with confirmation | Covered |
| FR-18 | Require administrator login before changes | Signed session, service authorization, and CSRF | Covered |
| FR-19 | Validate imports and changes | Shared validation service | Covered |
| FR-20 | Reject invalid changes | API errors, rollback, constraints, and tests | Covered |
| FR-21 | Import all five datasets and create the schema | `setup`, `import`, ledgers, indexes, and audit | Covered |

## MongoDB integration requirements

| ID | Requirement | Implementation evidence | Status |
|---|---|---|---|
| MI-01 | Separate collections and one document per feature | `mrt_exits` and `hawker_centres` imports | Covered |
| MI-02 | Keep identifier, Point geometry, and properties | Document preparation and validation | Covered |
| MI-03 | Use `2dsphere` and ordered proximity queries | Index audit and `$geoNear` | Covered |
| MI-04 | Validate identifiers, required fields, and coordinates | Shared document validation | Covered |
| MI-05 | Link prepared coordinates to relational IDs with provenance | Block and school coordinate tables | Covered |
| MI-06 | Keep unresolved records available outside maps | Explicit coordinate status and non-spatial search | Covered |
| MI-07 | Combine repositories through services | Location and analysis services | Covered |
| MI-08 | Keep schools in PostgreSQL and use mapped coordinates | `school_profile` and proximity queries | Covered |
| MI-09 | Label distances as geographical | Interface and API text | Covered |
| MI-10 | Keep MRT exits distinct and station counts separate | Station grouping and nearest-exit meaning | Covered |

## Non-functional requirements

| ID | Requirement | Implementation evidence | Status |
|---|---|---|---|
| NFR-01 | Web graphical interface | React and Vite | Covered |
| NFR-02 | Clear search, comparison, analysis, and administration | Navigation, headings, guidance, and states | Covered |
| NFR-03 | Work on complete datasets | Pagination, SQL filtering, audit, and benchmark | Covered |
| NFR-04 | Separate viewer and administrator access | Session and service checks | Covered |
| NFR-05 | Prevent viewer changes | Protected write endpoints | Covered |
| NFR-06 | Protect correctness with constraints and validation | Schema and shared validation | Covered |
| NFR-07 | Do not change data after failed validation | Validation before persistence and rollback | Covered |
| NFR-08 | Run on a local computer | Docker, Flask, and Vite instructions | Covered |
| NFR-09 | Provide setup and user instructions | README and user manual | Covered |
| NFR-10 | Support a clean README setup and minimal environment file | Tested commands and `.env.example` | Covered |
| NFR-11 | Follow PEP 8 | Black and Flake8 pass | Covered |
| NFR-12 | Use clear names and avoid duplication | Layer design, views, shared filters, and helpers | Covered |
| NFR-13 | Include data, source, and README | Tracked datasets and package script | Covered |
| NFR-14 | Keep presentation, service, and database boundaries | React, API, service, and repository separation | Covered |

## Additional feature audit

| ID | Feature | Status |
|---|---|---|
| AF-01 | Predict resale prices | Future work |
| AF-02 | Recommend flats or locations | Future work |
| AF-03 | Weighted neighbourhood scores | Future work |
| AF-04 | Walking routes or travel time | Future work |
| AF-05 | Deeper amenity-price association analysis | Implemented |

The report and slides must not present AF-01 to AF-04 as completed work.

## Verification controls

The final evidence currently records:

- 378 backend tests passed
- 111 frontend tests passed
- 18 safe integration tests passed
- 48 of 48 audit checks passed
- Black, Flake8, and mypy passed
- The production build passed
- Four main pages scored 100 for accessibility and best practices
- The production dependency audit reported zero vulnerabilities
- Live desktop and 390 pixel workflows passed

## Remaining human confirmations

The implementation has no known missing base requirement. The group must still
provide information that the repository cannot prove:

1. Confirm each member's final contribution.
2. Confirm the proposed slide and video assignments.
3. Apply the official XSite final-report template.
4. Record the final presentation and keep it below 10 minutes.
5. Complete peer review accurately.
6. Confirm the final deadline and submission location in XSite.

These controls do not require more application features.
