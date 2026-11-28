import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";

const items = [
  {
    distance_min_metres: 0,
    distance_max_metres: 500,
    transactions: 40,
    blocks: 6,
    median_price: 500000,
    median_price_per_sqm: 5400,
    reliable: true,
  },
  {
    distance_min_metres: 500,
    distance_max_metres: 1000,
    transactions: 12,
    blocks: 2,
    median_price: 480000,
    median_price_per_sqm: 5000,
    reliable: false,
  },
  ...[
    [1000, 2000],
    [2000, 5000],
  ].map(([distance_min_metres, distance_max_metres]) => ({
    distance_min_metres,
    distance_max_metres,
    transactions: 0,
    blocks: 0,
    median_price: null,
    median_price_per_sqm: null,
    reliable: false,
  })),
];

const insight = {
  place: { name: "YISHUN MRT STATION", kind: "MRT station" },
  radius_metres: 5000,
  minimum_sample: 30,
  minimum_blocks: 5,
  items,
  observed_difference: {
    near_distance_min_metres: 0,
    near_distance_max_metres: 500,
    far_distance_min_metres: 500,
    far_distance_max_metres: 1000,
    near_median_price_per_sqm: 5400,
    far_median_price_per_sqm: 5000,
    percent: 8,
  },
  correlation_price_per_sqm: -0.2,
  coverage: { total: 60, mapped: 59, within_radius: 52, unmapped: 1 },
};

const places = [
  { name: "YISHUN MRT STATION", kind: "MRT station" },
  { name: "YISHUN SECONDARY SCHOOL", kind: "school" },
  { name: "Chong Pang Hawker Centre & Market", kind: "hawker centre" },
];

function json(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

function mockApi(result = insight) {
  const fetcher = vi.fn((url) => {
    if (url === "/api/filter-options") {
      return Promise.resolve(json({
        town: ["YISHUN"],
        flat_type: ["4 ROOM"],
        street_name: [],
        flat_model: [],
      }));
    }
    if (url === "/api/insights/places") {
      return Promise.resolve(json({ items: places, available: {} }));
    }
    if (url.startsWith("/api/insights?")) {
      return Promise.resolve(json(result));
    }
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState({}, "", "/insights");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("starts with guidance and waits for a named place", async () => {
  const fetcher = mockApi();
  render(<BrowserRouter><App /></BrowserRouter>);

  expect(await screen.findByText(
    "Choose a place to start",
    {},
    { timeout: 10000 },
  )).toBeTruthy();
  expect(screen.getByLabelText("Choose a school, MRT station, or hawker centre")).toBeTruthy();
  expect(screen.queryByLabelText("Flat type")).toBeNull();
  expect(fetcher.mock.calls.some(([url]) => url === "/api/filter-options")).toBe(false);
  expect(fetcher.mock.calls.every(([url]) => !url.startsWith("/api/insights?"))).toBe(true);
});

test("place choices still work when filters are unavailable", async () => {
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url === "/api/filter-options") {
      return Promise.reject(new Error("filters unavailable"));
    }
    if (url === "/api/insights/places") {
      return Promise.resolve(json({
        items: places.slice(0, 2),
        available: { school: true, "MRT station": true, "hawker centre": false },
      }));
    }
    if (url.startsWith("/api/insights?")) return Promise.resolve(json(insight));
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  }));
  window.history.replaceState({}, "", "/insights?place=YISHUN+MRT+STATION&kind=MRT+station");

  render(<BrowserRouter><App /></BrowserRouter>);

  expect(await screen.findByRole("heading", { name: "Yishun MRT Station" })).toBeTruthy();
  expect(await screen.findByText("The filters could not load.")).toBeTruthy();
  expect(screen.getByText(/Hawker centre choices are not available/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Yishun Secondary School" })).toBeTruthy();
});

test("selects an autocomplete choice and explains the observed result", async () => {
  const fetcher = mockApi();
  render(<BrowserRouter><App /></BrowserRouter>);
  const input = await screen.findByLabelText("Choose a school, MRT station, or hawker centre");

  fireEvent.change(input, { target: { value: "Yishun MRT" } });
  const choices = await screen.findByRole("listbox");
  fireEvent.click(within(choices).getByText("Yishun MRT Station"));

  const table = await screen.findByRole("table", {}, { timeout: 10000 });
  expect(window.location.search).toBe("?place=YISHUN+MRT+STATION&kind=MRT+station");
  expect(screen.getByRole("heading", { name: "Yishun MRT Station" })).toBeTruthy();
  // View on map opens this station's details on the map.
  expect(screen.getByRole("link", { name: "View on map" }).getAttribute("href"))
    .toBe("/?q=Yishun+MRT+Station&view=map&map_place=mrt_exits%3AYISHUN+MRT+STATION");
  expect(screen.getByRole("region", { name: "Prices by distance chart" })).toBeTruthy();
  const coverage = screen.getByRole("group", { name: "Insight coverage summary" });
  expect(within(coverage).getByText("98.33%")).toBeTruthy();
  expect(within(coverage).getByText("1 of 4")).toBeTruthy();
  expect(within(table).getByText("0–500 m")).toBeTruthy();
  expect(within(table).getByText("S$500,000")).toBeTruthy();
  expect(within(table).getByText("No, more data needed")).toBeTruthy();
  expect(screen.getByRole("heading", { name: /8.0% higher than/ })).toBeTruthy();
  expect(screen.getByText("Technical details")).toBeTruthy();
  expect(fetcher.mock.calls.some(([url]) =>
    url === "/api/insights?place=YISHUN+MRT+STATION&kind=MRT+station")).toBe(true);
});

test("transaction filters remain shareable with the selected place", async () => {
  const fetcher = mockApi();
  window.history.replaceState({}, "", "/insights?place=Yishun+MRT&town=YISHUN");
  render(<BrowserRouter><App /></BrowserRouter>);

  expect(await screen.findByRole("table", {}, { timeout: 10000 })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /^Edit filters/ }));
  fireEvent.change(screen.getByLabelText("Flat type"), { target: { value: "4 ROOM" } });
  expect(screen.queryByLabelText("Minimum price (S$)")).toBeNull();
  expect(screen.queryByLabelText("Street")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Update analysis" }));

  await waitFor(() => expect(window.location.search).toContain("flat_type=4+ROOM"));
  expect(window.location.search).toContain("place=Yishun+MRT");
  expect(window.location.search).toContain("town=YISHUN");
  expect(fetcher.mock.calls.some(([url]) => url.includes("flat_type=4+ROOM"))).toBe(true);
});

test("separates missing places from empty analyses", async () => {
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url === "/api/filter-options") {
      return Promise.resolve(json({ town: [], flat_type: [], street_name: [], flat_model: [] }));
    }
    if (url === "/api/insights/places") {
      return Promise.resolve(json({ items: places, available: {} }));
    }
    return Promise.resolve(json({ error: { message: "No school, MRT station or hawker centre matches that name." } }, 404));
  }));
  window.history.replaceState({}, "", "/insights?place=Unknown");
  render(<BrowserRouter><App /></BrowserRouter>);

  expect(await screen.findByText("Place not found")).toBeTruthy();
  cleanup();

  mockApi({ ...insight, items: items.map((item) => ({ ...item, transactions: 0, blocks: 0 })),
    coverage: { total: 5, mapped: 5, within_radius: 0, unmapped: 0 } });
  window.history.replaceState({}, "", "/insights?place=Yishun+MRT");
  render(<BrowserRouter><App /></BrowserRouter>);

  expect(await screen.findByText("No sales match these filters")).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});
