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

const MONTH_NAMES = [
  "january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december",
];

function monthNumber(name) {
  if (name === "sept") return 9;
  const index = MONTH_NAMES.findIndex((month) => name === month || name === month.slice(0, 3));
  return index + 1;
}

// Reads YYYY-MM, MM-YY(YY), MON-YY(YY) or MONTH-YY(YY) in any letter case,
// separated by a dash, spaces or nothing. Returns YYYY-MM, or null.
export function parseMonth(text) {
  const value = text.trim().toLowerCase();
  const parts = value.match(/^(\d{4})\s*-\s*(\d{2})$/)?.slice(1, 3).reverse()
    ?? value.match(/^(\d{1,2})(?:\s*-\s*|\s+)(\d{2}|\d{4})$/)?.slice(1, 3)
    ?? value.match(/^(\d{2})(\d{2}|\d{4})$/)?.slice(1, 3)
    ?? value.match(/^([a-z]+)\s*-?\s*(\d{2}|\d{4})$/)?.slice(1, 3);
  if (!parts) return null;
  const [monthText, yearText] = parts;
  const month = /^\d+$/.test(monthText) ? Number(monthText) : monthNumber(monthText);
  if (month < 1 || month > 12) return null;
  const year = yearText.length === 2 ? `20${yearText}` : yearText;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function recorded(value, suffix = "") {
  return value === null || value === undefined
    ? "Not recorded"
    : `${numberFormat.format(value)}${suffix}`;
}

// Remaining lease as "89 yrs 3 mths", or null when not recorded.
export function leaseLeft(months) {
  if (months == null || !Number.isFinite(Number(months))) return null;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [
    years && `${years} ${years === 1 ? "yr" : "yrs"}`,
    rest && `${rest} ${rest === 1 ? "mth" : "mths"}`,
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : "0 mths";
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
