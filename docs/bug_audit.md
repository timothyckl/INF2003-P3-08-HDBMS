# Bug audit

This audit covers the base application with all five supplied datasets. The
review tested viewer pages, administrator operations, imports, geocoding,
PostgreSQL, MongoDB, and failure states.

## Fixed defects

| ID | Defect | Effect | Fix and evidence |
|---|---|---|---|
| BUG-01 | Windows used the slow IPv6 route for `localhost`. | The first page stayed blank for about five seconds. | The local database hosts now use `127.0.0.1`. The cold choice query fell from 5.105 seconds to 0.401 seconds. |
| BUG-02 | Page titles rendered after the first database query. | A slow or unavailable database left the main page blank. | Viewer pages now render their titles before database work. Database connections also stop after a short timeout. |
| BUG-03 | OneMap classified unrelated results as ambiguous. | A location with no matching address received the wrong status. | The geocoder now uses `missing` when no candidate matches the requested address. A regression test covers this case. |
| BUG-04 | A comparison showed zero schools when no school coordinates existed. | The result looked complete when school proximity was unavailable. | The service now returns an unavailable value until at least one school coordinate exists. The existing incomplete coverage notice remains visible. |
| BUG-05 | Selected transactions used database order. | Comparison columns did not always follow the user selection order. | The query result now follows the requested identifier order. A regression test covers reversed identifiers. |
| BUG-06 | A malformed GeoJSON container raised an internal key error. | The import command did not give a controlled validation message. | The importer now requires a FeatureCollection with a `features` array. A regression test covers a missing array. |
| BUG-07 | The live map test used an unsupported Streamlit test attribute. | The full live test suite failed after a successful map render. | The test now reads the supported `deck_gl_json_chart` element. |
| BUG-08 | The README gave only Unix environment steps. | A Windows launch could miss the local package and raise `ModuleNotFoundError`. | The README now includes PowerShell activation and editable package installation. |
| BUG-09 | Delete confirmation stayed selected after the record ID changed. | An administrator could delete a different record without confirming that ID. | Each record now has separate confirmation state. A Streamlit regression test changes the ID and makes sure that confirmation resets. |
| BUG-10 | The interface hid database exception details from developers. | Users received a safe message, but developers lacked failure context. | Expected input errors remain concise. Database and integrity failures log the page, backend, and exception type without raw messages or tracebacks. |
| BUG-11 | Default coordinate preparation handled every HDB block before schools. | School map and proximity functions stayed incomplete for most of the preparation time. | The default order now prepares 335 school locations before HDB blocks. Existing coordinate results remain resumable. |
| BUG-12 | The GeoJSON reader used the Windows system encoding for UTF-8 source files. | One hawker address contained incorrect characters in MongoDB. | Source JSON now uses an explicit UTF-8 reader. A Unicode regression test covers the import, and the 47-check reconciliation confirms the repaired document. |

## Final verification

The full test command used the imported PostgreSQL and MongoDB data:

```powershell
$env:HDBMS_INTEGRATION='1'
python -m pytest -q
```

All 129 tests passed. `flake8`, `mypy`, and the Black format check also passed
for all 46 Python files.

The full dataset queries remained responsive after the first connection:

| Query | Measured time |
|---|---:|
| Count 214,087 transactions | 0.030 seconds |
| Return the first 50 transactions | 0.019 seconds |
| Build 105 monthly summaries | 0.233 seconds |
| Build 26 town summaries | 0.241 seconds |

Coordinate preparation is resumable. Its saved results remain in PostgreSQL
when the application or computer stops.

## Requirement and rubric review

The implementation covers FR-01 through FR-21, MI-01 through MI-10, and
NFR-01 through NFR-14. The verification file maps each group to source code
and tests.

The source code supports the implementation part of the Excellent rubric:

- PostgreSQL stores 214,087 transactions, 13,357 property records, and 337
  schools in a BCNF design.
- MongoDB stores 129 hawker centres and 613 MRT exits as separate GeoJSON
  documents.
- The queries use joins, aggregate functions, a correlated subquery,
  integrity constraints, standard indexes, and geospatial indexes.
- The application provides viewer analysis and protected administrator CRUD
  for both databases.
- The full live suite covers database setup, imports, queries, map workflows,
  permissions, validation, rollback, outages, and pagination.

The rubric also grades the final report, presentation slides, and video. Those
deliverables must explain methods, results, conclusions, and implications.
Source code tests cannot satisfy those presentation criteria by themselves.
The planned additional feature can add innovation after the base tasks are
complete.

At the end of this audit, 328 of 335 school locations had matched coordinates.
The other seven school locations remain explicitly ambiguous, as required by
MI-06. Of 13,358 HDB blocks, 11,413 matched, 1,939 remain ambiguous, and six
remain missing. PostgreSQL keeps every saved coordinate result.
