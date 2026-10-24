import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";

vi.mock("./MapCanvas", () => ({ default: ({ layers, onSelect }) => <div data-testid="map-canvas">
  <button type="button" onClick={() => onSelect({ kind: "hdb_blocks", feature: layers.hdb_blocks.geojson.features[0] })}>
    Select mapped block
  </button>
</div> }));

const block = {
  type: "Feature", geometry: { type: "Point", coordinates: [103.8, 1.3] },
  properties: { block_id: 7, label: "123 YISHUN AVE", town: "YISHUN", transactions_in_scope: 0 },
};

function response(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

function mapData(scope = "matching") {
  const layer = (features, status = "complete") => ({
    status, geojson: { type: "FeatureCollection", features },
  });
  return {
    scope,
    coverage: {
      hdb_blocks: { total: 2, mapped: 1, unmapped: 1 },
      transactions: { total: scope === "matching" ? 3 : 5, mapped: 2, unmapped: scope === "matching" ? 1 : 3 },
      schools: { total: 2, mapped: 1, unmapped: 1 },
    },
    notices: ["1 school lacks mapped coordinates.", "mrt exits data is unavailable."],
    layers: {
      hdb_blocks: layer([block], "partial"),
      schools: layer([{ ...block, properties: { school_id: 2, label: "TEST SCHOOL" } }], "partial"),
      mrt_exits: layer([], "unavailable"),
      hawker_centres: layer([{ ...block, properties: { source_id: "h1", label: "TEST HAWKER" } }]),
    },
  };
}

function mockApi() {
  const fetcher = vi.fn((url) => {
    if (url === "/api/filter-options") return Promise.resolve(response({ town: ["YISHUN"], flat_type: [], flat_model: [], street_name: [] }));
    if (url.startsWith("/api/transactions?")) return Promise.resolve(response({ items: [], total: 3, page: 3, page_size: 20 }));
    if (url.startsWith("/api/map/points?")) return Promise.resolve(response(mapData(new URL(url, "http://localhost").searchParams.get("scope"))));
    if (url.startsWith("/api/blocks/7/sales?")) return Promise.resolve(response({
      block: { block_id: 7 }, items: [], total: 0, page: 1, page_size: 5,
    }));
    if (url.startsWith("/api/blocks/7/nearby?")) return Promise.resolve(response({
      radius_m: 1000, location: { latitude: 1.3, longitude: 103.8 }, notices: [],
      school_coordinate_coverage: { total: 2, mapped: 1, unmapped: 1 },
      summary: Object.fromEntries(["schools", "mrt_exits", "mrt_stations", "hawker_centres"].map((name) =>
        [name, { status: name === "mrt_exits" || name === "mrt_stations" ? "unavailable" : "complete",
          count: name === "mrt_exits" || name === "mrt_stations" ? null : 0, nearest_distance_metres: null }]
      )),
    }));
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

beforeEach(() => { sessionStorage.clear(); window.history.replaceState({}, "", "/"); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("matching map uses all transaction filters without search pagination", async () => {
  const fetcher = mockApi();
  window.history.replaceState({}, "", "/?town=YISHUN&page=3&view=map");
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByText(/1 of 2 HDB blocks mapped/)).toBeTruthy();
  const urls = fetcher.mock.calls.map(([url]) => url);
  expect(urls.some((url) => url.includes("/api/transactions?") && url.includes("page=3") && !url.includes("view="))).toBe(true);
  expect(urls.some((url) => url.includes("/api/map/points?") && url.includes("town=YISHUN") && url.includes("scope=matching") && !url.includes("page="))).toBe(true);
  expect(screen.getByText(/2 of 3 matching past sales mapped/)).toBeTruthy();
  expect(screen.getByText("mrt exits data is unavailable.")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: /MRT exits unavailable/ }).disabled).toBe(true);
  expect(screen.getByRole("checkbox", { name: "Hawker centres" }).disabled).toBe(false);
});

test("all-block scope ignores filters and keeps zero-sale blocks honest", async () => {
  const fetcher = mockApi();
  window.history.replaceState({}, "", "/?town=YISHUN&view=map");
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByText(/1 of 2 HDB blocks mapped/);
  fireEvent.click(screen.getByRole("button", { name: "All HDB blocks" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) =>
    url === "/api/map/points?scope=all")).toBe(true));
  expect(screen.getByText(/Transaction filters do not apply in this view/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Select mapped block" }));
  expect(await screen.findByText("No recorded resale sales at this block.")).toBeTruthy();
  expect(screen.queryByRole("link", { name: /View sale/ })).toBeNull();
  expect(screen.getAllByText("Unavailable").length).toBe(2);
  expect(screen.getAllByText("0 recorded").length).toBeGreaterThan(0);
  expect(window.location.search).toContain("map_block=7");
});

test("map search is keyboard usable and returning from detail preserves the map URL", async () => {
  mockApi();
  window.history.replaceState({}, "", "/?view=map&map_scope=all");
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByText(/1 of 2 HDB blocks mapped/);
  fireEvent.change(screen.getByRole("searchbox", { name: /Find a mapped block/ }), { target: { value: "YISHUN" } });
  fireEvent.click(screen.getByRole("button", { name: /123 YISHUN AVE/ }));
  expect(await screen.findByRole("region", { name: "Selected HDB block" })).toBeTruthy();
  expect(window.location.search).toContain("map_block=7");
});

test("the list remains available when map data fails", async () => {
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url === "/api/filter-options") return Promise.resolve(response({ town: [], flat_type: [], flat_model: [], street_name: [] }));
    if (url.startsWith("/api/transactions?")) return Promise.resolve(response({ items: [], total: 0, page: 1, page_size: 20 }));
    if (url.startsWith("/api/map/points?")) return Promise.resolve(response({ error: { message: "Unavailable" } }, 503));
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  }));
  window.history.replaceState({}, "", "/?view=map");
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByText("Map locations are unavailable")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Results" }));
  expect(await screen.findByText("No past sales found")).toBeTruthy();
});
