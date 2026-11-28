import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";

function json(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

function comparisonItem(id) {
  return {
    sale: {
      resale_id: id, registration_month: "2025-01", resale_price: id * 100000,
      flat_type: "4 ROOM", floor_area_sqm: 95, price_per_sqm: 5000,
      storey_lower: 0, storey_upper: 2, flat_model: "Improved",
      remaining_lease_months: 600,
    },
    block: { block_id: id, blk_no: String(id), street_name: "TEST STREET", town: "BEDOK" },
    property: id === 2 ? null : {
      year_completed: 2000, max_floor_lvl: 0, total_dwelling_units: 0,
      residential: false, commercial: false, market_hawker: false,
      miscellaneous: false, multistorey_carpark: false, precinct_pavilion: false,
    },
    proximity: {
      location: id === 3 ? null : { latitude: 1.3, longitude: 103.8 },
      school_coordinate_coverage: id === 3 ? null : { mapped: 2, total: 3, unmapped: 1 },
      notices: id === 3 ? ["Block coordinates are unavailable."] : [],
      accessibility: {
        thresholds_m: [500, 1000, 2000],
        mrt_stations: id === 3
          ? { status: "unavailable", cumulative: null, bands: null }
          : { status: "complete", cumulative: [id, id + 1, id + 2], bands: [id, 1, 1] },
        hawker_centres: { status: "unavailable", cumulative: null, bands: null },
      },
      summary: {
        schools: { status: id === 3 ? "unavailable" : "partial", count: id === 3 ? null : 0, nearest_distance_metres: null },
        mrt_exits: { status: id === 3 ? "unavailable" : "complete", count: id === 3 ? null : 2, nearest_distance_metres: id === 3 ? null : 125 },
        mrt_stations: { status: id === 3 ? "unavailable" : "complete", count: id === 3 ? null : 1, nearest_distance_metres: id === 3 ? null : 125 },
        hawker_centres: { status: "unavailable", count: null, nearest_distance_metres: null },
      },
    },
  };
}

function openApp(ids = [], url = "/compare") {
  sessionStorage.setItem("hdbms:comparison-ids", JSON.stringify(ids));
  window.history.replaceState({}, "", url);
  return render(<BrowserRouter><App /></BrowserRouter>);
}

function mockCompare() {
  const fetcher = vi.fn((url) => {
    if (url.startsWith("/api/compare?")) {
      const params = new URL(url, "http://localhost").searchParams;
      const ids = params.get("ids").split(",").map(Number);
      return Promise.resolve(json({ radius_m: Number(params.get("radius_m")),
        distance_type: "geographical", items: ids.map(comparisonItem) }));
    }
    if (url === "/api/filter-options") return Promise.resolve(json({
      town: [], flat_type: [], flat_model: [], street_name: [],
    }));
    if (url.startsWith("/api/transactions?")) return Promise.resolve(json({
      items: [], total: 0, page: 1, page_size: 20,
    }));
    if (url === "/api/transactions/1") {
      const { sale, block, property } = comparisonItem(1);
      return Promise.resolve(json({ sale, block, property }));
    }
    if (url.startsWith("/api/blocks/1/nearby?")) return Promise.resolve(json({
      ...comparisonItem(1).proximity, radius_m: 1000, amenities: [], stations: [],
    }));
    if (url.startsWith("/api/blocks/1/sales?")) return Promise.resolve(json({
      items: [], total: 0, page: 1, page_size: 5,
    }));
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

beforeEach(() => { sessionStorage.clear(); window.history.replaceState({}, "", "/"); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("empty comparison links to Explore without an API request", async () => {
  const fetcher = mockCompare();
  openApp();
  expect(screen.getByText("No sales selected yet")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Explore past sales" })).toBeTruthy();
  expect(screen.getByText("Find recorded sales on Explore.")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
});

// At a glance is a table with a column per sale; each sale also has its own card.
async function findTable() {
  return within(await screen.findByRole("region", { name: "Selected sale comparison" }));
}

function saleColumn(position, id) {
  return screen.findByRole("region", { name: `Sale ${position} · #${id}` });
}

function cell(table, rowName, position) {
  const row = table.getByRole("rowheader", { name: rowName }).closest("tr");
  return within(row.querySelectorAll("td")[position - 1]);
}

test("one sale stays readable and invites another selection", async () => {
  mockCompare();
  openApp([2]);
  const card = await saleColumn(1, 2);
  expect(within(card).getByText("S$200,000")).toBeTruthy();
  expect(within(card).getByText("Property information is not recorded for this block.")).toBeTruthy();
  expect(screen.getByText("Add another sale to compare prices and amenities.")).toBeTruthy();
  expect(screen.getByText("Add another sale")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Explore past sales" })).toBeTruthy();
});

test("comparison shows fixed cumulative station counts for each property", async () => {
  mockCompare();
  openApp([1, 2, 3]);
  const cards = await screen.findAllByRole("region", { name: /^Sale \d/ });
  expect(within(cards[0]).getByRole("row", { name: "1 km 2 Unavailable" })).toBeTruthy();
  expect(within(cards[1]).getByRole("row", { name: "1 km 3 Unavailable" })).toBeTruthy();
  expect(within(cards[2]).getByRole("row", { name: "1 km Unavailable Unavailable" })).toBeTruthy();
});

test("four sales follow selection order and show distinct availability states", async () => {
  const fetcher = mockCompare();
  openApp([4, 2, 1, 3]);
  const fourth = await saleColumn(4, 3);
  const table = await findTable();
  expect(screen.getAllByRole("region", { name: /^Sale \d/ }).map((card) => card.getAttribute("aria-label")))
    .toEqual(["Sale 1 · #4", "Sale 2 · #2", "Sale 3 · #1", "Sale 4 · #3"]);
  expect(fetcher.mock.calls.some(([url]) => url.includes("ids=4%2C2%2C1%2C3") && url.includes("radius_m=1000"))).toBe(true);
  const first = screen.getByRole("region", { name: "Sale 1 · #4" }).textContent;
  for (const text of ["0 recorded (partial data)", "Unavailable", "2 · nearest 125 m", "1 · nearest 125 m"]) {
    expect(first).toContain(text);
  }
  expect(fourth.textContent).toContain("Unavailable");
  expect(table.getByText("Sale 4: block coordinates are unavailable.")).toBeTruthy();
  expect(table.getByRole("rowheader", { name: "Resale price" })).toBeTruthy();
  expect(cell(table, "Resale price", 2).getByText("−S$200,000 vs reference")).toBeTruthy();
  // A lower price is the better direction: a green fall of 50%.
  expect(cell(table, "Resale price", 2).getByText("50%")).toBeTruthy();
  expect(cell(table, "Resale price", 2).getByText("(better)")).toBeTruthy();
});

test("removing and clearing selections updates storage and comparison", async () => {
  const fetcher = mockCompare();
  openApp([3, 1, 2]);
  await saleColumn(3, 2);
  fireEvent.click(screen.getByRole("button", { name: "Remove sale #1 from comparison" }));
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[3,2]");
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes("ids=3%2C2"))).toBe(true));
  fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
  expect(screen.getByText("No sales selected yet")).toBeTruthy();
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[]");
});

test("the shared radius changes one comparison request after adjustment", async () => {
  const fetcher = mockCompare();
  openApp([1, 2]);
  await saleColumn(2, 2);
  fireEvent.change(screen.getByRole("slider", { name: /Nearby radius/ }), { target: { value: "2000" } });
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes("radius_m=2000"))).toBe(true));
  expect(screen.getByText("Distances are straight-line, not walking routes.")).toBeTruthy();
});

test("a missing sale is identified without clearing other selections", async () => {
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url.startsWith("/api/compare?")) return Promise.resolve(json({ error: { message: "Not found" } }, 404));
    if (url === "/api/transactions/2") return Promise.resolve(json({ error: { message: "Not found" } }, 404));
    if (url === "/api/transactions/1") return Promise.resolve(json(comparisonItem(1)));
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  }));
  openApp([1, 2]);
  expect(await screen.findByText("A selected sale is no longer available")).toBeTruthy();
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[1,2]");
  fireEvent.click(screen.getByRole("button", { name: "Remove sale #2" }));
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[1]");
});

test("failed comparison retains selection and offers retry", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json({ error: { message: "Database unavailable" } }, 503))));
  openApp([1, 2]);
  expect(await screen.findByText("Comparison is unavailable")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[1,2]");
});

test("a selected sale opens in Detail and returns to Compare", async () => {
  mockCompare();
  openApp([1, 2]);
  const header = await saleColumn(1, 1);
  fireEvent.click(within(header).getByRole("link", { name: "1 TEST STREET" }));
  expect(await screen.findByRole("heading", { name: "1 TEST STREET" })).toBeTruthy();
  expect(window.location.pathname).toBe("/sales/1");
  fireEvent.click(screen.getByRole("link", { name: /Back to comparison/ }));
  await waitFor(() => expect(window.location.pathname).toBe("/compare"));
  expect(await saleColumn(2, 2)).toBeTruthy();
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[1,2]");
});

test("At a glance labels the best record and compares the rest with the first sale", async () => {
  mockCompare();
  openApp([1, 2]);
  await saleColumn(2, 2);
  const table = await findTable();
  expect(cell(table, "Resale price", 1).getByText("Lowest")).toBeTruthy();
  expect(cell(table, "Resale price", 1).getByText("Reference")).toBeTruthy();
  expect(cell(table, "Resale price", 2).getByText("+S$100,000 vs reference")).toBeTruthy();
  // A higher price is worse: a red rise of 100%. No difference has no arrow.
  expect(cell(table, "Resale price", 2).getByText("100%")).toBeTruthy();
  expect(cell(table, "Resale price", 2).getByText("(worse)").closest("small").className).toContain("text-destructive");
  expect(cell(table, "Nearest MRT exit", 2).getByText("+0 m vs reference")).toBeTruthy();
  expect(cell(table, "Nearest MRT exit", 2).queryByText(/better|worse/)).toBeNull();
});

test("a comparison link replaces the selection", async () => {
  mockCompare();
  sessionStorage.setItem("hdbms:comparison-ids", "[3]");
  window.history.replaceState({}, "", "/compare?ids=2,1");
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await saleColumn(1, 2)).toBeTruthy();
  expect(await saleColumn(2, 1)).toBeTruthy();
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[2,1]");
  expect(window.location.search).toBe("");
});
