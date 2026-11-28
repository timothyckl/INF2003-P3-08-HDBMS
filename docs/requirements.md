# Requirements

## Purpose

The application will help prospective HDB buyers compare flats and locations. It will show how resale prices relate to property details, time, location, and nearby amenities.

## Users

The application will support two user roles:

- Viewer: Searches, compares, and analyses flats and locations.
- Administrator: Manages imported source records through one standard local account.

Viewers need no account. The standard administrator username is `admin`; a private password must be set through `.env`. This local demonstration uses a plain password comparison and session login state; password hashing, account registration, account-management screens, and token infrastructure are outside the base scope.

## Scope

Functional requirements (FR), MongoDB integration requirements (MI), and non-functional requirements (NFR) define the base application. Additional features (AF) extend the base application.

Advanced database techniques also support base requirements. Aggregation supports required price trends, and geospatial queries support required amenity searches. FR-13 requires suitable database techniques, but does not require every example listed.

## Required Functional Requirements

### Search and comparison

- FR-01: A viewer can search HDB resale transactions.
- FR-02: A viewer can filter results by available transaction and property attributes.
- FR-03: A viewer can compare selected flats or locations.
- FR-04: The application will show relevant property details for each result. Transactions without matching property information will remain visible, with missing details identified.
- FR-05: The application will show resale price trends through charts or summaries.

### Location and amenities

- FR-06: The application will provide an interactive map.
- FR-07: The map will show available HDB locations, schools, MRT exits, and hawker centres.
- FR-08: A viewer can inspect schools, MRT exits, and hawker centres within a chosen radius of a selected flat or location, including their geographical distances.
- FR-09: The application will combine amenity proximity with resale price and property analysis, at minimum by showing proximity measures alongside prices and property details in comparisons.

### Database operations

- FR-10: The application will use PostgreSQL for structured transaction, property, and school data, following the agreed final relational schema in [normalisation_erd.md](erds/normalisation_erd.md).
- FR-11: The application will use MongoDB for the supplied MRT-exit and hawker-centre GeoJSON datasets, following the integration requirements below.
- FR-12: The application will use database queries that combine price trends, property details, and locations.
- FR-13: The implementation will demonstrate joins, aggregate queries, integrity constraints, and indexed geospatial queries to support the required functions. Nested queries and reusable views may also be used where they serve a clear purpose.

### Administration

These operations cover imported records in both PostgreSQL and MongoDB.

- FR-14: An administrator can create imported source records.
- FR-15: An administrator can read imported source records.
- FR-16: An administrator can update imported source records.
- FR-17: An administrator can delete imported source records.
- FR-18: The application will require the standard administrator login before any source-record change. The service layer will check the current session before executing administrator operations, including calls outside the page interface.
- FR-19: The application will validate imported records and administrator changes.
- FR-20: The application will reject invalid changes.
- FR-21: The application will provide a validated import process for all five supplied datasets. A simple setup command will create missing tables and indexes from the agreed models. Schema migrations and migration-version tracking are not required.

## Required MongoDB Amenity Integration

### Collections and documents

- MI-01: MongoDB will contain separate `hawker_centres` and `mrt_exits` collections. Each source GeoJSON feature will become one document, rather than storing an entire FeatureCollection as one document.
- MI-02: Each document will retain its source identifier, GeoJSON Point geometry, and relevant source properties. Hawker-centre properties include name, address, and stall count where available. MRT-exit properties include station name and exit code. Coordinates will retain GeoJSON longitude-then-latitude order.
- MI-03: Each collection will have a `2dsphere` index on its geometry field. MongoDB will perform proximity queries to retrieve amenities within the selected radius, ordered by distance.
- MI-04: Imports and administrator changes will validate document identifiers, required fields, and valid Point coordinates before saving.

### Coordinates and database integration

- MI-05: Data preparation will obtain coordinates for HDB blocks and school locations from their addresses. A supplementary location mapping will link coordinates to PostgreSQL `block_id` and school `location_id` values. It will record the coordinate source and match status without changing the agreed source-derived relational schema.
- MI-06: Missing or failed coordinate matches will remain explicitly unresolved. These records will remain available for non-spatial searches, while maps and proximity results will indicate that their locations are unavailable.
- MI-07: The service layer will call the database layer to retrieve PostgreSQL transaction details and coordinates, and to query MongoDB for nearby amenities. Services will combine these results for maps, details, and comparisons. SQL and PyMongo operations will stay in the database layer; there will be no cross-database foreign key or SQL join.
- MI-08: School records will remain in PostgreSQL. Their mapped coordinates will support school-proximity calculations alongside MongoDB amenity results.

### Meaning of proximity results

- MI-09: Distances will be labelled as geographical distances in metres or kilometres. They will not be presented as walking distances or travel times.
- MI-10: MRT exits will remain distinct records. Any station count will group exits by station name, and distance to a station will mean distance to its nearest recorded exit. Exit counts and station counts will be labelled separately.

The base workflow is: select a transaction, retrieve its block and property details, find nearby schools and amenities, and display their proximity alongside resale information. MongoDB therefore supports a required user workflow rather than serving only as file storage.

## Additional Features

These features extend the base application. They do not replace the base
requirements. AF-02, AF-03, AF-05, and AF-06 are in the final project scope. AF-01
and AF-04 remain possible future work.

- AF-01 (future): Predict resale prices using statistical or machine-learning models.
- AF-02 (implemented): Recommend locations from the viewer's Explore filters and selected priorities, through the Explore **Best match** sort.
- AF-03 (implemented): Calculate transparent weighted scores from historical price, remaining lease, and amenity distances.
- AF-04 (future): Provide walking routes, walking distances, or travel-time estimates using additional routing data or services.
- AF-05 (implemented): Analyse the association between amenity proximity and resale prices beyond the required comparisons and summaries.
- AF-06 (implemented): Show fixed, cumulative counts of distinct MRT stations and hawker centres within 500 m, 1 km, and 2 km of a mapped HDB block. MongoDB calculates the counts for Sale Detail and Compare independently of the adjustable Nearby radius.

Additional database work may include query-plan analysis, measured index comparisons, or materialised views with a defined refresh policy. These are optional improvements beyond the database techniques needed for the base functions.

## Non-Functional Requirements

### Usability

- NFR-01: The application will provide a web-based graphical interface.
- NFR-02: The interface will make search, comparison, analysis, and administration functions clear to their intended users.
- NFR-03: The application will remain usable with the complete supplied datasets.

### Security

- NFR-04: The application will separate viewer and administrator access through session login state and service checks. Separate database accounts for each application role are not required.
- NFR-05: A viewer will not have permission to change imported source records.

### Data integrity

- NFR-06: Database constraints and application validation will protect data correctness.
- NFR-07: A failed validation will not add or change a database record.

### Deployment and documentation

- NFR-08: The application will run on a local computer.
- NFR-09: The README will contain concise setup and startup instructions. A separate user manual will explain configuration, use of the main workflows, and administrator operation as required by the project brief.
- NFR-10: A reader will be able to run the application by following the README. `.env.example` will contain only the settings needed for the local database connection, standard administrator account, and OneMap API key.

### Maintainability

- NFR-11: The source code will follow PEP 8 where it applies.
- NFR-12: The implementation will use clear names and avoid unnecessary duplication.
- NFR-13: The source package will include the required data, source code, and README.
- NFR-14: Models will define data structures and constraints. The database layer will own connections, queries, and persistence. Services will own validation, authorisation, preparation, and analysis. Flask endpoints will connect services to the React views, which own presentation and user input. React will not access databases or dataset files directly, and database code will not depend on services or interface code.

## Performance

The project has no fixed response-time target. The application must remain responsive enough for a working local demonstration and normal user interaction.
