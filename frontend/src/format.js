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

export function formatRadius(metres) {
  return metres < 1000 ? `${metres} m` : `${metres / 1000} km`;
}

const ACRONYMS =new Set(["MRT", "LRT", "CHIJ", "NUS"]);
const MINOR_WORDS = new Set(["and", "of", "the"]);

// Source names are often all capitals; title-case those and keep mixed-case text as recorded.
export function displayName(value) {
  if (!value || /[a-z]/.test(value)) return value;
  return value.toLowerCase().replace(/[a-z0-9']+/g, (word, offset) => {
    if (ACRONYMS.has(word.toUpperCase()) || /\d/.test(word)) return word.toUpperCase();
    if (offset > 0 && MINOR_WORDS.has(word)) return word;
    return word[0].toUpperCase() + word.slice(1);
  });
}

export function address(block) {
  return [block.blk_no, block.street_name].filter(
    (part) => part !== null && part !== undefined && part !== "",
  ).join(" ") || "Address not recorded";
}
