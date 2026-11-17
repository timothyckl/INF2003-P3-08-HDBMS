# Normal Form ERDs

## Verification basis

These diagrams use only columns from the three supplied CSV files or values derived directly from those columns. The following checks were run against the supplied files:

- The school file has 337 rows. `school_name` is unique. After trimming whitespace and normalising address case, there are 335 postal-code/address pairs; the two shared postal codes map to the same addresses and geographic codes.
- The property file has 13,357 rows. `(blk_no, street)` is unique, and every observed `street` maps to one `bldg_contract_town` value.
- For every property row, `total_dwelling_units` equals the sum of the 12 supplied sold and rental count columns.
- The corrected resale file has 240,807 rows. It contains 318 duplicate occurrences beyond the first matching source row, so its supplied columns do not form a reliable transaction key. The [2022 correction](../2022_transaction_correction.md) preserves the original 214,087 rows and adds the missing year.
- Every observed resale `street_name` maps to one `town`. All 579 resale street names also occur in the property file.
- For matching streets, each of the 26 resale town names maps to one `bldg_contract_town` code. The property-only code `TG` has no town-name value in the resale file, so the diagrams do not invent one.
- One resale block, `82 MACPHERSON LANE`, is absent from the property file. The final design therefore separates a block identity from its optional property-information row.
- `(block, street_name)` does not strictly determine `lease_commence_date`: `37 TEBAN GDNS RD` has both 1966 and 1981 in the source. The diagrams preserve `lease_commence_year` on the transaction rather than assuming which value is correct.
- `dgp_code` does not determine `zone_code` in the school data, so those fields are not decomposed on that unsupported dependency.

Generated identifiers are used where the source has no identifier. Literal `na` and empty source values should be treated as `NULL` during import. `registration_month`, storey bounds, remaining lease in months, and Boolean indicators preserve the meaning of the source values without adding new facts. Exact source text can remain in a staging table when round-trip reproduction is required.

The government dataset metadata lists the columns but does not define business keys or functional dependencies. Therefore, dependencies discovered from the current files are documented design assumptions for this snapshot, not universal guarantees. They must be revalidated when a newer dataset is imported.

## First Normal Form (1NF)

Under the strict relational definition, a text description can be one atomic value. Therefore, `mrt_desc` and `bus_desc` remain unchanged rather than being interpreted as lists that the source does not formally define. The practical 1NF refinement removes the clear numbered groups for contacts, vice-principals, mother-tongue languages, and dwelling counts. Each resulting row has one value for each attribute.

This design deliberately retains partial and transitive dependencies so that later refinements remain visible. In particular, property location data and resale town data are still repeated.

```mermaid
erDiagram
    school {
        BIGINT school_id PK
        VARCHAR school_name UK
        VARCHAR url_address
        VARCHAR address
        CHAR postal_code
        VARCHAR mrt_desc
        VARCHAR bus_desc
        VARCHAR dgp_code
        VARCHAR zone_code
        VARCHAR type_code
        VARCHAR nature_code
        VARCHAR session_code
        VARCHAR mainlevel_code
        BOOLEAN sap_ind
        BOOLEAN autonomous_ind
        BOOLEAN gifted_ind
        BOOLEAN ip_ind
    }

    school_contact {
        BIGINT school_id PK, FK
        VARCHAR contact_type PK
        INTEGER contact_order PK
        VARCHAR contact_value
    }

    school_leader {
        BIGINT school_id PK, FK
        VARCHAR leader_role PK
        INTEGER position_number PK
        VARCHAR leader_name
    }

    school_language {
        BIGINT school_id PK, FK
        VARCHAR language_code PK
    }

    hdb_property {
        BIGINT property_id PK
        VARCHAR blk_no "with street forms candidate key"
        VARCHAR street "with blk_no forms candidate key"
        INTEGER max_floor_lvl
        INTEGER year_completed
        BOOLEAN residential
        BOOLEAN commercial
        BOOLEAN market_hawker
        BOOLEAN miscellaneous
        BOOLEAN multistorey_carpark
        BOOLEAN precinct_pavilion
        VARCHAR bldg_contract_town
        INTEGER total_dwelling_units
    }

    property_dwelling_stock {
        BIGINT property_id PK, FK
        VARCHAR dwelling_type PK
        VARCHAR tenure PK
        INTEGER unit_count
    }

    resale_transaction {
        BIGINT resale_id PK
        CHAR registration_month
        VARCHAR town
        VARCHAR flat_type
        VARCHAR block
        VARCHAR street_name
        INTEGER storey_lower
        INTEGER storey_upper
        DECIMAL floor_area_sqm
        VARCHAR flat_model
        INTEGER lease_commence_year
        INTEGER remaining_lease_months
        DECIMAL resale_price
    }

    school ||--o{ school_contact : has
    school ||--o{ school_leader : has
    school ||--o{ school_language : offers
    hdb_property ||--o{ property_dwelling_stock : contains
```

## Second Normal Form (2NF)

Second Normal Form considers every candidate key, not only the generated primary key. The property relation has the alternate candidate key `(blk_no, street)`. In the supplied property data, `street -> bldg_contract_town`, so `bldg_contract_town` depends on only part of that candidate key. Moving the street and contract-town value to `street` removes this partial dependency.

The remaining child-table facts depend on their complete composite keys. The school and resale relations have no partial dependency, but they still contain transitive dependencies. In particular, postal code determines school-location values, and `street_id` determines the repeated resale `town` value.

```mermaid
erDiagram
    school {
        BIGINT school_id PK
        VARCHAR school_name UK
        VARCHAR url_address
        VARCHAR address
        CHAR postal_code
        VARCHAR mrt_desc
        VARCHAR bus_desc
        VARCHAR dgp_code
        VARCHAR zone_code
        VARCHAR type_code
        VARCHAR nature_code
        VARCHAR session_code
        VARCHAR mainlevel_code
        BOOLEAN sap_ind
        BOOLEAN autonomous_ind
        BOOLEAN gifted_ind
        BOOLEAN ip_ind
    }

    school_contact {
        BIGINT school_id PK, FK
        VARCHAR contact_type PK
        INTEGER contact_order PK
        VARCHAR contact_value
    }

    school_leader {
        BIGINT school_id PK, FK
        VARCHAR leader_role PK
        INTEGER position_number PK
        VARCHAR leader_name
    }

    school_language {
        BIGINT school_id PK, FK
        VARCHAR language_code PK
    }

    street {
        BIGINT street_id PK
        VARCHAR street_name UK
        VARCHAR bldg_contract_town
    }

    hdb_property {
        BIGINT property_id PK
        BIGINT street_id FK
        VARCHAR blk_no "with street_id forms candidate key"
        INTEGER max_floor_lvl
        INTEGER year_completed
        BOOLEAN residential
        BOOLEAN commercial
        BOOLEAN market_hawker
        BOOLEAN miscellaneous
        BOOLEAN multistorey_carpark
        BOOLEAN precinct_pavilion
        INTEGER total_dwelling_units
    }

    property_dwelling_stock {
        BIGINT property_id PK, FK
        VARCHAR dwelling_type PK
        VARCHAR tenure PK
        INTEGER unit_count
    }

    resale_transaction {
        BIGINT resale_id PK
        BIGINT street_id FK
        VARCHAR block
        VARCHAR town
        CHAR registration_month
        VARCHAR flat_type
        INTEGER storey_lower
        INTEGER storey_upper
        DECIMAL floor_area_sqm
        VARCHAR flat_model
        INTEGER lease_commence_year
        INTEGER remaining_lease_months
        DECIMAL resale_price
    }

    school ||--o{ school_contact : has
    school ||--o{ school_leader : has
    school ||--o{ school_language : offers
    street ||--o{ hdb_property : contains
    street ||--o{ resale_transaction : identifies
    hdb_property ||--o{ property_dwelling_stock : contains
```

## Third Normal Form (3NF)

The 3NF refinement removes supported non-key-to-non-key dependencies:

- School rows refer to `school_location` instead of repeating the values associated with a postal code.
- A resale town name is mapped once to its observed `bldg_contract_town` code. `contract_town` remains separate because the property source contains `TG` without a corresponding resale town name.
- A street refers to its contract town, and a shared `hdb_block` stores each `(street_id, blk_no)` combination once.
- Property information is optional for a block, which preserves the resale rows for `82 MACPHERSON LANE` without inventing missing property values.

As a separate integrity decision, `total_dwelling_units` is calculated from `property_dwelling_stock` rather than stored twice. This is not an additional 3NF functional dependency; it prevents the stored total from disagreeing with its component rows. The resulting structure keeps each supported fact in one place while allowing transactions, properties, towns, and schools to be joined for the required analysis.

```mermaid
erDiagram
    school_location {
        BIGINT location_id PK
        CHAR postal_code UK
        VARCHAR address UK
        VARCHAR dgp_code
        VARCHAR zone_code
    }

    school {
        BIGINT school_id PK
        VARCHAR school_name UK
        BIGINT location_id FK
        VARCHAR url_address
        VARCHAR mrt_desc
        VARCHAR bus_desc
        VARCHAR type_code
        VARCHAR nature_code
        VARCHAR session_code
        VARCHAR mainlevel_code
        BOOLEAN sap_ind
        BOOLEAN autonomous_ind
        BOOLEAN gifted_ind
        BOOLEAN ip_ind
    }

    school_contact {
        BIGINT school_id PK, FK
        VARCHAR contact_type PK
        INTEGER contact_order PK
        VARCHAR contact_value
    }

    school_leader {
        BIGINT school_id PK, FK
        VARCHAR leader_role PK
        INTEGER position_number PK
        VARCHAR leader_name
    }

    school_language {
        BIGINT school_id PK, FK
        VARCHAR language_code PK
    }

    contract_town {
        VARCHAR bldg_contract_town PK
    }

    resale_town {
        VARCHAR town PK
        VARCHAR bldg_contract_town FK, UK
    }

    street {
        BIGINT street_id PK
        VARCHAR street_name UK
        VARCHAR bldg_contract_town FK
    }

    hdb_block {
        BIGINT block_id PK
        BIGINT street_id FK
        VARCHAR blk_no "with street_id forms candidate key"
    }

    hdb_property_information {
        BIGINT block_id PK, FK
        INTEGER max_floor_lvl
        INTEGER year_completed
        BOOLEAN residential
        BOOLEAN commercial
        BOOLEAN market_hawker
        BOOLEAN miscellaneous
        BOOLEAN multistorey_carpark
        BOOLEAN precinct_pavilion
    }

    property_dwelling_stock {
        BIGINT block_id PK, FK
        VARCHAR dwelling_type PK
        VARCHAR tenure PK
        INTEGER unit_count
    }

    resale_transaction {
        BIGINT resale_id PK
        BIGINT block_id FK
        CHAR registration_month
        VARCHAR flat_type
        INTEGER storey_lower
        INTEGER storey_upper
        DECIMAL floor_area_sqm
        VARCHAR flat_model
        INTEGER lease_commence_year
        INTEGER remaining_lease_months
        DECIMAL resale_price
    }

    school_location ||--o{ school : locates
    school ||--o{ school_contact : has
    school ||--o{ school_leader : has
    school ||--o{ school_language : offers
    contract_town ||--o| resale_town : names
    contract_town ||--o{ street : contains
    street ||--o{ hdb_block : contains
    hdb_block ||--o| hdb_property_information : describes
    hdb_property_information ||--o{ property_dwelling_stock : records
    hdb_block ||--o{ resale_transaction : has
```

## Boyce-Codd Normal Form (BCNF)

No additional BCNF-only decomposition is supported by the source metadata or the stable dependencies above. In the 3NF design, each identified determinant is a candidate key:

- `school_name`, `postal_code`, `address`, and `street_name` are declared alternate keys where applicable.
- Both attributes in `resale_town` are candidate keys for the observed one-to-one mapping.
- `(street_id, blk_no)` is the alternate candidate key of `hdb_block`.
- Each contact, leader, language, and dwelling-stock fact depends on its complete composite key.
- `resale_id` is the only reliable transaction key because identical source payloads occur more than once.

The conflicting lease-commencement values prevent the design from assuming `block_id -> lease_commence_year`. Under these explicit dependencies, the 3NF relations already satisfy BCNF, so the BCNF diagram is intentionally unchanged.

```mermaid
erDiagram
    school_location {
        BIGINT location_id PK
        CHAR postal_code UK
        VARCHAR address UK
        VARCHAR dgp_code
        VARCHAR zone_code
    }

    school {
        BIGINT school_id PK
        VARCHAR school_name UK
        BIGINT location_id FK
        VARCHAR url_address
        VARCHAR mrt_desc
        VARCHAR bus_desc
        VARCHAR type_code
        VARCHAR nature_code
        VARCHAR session_code
        VARCHAR mainlevel_code
        BOOLEAN sap_ind
        BOOLEAN autonomous_ind
        BOOLEAN gifted_ind
        BOOLEAN ip_ind
    }

    school_contact {
        BIGINT school_id PK, FK
        VARCHAR contact_type PK
        INTEGER contact_order PK
        VARCHAR contact_value
    }

    school_leader {
        BIGINT school_id PK, FK
        VARCHAR leader_role PK
        INTEGER position_number PK
        VARCHAR leader_name
    }

    school_language {
        BIGINT school_id PK, FK
        VARCHAR language_code PK
    }

    contract_town {
        VARCHAR bldg_contract_town PK
    }

    resale_town {
        VARCHAR town PK
        VARCHAR bldg_contract_town FK, UK
    }

    street {
        BIGINT street_id PK
        VARCHAR street_name UK
        VARCHAR bldg_contract_town FK
    }

    hdb_block {
        BIGINT block_id PK
        BIGINT street_id FK
        VARCHAR blk_no "with street_id forms candidate key"
    }

    hdb_property_information {
        BIGINT block_id PK, FK
        INTEGER max_floor_lvl
        INTEGER year_completed
        BOOLEAN residential
        BOOLEAN commercial
        BOOLEAN market_hawker
        BOOLEAN miscellaneous
        BOOLEAN multistorey_carpark
        BOOLEAN precinct_pavilion
    }

    property_dwelling_stock {
        BIGINT block_id PK, FK
        VARCHAR dwelling_type PK
        VARCHAR tenure PK
        INTEGER unit_count
    }

    resale_transaction {
        BIGINT resale_id PK
        BIGINT block_id FK
        CHAR registration_month
        VARCHAR flat_type
        INTEGER storey_lower
        INTEGER storey_upper
        DECIMAL floor_area_sqm
        VARCHAR flat_model
        INTEGER lease_commence_year
        INTEGER remaining_lease_months
        DECIMAL resale_price
    }

    school_location ||--o{ school : locates
    school ||--o{ school_contact : has
    school ||--o{ school_leader : has
    school ||--o{ school_language : offers
    contract_town ||--o| resale_town : names
    contract_town ||--o{ street : contains
    street ||--o{ hdb_block : contains
    hdb_block ||--o| hdb_property_information : describes
    hdb_property_information ||--o{ property_dwelling_stock : records
    hdb_block ||--o{ resale_transaction : has
```

## Views

Three read-only SQL views combine relations that the application often reads
together. They are saved queries, not stored data, so they add no columns or
dependencies and leave the BCNF design above unchanged.

- `block_address` joins `hdb_block`, `street`, and, where one exists,
  `resale_town`: each block with its street, contract town code, and town.
- `sale_details` builds on `block_address`: each resale transaction with its
  address, the block's property information where it exists, the block's
  total dwelling units (a correlated subquery over `property_dwelling_stock`),
  and the price per square metre. Explore search, filters, sale details,
  Compare, Trends, the matching map, and the administrator's resale list
  read it, and apply their filters to it at query time.
- `school_profile` joins `school`, `school_location`, and, where one exists,
  `school_coordinate`: each school with its location fields and map
  coordinate. Contacts, leaders, and languages keep their own relations,
  because a school can have several of each.

`python -m hdbms.cli setup` creates them after the tables, in this order,
with the following PostgreSQL statements (generated from
`src/hdbms/models/schema.py`; column lists shortened where marked):

```sql
CREATE OR REPLACE VIEW block_address AS
SELECT hdb_block.block_id, hdb_block.street_id, hdb_block.blk_no,
       street.street_name, street.bldg_contract_town, resale_town.town
FROM hdb_block
JOIN street ON street.street_id = hdb_block.street_id
LEFT OUTER JOIN resale_town
  ON street.bldg_contract_town = resale_town.bldg_contract_town;

CREATE OR REPLACE VIEW sale_details AS
SELECT resale_transaction.resale_id, resale_transaction.block_id,
       -- ...the other resale_transaction columns...
       block_address.town, block_address.blk_no, block_address.street_name,
       hdb_property_information.block_id AS property_block_id,
       hdb_property_information.max_floor_lvl,
       hdb_property_information.year_completed,
       -- ...the six property indicators...
       (SELECT sum(property_dwelling_stock.unit_count)
        FROM property_dwelling_stock
        WHERE property_dwelling_stock.block_id = resale_transaction.block_id)
         AS total_dwelling_units,
       resale_transaction.resale_price
         / resale_transaction.floor_area_sqm AS price_per_sqm
FROM resale_transaction
JOIN block_address ON block_address.block_id = resale_transaction.block_id
LEFT OUTER JOIN hdb_property_information
  ON hdb_property_information.block_id = resale_transaction.block_id;

CREATE OR REPLACE VIEW school_profile AS
SELECT school.school_id, school.school_name, school.location_id,
       school_location.postal_code, school_location.address,
       school_location.dgp_code, school_location.zone_code,
       -- ...the other school columns and indicators...
       school_coordinate.latitude, school_coordinate.longitude,
       school_coordinate.status AS coordinate_status
FROM school
JOIN school_location ON school_location.location_id = school.location_id
LEFT OUTER JOIN school_coordinate
  ON school_location.location_id = school_coordinate.location_id;
```
