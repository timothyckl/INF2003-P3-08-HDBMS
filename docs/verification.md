# Base application verification

The [bug audit](bug_audit.md) records the defects, fixes, regression tests,
and full dataset timings from the final base application review.
The [data quality audit](data_quality_audit.md) records the complete
source-to-database reconciliation method and results.

| Requirements | Implementation and verification |
|---|---|
| FR-01–05 | Paginated search, property outer joins, selected comparisons and monthly SQL summaries; database and Streamlit integration tests. |
| FR-06–09 | PyDeck map layers, configurable radius, schools and MongoDB amenities, proximity columns in comparisons; geometry, distance and spatial-query tests. |
| FR-10–13 | BCNF SQLAlchemy models, direct schema setup, MongoDB collections and indexes, joins, aggregates, integrity constraints, a correlated dwelling-stock subquery, derived totals and proximity queries. |
| FR-14–20 | Source-record CRUD, one standard administrator account, session-based service checks, validation and atomic writes; CRUD, rollback, permissions and interface tests. |
| FR-21 | Full snapshot parsers, dependency-ordered inserts, import checksums, safe reruns, and a read-only 47-check source reconciliation command. |
| MI-01–04 | One feature per document, retained source identifiers and properties, Point validation and indexed proximity queries. |
| MI-05–08 | Cached OneMap preparation, supplementary coordinate tables, unresolved statuses, service-layer integration and relational school coordinates. |
| MI-09–10 | Geographical distance labels, exits retained separately, station grouping and nearest-exit distances. |
| NFR-01–07 | Streamlit interface, full-dataset pagination and aggregation, role separation, constraints, rejected-write tests, and canonical content reconciliation. |
| NFR-08–14 | Local Docker services, virtual-environment instructions, concise README setup, layer-boundary checks, formatter, lint and type checks. |

Coordinate coverage is a preparation result, not a guarantee that every source address can be matched. Each database coordinate record stores its match status and lookup source. Unresolved records remain visible in non-spatial workflows.

Prediction, recommendations, neighbourhood scores, routing and deeper statistical modelling remain documented as optional project extensions. They are not yet implemented.
