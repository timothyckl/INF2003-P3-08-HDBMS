---
name: database-design
description: Design and review relational schemas, ER diagrams, constraints, and SQL queries.
---

# Database Design

## Modelling and integrity

- Define entities, attributes, keys, relationships, cardinality, and
  whether participation is optional or compulsory.
- Use consistent ER notation. Give repeated events their own identity.
- Store multivalued attributes in related tables. Avoid storing derived
  values unless the redundancy is justified.
- Choose data types that match each attribute's meaning and precision.
- Identify all candidate keys: minimal sets of attributes that uniquely
  identify a row. Select one as the primary key.
- Enforce data rules with PRIMARY KEY, FOREIGN KEY, UNIQUE, NOT NULL,
  and CHECK constraints.
- Treat patterns in one dataset as assumptions, not proven rules.
- Design transactions to follow ACID: atomicity, consistency,
  isolation, and durability.
- Grant access according to each user's role.

## Normalisation

- Document functional dependencies: X -> Y means equal X values
  require equal Y values.
- Compute attribute closure by applying dependencies until no more
  attributes can be added. A set that determines every attribute is
  a superkey; a minimal superkey is a candidate key.
- Reduce insertion, update, and deletion anomalies:
  - 1NF: each field holds one atomic value; no repeating groups.
  - 2NF: non-key attributes depend on whole candidate keys.
  - 3NF: for each non-trivial dependency X -> A, X is a superkey
    or A belongs to a candidate key.
  - BCNF: every non-trivial dependency has a superkey on its left.
- Verify that decomposed tables can reconstruct the original data
  without missing or extra rows.
- Check dependency preservation separately. BCNF decomposition can
  lose the ability to enforce dependencies within individual tables.
- Justify deliberate redundancy and explain how it stays consistent.

## Queries and views

- Use explicit join conditions. Use outer joins when unmatched rows
  must remain.
- SQL retains duplicates by default. Use DISTINCT and set operations
  only when their duplicate handling is required.
- Filter rows with WHERE and groups with HAVING. Group non-aggregated
  output attributes appropriately.
- Test missing values with IS NULL or IS NOT NULL. WHERE retains only
  conditions that evaluate to TRUE.
- COUNT(*) counts rows. COUNT(column), SUM, AVG, MIN, and MAX ignore
  NULL values.
- Use EXISTS or NOT EXISTS to test whether matching rows exist.
- Use views for repeated queries or restricted access. Materialised
  views store results and need a refresh policy.
- Use syntax and features supported by the chosen database system.

## Performance

- Select only required columns and filter early. Keep columns needed
  for joins.
- Consider indexes for frequent filters, joins, and sorting. Account
  for their storage and write costs.
- Prefer predicates that can use indexes without changing the required
  results.
- Preserve duplicates, NULL behaviour, and unmatched rows when
  rewriting queries.
- Inspect plans with EXPLAIN. Measure execution with EXPLAIN ANALYZE
  against representative data.
