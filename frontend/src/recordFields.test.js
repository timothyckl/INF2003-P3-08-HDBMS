import { expect, test } from "vitest";
import { RECORD_FIELDS, formFields, pathOf, shownValue, storedValue, valueAt, withValue } from "./recordFields";

const field = (kind, key) => RECORD_FIELDS[kind].find((item) => item.key === key);

test("inputs keep the JSON types the server reads", () => {
  expect(storedValue(field("transactions", "resale_price"), "250000.50")).toBe("250000.50");
  expect(storedValue(field("transactions", "lease_commence_date"), "1980")).toBe(1980);
  expect(storedValue(field("transactions", "block"), "")).toBe("");
  expect(storedValue(field("schools", "fax_no_2"), "")).toBeNull();
  expect(storedValue(field("properties", "residential"), "false")).toBe(false);
  expect(storedValue(field("schools", "sap_ind"), "")).toBeNull();
  expect(storedValue(field("hawker_centres", "NUMBER_OF_COOKED_FOOD_STALLS"), "")).toBeNull();
  expect(storedValue(field("mrt_exits", "longitude"), "103.8")).toBe(103.8);
});

test("source indicators show as yes or no", () => {
  const flag = field("properties", "residential");
  expect(["Y", "Yes", true].map((value) => shownValue(flag, value))).toEqual(["true", "true", "true"]);
  expect(["N", "no", false].map((value) => shownValue(flag, value))).toEqual(["false", "false", "false"]);
  expect(shownValue(field("schools", "sap_ind"), null)).toBe("");
});

test("cross-field checks match the server rules", () => {
  const storeys = field("transactions", "storey_range").check;
  expect(storeys("12 TO 10")).toMatch(/lower storey/);
  expect(storeys("10 TO 12")).toBe("");
  const total = field("properties", "total_dwelling_units").check;
  const record = Object.fromEntries(RECORD_FIELDS.properties.slice(12).map(({ key }) => [key, "0"]));
  record["3room_sold"] = "140";
  expect(total("140", record)).toBe("");
  expect(total(141, record)).toBe("Must equal the sum of the unit counts below (140).");
});

test("map records list every source property and edit nested values", () => {
  const record = { type: "Feature", geometry: { type: "Point", coordinates: [103.8, 1.3] },
    properties: { OBJECTID: 7, NAME: "Market", PHOTOURL: "x", LANDXADDRESSPOINT: 1.5, AWARDED_DATE: null } };
  const fields = formFields("hawker_centres", record);
  expect(fields.map((item) => item.label)).toEqual([
    "Object ID", "Name", "Cooked-food stalls", "Longitude", "Latitude",
    "PHOTOURL", "LANDXADDRESSPOINT", "AWARDED_DATE",
  ]);
  const latitude = fields.find((item) => item.key === "latitude");
  const changed = withValue(record, pathOf(latitude), 1.35);
  expect(valueAt(changed, pathOf(latitude))).toBe(1.35);
  expect(record.geometry.coordinates[1]).toBe(1.3);
  const awarded = fields.find((item) => item.key === "AWARDED_DATE");
  expect(storedValue(awarded, "")).toBeNull();
  expect(storedValue(fields.find((item) => item.key === "PHOTOURL"), "")).toBe("");
  const broken = { ...record, properties: "typed by hand", geometry: null };
  expect(formFields("hawker_centres", broken)).toHaveLength(5);
  expect(valueAt(withValue(broken, pathOf(latitude), 1.35), pathOf(latitude))).toBe(1.35);
});
