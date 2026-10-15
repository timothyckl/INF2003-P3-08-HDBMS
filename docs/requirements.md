# Requirements

## Purpose

The application will help prospective HDB buyers compare flats and locations. It will show how resale prices relate to property details, time, location, and nearby amenities.

## Users

The application will support two user roles:

- Viewer: Searches, compares, and analyzes flats and locations.
- Administrator: Manages imported source records.

## Functional Requirements

### Search and comparison

- FR-01: A viewer can search HDB resale transactions.
- FR-02: A viewer can filter results by available transaction and property attributes.
- FR-03: A viewer can compare selected flats or locations.
- FR-04: The application will show relevant property details for each result.
- FR-05: The application will show resale price trends through charts or summaries.

### Location and amenities

- FR-06: The application will provide an interactive map.
- FR-07: The map will show available HDB locations, schools, MRT exits, and hawker centres.
- FR-08: A viewer can inspect amenities near a selected flat or location.
- FR-09: The application will combine amenity proximity with resale price and property analysis.

### Database operations

- FR-10: The application will use a relational database for structured transaction, property, and school data.
- FR-11: The application will use a non-relational database for GeoJSON amenity data.
- FR-12: The application will use database queries that combine price trends, property details, and locations.
- FR-13: The implementation will demonstrate suitable advanced database features, such as aggregate queries, nested queries, views, integrity constraints, or spatial queries.

### Administration

- FR-14: An administrator can create imported source records.
- FR-15: An administrator can read imported source records.
- FR-16: An administrator can update imported source records.
- FR-17: An administrator can delete imported source records.
- FR-18: The application will restrict record changes to administrators.
- FR-19: The application will validate imported records and administrator changes.
- FR-20: The application will reject invalid changes.

## Non-Functional Requirements

### Usability

- NFR-01: The application will provide a web-based graphical interface.
- NFR-02: The interface will make search, comparison, analysis, and administration functions clear to their intended users.
- NFR-03: The application will remain usable with the complete supplied datasets.

### Security

- NFR-04: The application will separate viewer and administrator permissions.
- NFR-05: A viewer will not have permission to change imported source records.

### Data integrity

- NFR-06: Database constraints and application validation will protect data correctness.
- NFR-07: A failed validation will not add or change a database record.

### Deployment and documentation

- NFR-08: The application will run on a local computer.
- NFR-09: The user manual will describe environment setup, database configuration, and application startup.
- NFR-10: A reader will be able to run the application by following the user manual.

### Maintainability

- NFR-11: The source code will follow PEP 8 where it applies.
- NFR-12: The implementation will use clear names and avoid unnecessary duplication.
- NFR-13: The submitted source package will include the required data, source code, and user manual.

## Performance

The project has no fixed response-time target. The application must remain responsive enough for a working local demonstration and normal user interaction.
