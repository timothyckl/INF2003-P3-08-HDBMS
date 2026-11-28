import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";

// The map library needs WebGL, so tests replace the mini map with its label.
vi.mock("./MapCanvas", () => ({
  default: () => null,
  MiniMap: ({ label, radius }) => <div role="img" aria-label={label} data-radius={radius} />,
}));

const listSale = {
  resale_id: 7, block_id: 3, registration_month: "2025-01", town: "ANG MO KIO",
  blk_no: "406", street_name: "ANG MO KIO AVE 10", flat_type: "4 ROOM",
  floor_area_sqm: 95, resale_price: 500000, price_per_sqm: 5263.16,
  property_information_available: false,
};
const saleDetail = {
  sale: {
    resale_id: 7, registration_month: "2025-01", flat_type: "4 ROOM",
    storey_lower: 0, storey_upper: 2, floor_area_sqm: 95, flat_model: "Improved",
    lease_commence_year: 1980, remaining_lease_months: 0,
    resale_price: 500000, price_per_sqm: 5263.16,
  },
  block: { block_id: 3, blk_no: "406", street_name: "ANG MO KIO AVE 10", town: "ANG MO KIO" },
  property: null,
};
const nearby = {
  radius_m: 1000, distance_type: "geographical", location: { latitude: 1.3, longitude: 103.8 },
  notices: ["Some schools lack coordinates."], amenities: [], stations: [],
  accessibility: {
    thresholds_m: [500, 1000, 2000],
    mrt_stations: { status: "complete", cumulative: [1, 2, 3], bands: [1, 1, 1] },
    hawker_centres: { status: "complete", cumulative: [0, 1, 2], bands: [0, 1, 1] },
  },
  summary: {
    schools: { status: "partial", count: 0, nearest_distance_metres: null },
    mrt_exits: { status: "unavailable", count: null, nearest_distance_metres: null },
    mrt_stations: { status: "unavailable", count: null, nearest_distance_metres: null },
    hawker_centres: { status: "complete", count: 0, nearest_distance_metres: null },
  },
};

test("fixed accessibility counts are separate from the nearby radius", async () => {
  mockApi();
  openApp("/sales/7");
  const accessibility = within(await screen.findByRole("region", { name: "Amenity accessibility" }));
  expect(accessibility.getByRole("row", { name: "Within MRT stations Hawker centres" })).toBeTruthy();
  expect(accessibility.getByRole("row", { name: "1 km 2 1" })).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox", { name: "Nearby radius" }), { target: { value: "5000" } });
  expect(accessibility.getByRole("row", { name: "1 km 2 1" })).toBeTruthy();
});
const options = { town: ["ANG MO KIO"], flat_type: ["4 ROOM"], flat_model: [], street_name: [] };

function json(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

function mockApi({ nearbyFailure = false, relatedFailure = false, nearbyData = nearby, detail = saleDetail } = {}) {
  const fetcher = vi.fn((url) => {
    if (url === "/api/filter-options") return Promise.resolve(json(options));
    if (url.startsWith("/api/price-distribution?") || url === "/api/insights/places") {
      return Promise.resolve(json({ total: 0, bands: [], items: [] }));
    }
    if (url.startsWith("/api/transactions?")) return Promise.resolve(json({
      items: [listSale], total: 1, page: 2, page_size: 20,
    }));
    if (url === "/api/transactions/7") return Promise.resolve(json(detail));
    if (url.includes("/nearby")) return Promise.resolve(nearbyFailure
      ? json({ error: { message: "Unavailable" } }, 503) : json(nearbyData));
    if (url.includes("/sales?")) return Promise.resolve(relatedFailure
      ? json({ error: { message: "Unavailable" } }, 503)
      : json({ items: [listSale], total: 1, page: 1, page_size: 5 }));
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

// An Explore page that lists sale 7, where the comparison bar shows.
const EXPLORE = "/?town=ANG+MO+KIO&page=2";

function openApp(url = "/") {
  window.history.replaceState({}, "", url);
  return render(<BrowserRouter><App /></BrowserRouter>);
}

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("card link opens details while selection stays on Explore", async () => {
  mockApi();
  openApp("/?town=ANG+MO+KIO&page=2");
  const card = await screen.findByRole("article", { name: "Past sale 7" });
  fireEvent.click(within(card).getByRole("button", { name: "Add to comparison" }));
  expect(window.location.pathname).toBe("/");
  const dock = screen.getByRole("complementary", { name: "Selected past sales" });
  expect(within(dock).getByText("Selected for comparison")).toBeTruthy();
  expect(within(dock).getByText("1 of 4")).toBeTruthy();
  const link = within(card).getByRole("link", { name: "406 ANG MO KIO AVE 10" });
  expect(link.getAttribute("href")).toContain("/sales/7?from=");
  fireEvent.click(link);
  expect(await screen.findByRole("heading", { name: "406 ANG MO KIO AVE 10" })).toBeTruthy();
  expect(window.location.pathname).toBe("/sales/7");
});

test("selection persists across navigation and reload, then removes", async () => {
  sessionStorage.setItem("hdbms:comparison-ids", "[7]");
  mockApi();
  openApp("/sales/7");
  await screen.findByRole("heading", { name: "406 ANG MO KIO AVE 10" });
  // The details page has no comparison button or bar, and keeps the selection.
  expect(screen.queryByRole("button", { name: /comparison/ })).toBeNull();
  expect(screen.queryByRole("complementary", { name: "Selected past sales" })).toBeNull();
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[7]");
  // A restored selection keeps its order and is not replaced by page navigation.
  cleanup();
  sessionStorage.setItem("hdbms:comparison-ids", "[3,2,1,7]");
  openApp(EXPLORE);
  await screen.findByRole("article", { name: "Past sale 7" });
  expect(screen.getAllByRole("button", { name: /^Remove sale #/ }).map((button) => button.getAttribute("aria-label")))
    .toEqual(["Remove sale #3", "Remove sale #2", "Remove sale #1", "Remove sale #7"]);
  fireEvent.click(screen.getByRole("button", { name: "Remove sale #2" }));
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[3,1,7]");
});

test("selection storage is validated on reload", async () => {
  sessionStorage.setItem("hdbms:comparison-ids", '[3,3,0,"bad",2,1,7,8]');
  mockApi();
  openApp(EXPLORE);
  await screen.findByRole("article", { name: "Past sale 7" });
  const dock = screen.getByRole("complementary", { name: "Selected past sales" });
  expect(within(dock).getByText("Selected for comparison")).toBeTruthy();
  expect(within(dock).getByText("4 of 4")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: /^Remove sale #/ }).map((button) => button.getAttribute("aria-label")))
    .toEqual(["Remove sale #3", "Remove sale #2", "Remove sale #1", "Remove sale #7"]);
});

test("remove all clears the comparison bar", async () => {
  sessionStorage.setItem("hdbms:comparison-ids", "[3,2,1,4]");
  mockApi();
  openApp(EXPLORE);
  const card = await screen.findByRole("article", { name: "Past sale 7" });
  expect(within(card).getByRole("button", { name: "Add to comparison" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Remove all" }));
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[]");
  expect(screen.queryByRole("complementary", { name: "Selected past sales" })).toBeNull();
  expect(within(card).getByRole("button", { name: "Add to comparison" }).disabled).toBe(false);
});

test("adding is disabled at four sales and the bar names added sales by address", async () => {
  sessionStorage.setItem("hdbms:comparison-ids", "[3,2,1,4]");
  mockApi();
  openApp(EXPLORE);
  const card = await screen.findByRole("article", { name: "Past sale 7" });
  const add = within(card).getByRole("button", { name: "Add to comparison" });
  expect(add.disabled).toBe(true);
  expect(add.title).toBe("Four sales are selected. Remove one to add another.");
  fireEvent.click(add);
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[3,2,1,4]");
  fireEvent.click(screen.getByRole("button", { name: "Remove sale #2" }));
  expect(add.disabled).toBe(false);
  fireEvent.click(add);
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[3,1,4,7]");
  const bar = screen.getByRole("complementary", { name: "Selected past sales" });
  expect(within(bar).getByText("406 ANG MO KIO AVE 10")).toBeTruthy();
  expect(within(bar).getByRole("button", { name: "Remove 406 ANG MO KIO AVE 10, Jan 2025" })).toBeTruthy();
});

test("return from a reloaded detail page restores search URL and position", async () => {
  mockApi();
  const from = "/?town=ANG+MO+KIO&page=2";
  sessionStorage.setItem(`hdbms:explore-scroll:${from}`, "740");
  openApp(`/sales/7?${new URLSearchParams({ from })}`);
  await screen.findByRole("heading", { name: "406 ANG MO KIO AVE 10" });
  fireEvent.click(screen.getByRole("link", { name: /Back to results/ }));
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe(from));
  await screen.findByRole("article", { name: "Past sale 7" });
  await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 740));
});

test("direct detail links use Explore as fallback and reject external return paths", async () => {
  mockApi();
  openApp("/sales/7?from=https%3A%2F%2Fevil.example");
  await screen.findByRole("heading", { name: "406 ANG MO KIO AVE 10" });
  fireEvent.click(screen.getByRole("link", { name: /Back to results/ }));
  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/"));
});

test("missing property, zero and unavailable amenities remain distinct", async () => {
  mockApi();
  openApp("/sales/7");
  expect(await screen.findByText("Property information is not recorded for this block.")).toBeTruthy();
  expect(screen.getByText("0 mths (0 months)")).toBeTruthy();
  const school = await screen.findByRole("region", { name: "Schools" });
  expect(within(school).getByText("0 within 1 km")).toBeTruthy();
  expect(within(school).getByText(/Partial data/)).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "MRT exits" })).getByText("Unavailable")).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "MRT stations" })).queryByText(/Nearest recorded exit/)).toBeNull();
  expect(screen.getByText(/Distances are geographical, not walking distances/)).toBeTruthy();
});

test("radius buttons reload nearby places and redraw the mini map", async () => {
  const fetcher = mockApi();
  openApp("/sales/7");
  const map = await screen.findByRole("img", { name: "Map of this block and the amenities within 1 km" });
  expect(map.dataset.radius).toBe("1000");
  const radius = screen.getByRole("combobox", { name: "Nearby radius" });
  expect(radius.value).toBe("1000");
  fireEvent.change(radius, { target: { value: "2000" } });
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url === "/api/blocks/3/nearby?radius_m=2000")).toBe(true));
  expect(await screen.findByRole("img", { name: "Map of this block and the amenities within 2 km" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open in map" }).getAttribute("href")).toBe("/?view=map&map_block=3");
});

test("station distance names the nearest recorded exit", async () => {
  mockApi({ nearbyData: {
    ...nearby,
    summary: {
      ...nearby.summary,
      mrt_stations: { status: "complete", count: 1, nearest_distance_metres: 350 },
    },
  } });
  openApp("/sales/7");
  const stations = await screen.findByRole("region", { name: "MRT stations" });
  expect(within(stations).getByText("Nearest recorded exit: 350 m")).toBeTruthy();
});

test("nearby and related failures do not hide the sale", async () => {
  mockApi({ nearbyFailure: true, relatedFailure: true });
  openApp("/sales/7");
  expect(await screen.findByRole("heading", { name: "406 ANG MO KIO AVE 10" })).toBeTruthy();
  expect(await screen.findByText("Nearby amenities are unavailable")).toBeTruthy();
  expect(await screen.findByText("Other sales are unavailable")).toBeTruthy();
  expect(screen.getByText("S$500,000")).toBeTruthy();
});

test("invalid and missing sale IDs show separate states without secondary requests", async () => {
  const fetcher = mockApi();
  const invalid = openApp("/sales/not-a-number");
  expect(screen.getByText("Invalid sale ID")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  invalid.unmount();
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json({ error: { message: "Past sale not found." } }, 404))));
  openApp("/sales/999");
  expect(await screen.findByText("Past sale not found")).toBeTruthy();
});

test("property information shows block uses, the lease bar and the unit mix", async () => {
  const property = {
    year_completed: 1978, max_floor_lvl: 12, total_dwelling_units: 220,
    residential: true, commercial: false, market_hawker: false, miscellaneous: false,
    multistorey_carpark: false, precinct_pavilion: null,
    dwelling_mix: [
      { dwelling_type: "2room", tenure: "rental", unit_count: 139 },
      { dwelling_type: "2room", tenure: "sold", unit_count: 81 },
    ],
  };
  mockApi({ detail: { ...saleDetail, sale: { ...saleDetail.sale, remaining_lease_months: 736 }, property } });
  openApp("/sales/7");
  const uses = await screen.findByRole("group", { name: "Block uses" });
  expect(within(uses).getByText("Residential").nextSibling.textContent).toBe("Yes");
  expect(within(uses).getByText("Precinct pavilion").nextSibling.textContent).toBe("Not recorded");
  expect(screen.getByText("Unit mix")).toBeTruthy();
  expect(screen.getByRole("img", { name: "2-room rental: 139, 2-room sold: 81" })).toBeTruthy();
  expect(screen.getByText("61 yrs 4 mths (736 months)")).toBeTruthy();
});
