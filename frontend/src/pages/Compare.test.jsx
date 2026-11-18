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

test("one sale stays readable and invites another selection", async () => {
  mockCompare();
  openApp([2]);
  const card = await screen.findByRole("article", { name: "Selected sale 1: 2" });
  expect(within(card).getByText("S$200,000")).toBeTruthy();
  expect(within(card).getByText("Property information is not recorded for this block.")).toBeTruthy();
  expect(screen.getByText("Add another sale to compare prices and amenities.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Add another sale from Explore" })).toBeTruthy();
});

test("four sales follow selection order and show distinct availability states", async () => {
  const fetcher = mockCompare();
  openApp([4, 2, 1, 3]);
  await screen.findByRole("article", { name: "Selected sale 4: 3" });
  expect(screen.getAllByRole("article").map((card) => card.getAttribute("aria-label")))
    .toEqual(["Selected sale 1: 4", "Selected sale 2: 2", "Selected sale 3: 1", "Selected sale 4: 3"]);
  expect(fetcher.mock.calls.some(([url]) => url.includes("ids=4%2C2%2C1%2C3") && url.includes("radius_m=1000"))).toBe(true);
  const first = screen.getByRole("article", { name: "Selected sale 1: 4" });
  expect(within(first).getByText("0 recorded (partial data)")).toBeTruthy();
  expect(within(first).getByText("Unavailable")).toBeTruthy();
  expect(within(first).getByText("2 within radius")).toBeTruthy();
  expect(within(first).getByText("1 within radius")).toBeTruthy();
  expect(within(screen.getByRole("article", { name: "Selected sale 4: 3" }))
    .getByText("Block coordinates are unavailable.")).toBeTruthy();
  const summary = screen.getByRole("region", { name: "Comparison summary" });
  expect(within(summary).getByRole("rowheader", { name: "Resale price" })).toBeTruthy();
  expect(within(summary).getByText("−S$200,000 vs Sale 1")).toBeTruthy();
  expect(screen.getByText(/historical transactions, not homes currently for sale/i)).toBeTruthy();
});

test("removing and clearing selections updates storage and comparison", async () => {
  const fetcher = mockCompare();
  openApp([3, 1, 2]);
  await screen.findByRole("article", { name: "Selected sale 3: 2" });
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
  await screen.findByRole("article", { name: "Selected sale 2: 2" });
  fireEvent.change(screen.getByRole("slider", { name: /Nearby radius/ }), { target: { value: "2000" } });
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes("radius_m=2000"))).toBe(true));
  expect(screen.getByText(/Nearest distances are geographical/)).toBeTruthy();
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
  const card = await screen.findByRole("article", { name: "Selected sale 1: 1" });
  fireEvent.click(within(card).getByRole("link", { name: "1 TEST STREET" }));
  expect(await screen.findByRole("heading", { name: "1 TEST STREET" })).toBeTruthy();
  expect(window.location.pathname).toBe("/sales/1");
  fireEvent.click(screen.getByRole("link", { name: /Back to comparison/ }));
  await waitFor(() => expect(window.location.pathname).toBe("/compare"));
  expect(await screen.findByRole("article", { name: "Selected sale 2: 2" })).toBeTruthy();
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[1,2]");
});
