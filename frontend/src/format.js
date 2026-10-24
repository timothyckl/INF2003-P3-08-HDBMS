const numberFormat = new Intl.NumberFormat("en-SG", { maximumFractionDigits: 2 });
const monthFormat = new Intl.DateTimeFormat("en-SG", {
  month: "short", year: "numeric", timeZone: "UTC",
});

export function saleMonth(value) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value || "")) {
    return value || "Month not recorded";
  }
  return monthFormat.format(new Date(`${value}-01T00:00:00Z`));
}

export function recorded(value, suffix = "") {
  return value === null || value === undefined
    ? "Not recorded"
    : `${numberFormat.format(value)}${suffix}`;
}

export function money(value) {
  return value === null || value === undefined
    ? "Not recorded"
    : `S$${numberFormat.format(value)}`;
}

export function address(block) {
  return [block.blk_no, block.street_name].filter(
    (part) => part !== null && part !== undefined && part !== "",
  ).join(" ") || "Address not recorded";
}
