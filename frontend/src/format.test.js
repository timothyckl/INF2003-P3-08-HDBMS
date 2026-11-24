import { expect, test } from "vitest";
import { leaseLeft, parseMonth } from "./format";

test.each([
  ["2021-06", "2021-06"],
  ["JUN-21", "2021-06"], ["JUN-2021", "2021-06"], ["JUN21", "2021-06"], ["JUN2021", "2021-06"],
  ["jun-21", "2021-06"], ["jun-2021", "2021-06"], ["jun21", "2021-06"], ["jun2021", "2021-06"],
  ["06-2021", "2021-06"], ["06-21", "2021-06"], ["062021", "2021-06"], ["0621", "2021-06"],
  ["JUNE-21", "2021-06"], ["JUNE-2021", "2021-06"], ["JUNE21", "2021-06"], ["JUNE2021", "2021-06"],
  ["june-21", "2021-06"], ["june-2021", "2021-06"], ["june21", "2021-06"], ["june2021", "2021-06"],
  ["JUN 21", "2021-06"], ["jun 2021", "2021-06"], ["06 21", "2021-06"], ["06 2021", "2021-06"],
  ["JUNE 21", "2021-06"], ["june 2021", "2021-06"], ["Jun  2021", "2021-06"], ["Jun - 2021", "2021-06"],
  ["06 - 21", "2021-06"], ["2021 - 06", "2021-06"],
  ["6-2021", "2021-06"], ["Sept 2026", "2026-09"], [" dec-17 ", "2017-12"],
])("%s is read as %s", (text, month) => {
  expect(parseMonth(text)).toBe(month);
});

test.each(["", "2021", "202106", "13-2021", "00-21", "ju-2021", "junee-21", "jun-021", "2021/06"])(
  "%s is not a month", (text) => {
    expect(parseMonth(text)).toBeNull();
  },
);

test.each([
  [0, "0 mths"], [1, "1 mth"], [12, "1 yr"], [13, "1 yr 1 mth"],
  [25, "2 yrs 1 mth"], [27, "2 yrs 3 mths"],
])("%s remaining lease months are formatted as %s", (months, formatted) => {
  expect(leaseLeft(months)).toBe(formatted);
});
