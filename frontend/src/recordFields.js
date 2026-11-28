// Form fields for each source dataset. The limits repeat the server's
// validation rules and schema constraints so mistakes show before saving;
// the server still checks every record. Text columns have no length limit.

const text = (key, label, rules = {}) => ({ key, label, type: "text", ...rules });
const required = (key, label, rules = {}) => text(key, label, { required: true, ...rules });
const decimal = (key, label) => ({ key, label, type: "decimal", required: true });
const whole = (key, label, rules = {}) => ({ key, label, type: "integer", required: true, min: 0, ...rules });
const yesNo = (key, label, rules = {}) => ({ key, label, type: "yesno", required: true, ...rules });
const YEAR = { min: 1800, max: 2200 };

function storeyOrder(value) {
  const storeys = /^(\d+) TO (\d+)$/.exec(value || "");
  return storeys && Number(storeys[1]) > Number(storeys[2])
    ? "The lower storey must not be above the upper storey." : "";
}

const STOCK = [
  ["1room_sold", "1-room sold"], ["2room_sold", "2-room sold"], ["3room_sold", "3-room sold"],
  ["4room_sold", "4-room sold"], ["5room_sold", "5-room sold"], ["exec_sold", "Executive sold"],
  ["multigen_sold", "Multi-generation sold"], ["studio_apartment_sold", "Studio apartment sold"],
  ["1room_rental", "1-room rental"], ["2room_rental", "2-room rental"],
  ["3room_rental", "3-room rental"], ["other_room_rental", "Other rental"],
];

function dwellingTotal(value, record) {
  const counts = STOCK.map(([key]) => String(record[key] ?? ""));
  if (!/^\d+$/.test(String(value)) || !counts.every((count) => /^\d+$/.test(count))) return "";
  const sum = counts.reduce((total, count) => total + Number(count), 0);
  return Number(value) === sum ? "" : `Must equal the sum of the unit counts below (${sum}).`;
}

const POINT = [
  { key: "longitude", path: ["geometry", "coordinates", 0], label: "Longitude",
    type: "coordinate", required: true, min: -180, max: 180 },
  { key: "latitude", path: ["geometry", "coordinates", 1], label: "Latitude",
    type: "coordinate", required: true, min: -90, max: 90 },
];
const feature = (key, label, rules) => ({ path: ["properties", key], ...rules, key, label });

export const RECORD_FIELDS = {
  transactions: [
    required("month", "Sale month", { pattern: "\\d{4}-(0[1-9]|1[0-2])", placeholder: "2017-01",
      title: "Use YYYY-MM, such as 2017-01." }),
    required("town", "Town", { choices: "town" }),
    required("flat_type", "Flat type", { choices: "flat_type" }),
    required("block", "Block"),
    required("street_name", "Street", { choices: "street_name" }),
    required("storey_range", "Storey range", { pattern: "\\d+ TO \\d+", placeholder: "10 TO 12",
      title: "Use two storeys joined by TO, such as 10 TO 12.", check: storeyOrder }),
    decimal("floor_area_sqm", "Floor area (m²)"),
    required("flat_model", "Flat model", { choices: "flat_model" }),
    whole("lease_commence_date", "Lease start year", YEAR),
    required("remaining_lease", "Remaining lease", {
      pattern: "\\d+ years?( (0?\\d|1[01]) months?)?", placeholder: "61 years 04 months",
      title: "Use years and 0 to 11 months, such as 61 years 04 months." }),
    decimal("resale_price", "Resale price (S$)"),
  ],
  properties: [
    required("blk_no", "Block"),
    required("street", "Street", { choices: "street_name" }),
    required("bldg_contract_town", "Building contract town code", { placeholder: "AMK" }),
    whole("max_floor_lvl", "Highest floor"),
    whole("year_completed", "Year completed", YEAR),
    yesNo("residential", "Residential"),
    yesNo("commercial", "Commercial"),
    yesNo("market_hawker", "Market or hawker centre"),
    yesNo("miscellaneous", "Miscellaneous"),
    yesNo("multistorey_carpark", "Multi-storey car park"),
    yesNo("precinct_pavilion", "Precinct pavilion"),
    whole("total_dwelling_units", "Total dwelling units", { check: dwellingTotal }),
    ...STOCK.map(([key, label]) => whole(key, label)),
  ],
  schools: [
    required("school_name", "School name"),
    required("address", "Address"),
    required("postal_code", "Postal code", { pattern: "\\d{6}", placeholder: "738907",
      title: "Use six digits.", inputMode: "numeric" }),
    text("dgp_code", "Planning area"),
    text("zone_code", "Zone"),
    text("url_address", "Website"),
    text("telephone_no", "Telephone"),
    text("telephone_no_2", "Second telephone"),
    text("fax_no", "Fax"),
    text("fax_no_2", "Second fax"),
    text("email_address", "Email"),
    text("mrt_desc", "Nearby MRT"),
    text("bus_desc", "Bus services"),
    text("principal_name", "Principal"),
    ...["first", "second", "third", "fourth", "fifth", "sixth"].map((word, index) =>
      text(`${word}_vp_name`, `Vice-principal ${index + 1}`)),
    text("type_code", "School type"),
    text("nature_code", "School nature"),
    text("session_code", "Session"),
    text("mainlevel_code", "Main level"),
    yesNo("sap_ind", "SAP school", { required: false }),
    yesNo("autonomous_ind", "Autonomous", { required: false }),
    yesNo("gifted_ind", "Gifted Education Programme", { required: false }),
    yesNo("ip_ind", "Integrated Programme", { required: false }),
    text("mothertongue1_code", "Mother tongue 1"),
    text("mothertongue2_code", "Mother tongue 2"),
    text("mothertongue3_code", "Mother tongue 3"),
  ],
  mrt_exits: [
    feature("OBJECTID", "Object ID", { type: "integer", required: true, min: 1 }),
    feature("STATION_NA", "Station name", { type: "text", required: true }),
    feature("EXIT_CODE", "Exit code", { type: "text", required: true }),
    ...POINT,
  ],
  hawker_centres: [
    feature("OBJECTID", "Object ID", { type: "integer", required: true, min: 1 }),
    feature("NAME", "Name", { type: "text", required: true }),
    feature("NUMBER_OF_COOKED_FOOD_STALLS", "Cooked-food stalls", { type: "integer", min: 0 }),
    ...POINT,
  ],
};

export const pathOf = (field) => field.path || [field.key];

export function valueAt(record, path) {
  return path.reduce((value, key) => (value == null ? undefined : value[key]), record);
}

export function withValue(record, path, value) {
  const next = structuredClone(record);
  let target = next;
  for (const [index, key] of path.slice(0, -1).entries()) {
    if (target[key] === null || typeof target[key] !== "object") {
      target[key] = typeof path[index + 1] === "number" ? [] : {};
    }
    target = target[key];
  }
  target[path.at(-1)] = value;
  return next;
}

// Every field of a record: the known fields first, then any other source
// properties, so nothing in the record is hidden from the form.
export function formFields(kind, record) {
  const known = RECORD_FIELDS[kind] || [];
  const inProperties = known.some((field) => field.path?.[0] === "properties");
  const properties = record.properties;
  const source = !inProperties ? record
    : properties && typeof properties === "object" && !Array.isArray(properties) ? properties : {};
  const listed = new Set(known.map((field) => (inProperties ? field.path?.[1] : field.key)));
  const extra = Object.keys(source).filter((key) => !listed.has(key))
    .map((key) => {
      const value = source[key];
      return { key, label: key, path: inProperties ? ["properties", key] : [key],
        type: typeof value === "number" ? "number" : typeof value === "boolean" ? "yesno" : "text",
        nullable: value === null };
    });
  return [...known, ...extra];
}

const YES = new Set(["y", "yes", "true"]);
const NO = new Set(["n", "no", "false"]);

// The text an input shows for a stored value.
export function shownValue(field, value) {
  if (value === null || value === undefined) return "";
  if (field.type === "yesno") {
    const word = String(value).toLowerCase();
    return YES.has(word) ? "true" : NO.has(word) ? "false" : "";
  }
  return String(value);
}

// The JSON value stored for an input's text, keeping the types the server reads.
export function storedValue(field, input) {
  // An emptied optional field is not recorded; an emptied required one stays
  // text so the server reports it as missing.
  if (input === "") return field.required || field.nullable === false ? "" : null;
  if (field.type === "yesno") return input === "true";
  if (field.type === "integer") return /^\d+$/.test(input) ? Number(input) : input;
  if (field.type === "coordinate" || field.type === "number") {
    return Number.isFinite(Number(input)) ? Number(input) : input;
  }
  return input;
}
