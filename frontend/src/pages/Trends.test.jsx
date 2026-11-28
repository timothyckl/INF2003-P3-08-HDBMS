import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";

const monthRow = {
  month: "2025-01", transactions: 2, mean_price: 500000,
  median_price: 490000, mean_price_per_sqm: 5000,
};
const townRow = {
  town: "YISHUN", transactions: 3, mean_price: 550000,
  median_price: 530000, mean_price_per_sqm: 5500,
};

function json(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

function mockApi(items = { month: [monthRow], town: [townRow] }) {
  const fetcher = vi.fn((url) => {
    if (url === "/api/filter-options") return Promise.resolve(json({
      town: [null, "YISHUN"], flat_type: ["4 ROOM"], street_name: [], flat_model: [],
    }));
    if (url.startsWith("/api/trends?")) {
      const by = new URL(url, "http://localhost").searchParams.get("by") || "month";
      return Promise.resolve(json({ by, items: items[by] }));
    }
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

beforeEach(() => { sessionStorage.clear(); window.history.replaceState({}, "", "/trends"); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("monthly figures use backend values and expose every measure", async () => {
  const fetcher = mockApi();
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByRole("table", {}, { timeout: 10000 })).toBeTruthy();
  const table = screen.getByRole("table");
  expect(within(table).getByText("Jan 2025")).toBeTruthy();
  expect(within(table).getByText("S$500,000")).toBeTruthy();
  expect(within(table).getByText("S$490,000")).toBeTruthy();
  expect(within(table).getByText("S$5,000")).toBeTruthy();
  expect(within(table).getByText("2")).toBeTruthy();
  expect(screen.getByRole("region", { name: "Historical resale chart" })).toBeTruthy();
  const summary = screen.getByRole("group", { name: "Trend summary" });
  expect(within(summary).getByText("Latest median")).toBeTruthy();
  expect(within(summary).getByText("S$490,000")).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Measure" }).value).toBe("prices");
  fireEvent.change(screen.getByRole("combobox", { name: "Measure" }), { target: { value: "transactions" } });
  expect(screen.getByText(/Recorded sales \(sales\) by sale month/)).toBeTruthy();
  expect(fetcher.mock.calls.some(([url]) => url === "/api/trends?")).toBe(true);
});

test("town grouping, filters, reload state, and clearing follow the URL", async () => {
  const fetcher = mockApi();
  window.history.replaceState({}, "", "/trends?by=town&town=YISHUN&completed_from=2000");
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByRole("table", {}, { timeout: 10000 })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Town" }).getAttribute("aria-pressed")).toBe("true");
  expect(fetcher.mock.calls.some(([url]) => url.includes("/api/trends?") && url.includes("completed_from=2000"))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Month" }));
  await waitFor(() => expect(window.location.search).toContain("town=YISHUN"));
  expect(window.location.search).not.toContain("by=town");
  fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
  await waitFor(() => expect(window.location.search).toBe("") );
});

test("typed months are sent as YYYY-MM and unreadable months are held back", async () => {
  const fetcher = mockApi();
  render(<BrowserRouter><App /></BrowserRouter>);
  const from = await screen.findByLabelText("From month", {}, { timeout: 10000 });
  const to = screen.getByLabelText("To month");
  expect(from.placeholder).toBe("Jan 2017");
  fireEvent.change(from, { target: { value: "jun 2021" } });
  fireEvent.change(to, { target: { value: "13-21" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  expect(to.validationMessage).toBe("Enter a month such as Jan 2021, 01-21 or 2021-01.");
  expect(window.location.search).toBe("");
  fireEvent.input(to, { target: { value: "DECEMBER-21" } });
  expect(to.validationMessage).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() => expect(window.location.search).toBe("?month_from=2021-06&month_to=2021-12"));
  expect(fetcher.mock.calls.some(([url]) => url === "/api/trends?month_from=2021-06&month_to=2021-12")).toBe(true);
});

test("a search term in the URL is not applied to trends", async () => {
  const fetcher = mockApi();
  window.history.replaceState({}, "", "/trends?q=green%20secondary&town=YISHUN");
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByRole("table", {}, { timeout: 10000 })).toBeTruthy();
  const trendCalls = fetcher.mock.calls.filter(([url]) => url.startsWith("/api/trends?"));
  expect(trendCalls.map(([url]) => url)).toEqual(["/api/trends?town=YISHUN"]);
});

test("empty, invalid, and database errors have separate feedback", async () => {
  mockApi({ month: [], town: [] });
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByText("No transactions match these filters")).toBeTruthy();
  cleanup();
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url === "/api/filter-options") return Promise.resolve(json({ town: [], flat_type: [], street_name: [], flat_model: [] }));
    return Promise.resolve(json({ error: { message: "month_from must be YYYY-MM." } }, 400));
  }));
  window.history.replaceState({}, "", "/trends?month_from=bad");
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByText("Check your filters")).toBeTruthy();
  expect(screen.getByText("month_from must be YYYY-MM.")).toBeTruthy();
  cleanup();
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url === "/api/filter-options") return Promise.resolve(json({ town: [], flat_type: [], street_name: [], flat_model: [] }));
    return Promise.resolve(json({ error: { message: "private server detail" } }, 503));
  }));
  window.history.replaceState({}, "", "/trends");
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByText("Trends are unavailable")).toBeTruthy();
  expect(screen.queryByText("private server detail")).toBeNull();
});

test("exact figures list the latest six months first and can show them all", async () => {
  const months = Array.from({ length: 8 }, (_, index) => ({
    ...monthRow, month: `2025-0${index + 1}`, median_change_percent: index ? 2.5 : null,
  }));
  mockApi({ month: months, town: [townRow] });
  render(<BrowserRouter><App /></BrowserRouter>);
  const table = await screen.findByRole("table", {}, { timeout: 10000 });
  const monthNames = () => within(table).getAllByRole("rowheader").map((cell) => cell.textContent);
  expect(monthNames()).toEqual(["Aug 2025", "Jul 2025", "Jun 2025", "May 2025", "Apr 2025", "Mar 2025"]);
  expect(screen.getByText("Showing the latest 6 of 8 months")).toBeTruthy();
  // The latest month's change from the month before sits beside the latest median.
  expect(within(screen.getByRole("group", { name: "Trend summary" })).getByText("+2.5%")).toBeTruthy();
  // The period list reaches further back, or shows every month.
  fireEvent.change(screen.getByLabelText("Months shown"), { target: { value: "all" } });
  expect(monthNames().length).toBe(8);
  expect(screen.queryByText(/Showing the latest/)).toBeNull();
  fireEvent.change(screen.getByLabelText("Months shown"), { target: { value: "6" } });
  expect(monthNames().length).toBe(6);
});
