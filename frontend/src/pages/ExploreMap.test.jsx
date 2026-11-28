import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";
import { displayName } from "../format";

vi.mock("./MapCanvas", () => ({ default: ({ layers, onSelect }) => <div data-testid="map-canvas">
  <button type="button" onClick={() => onSelect({ kind: "hdb_blocks", feature: layers.hdb_blocks.geojson.features[0] })}>
    Select mapped block
  </button>
  <button type="button" onClick={() => onSelect({ kind: "schools", feature: layers.schools.geojson.features[0] })}>
    Select mapped school
  </button>
  <ul aria-label="Drawn layers">{Object.entries(layers).map(([name, layer]) =>
    <li key={name}>{name}: {layer.geojson.features.length}</li>)}</ul>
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
      hawker_centres: layer([
        {
          type: "Feature", geometry: { type: "Point", coordinates: [103.8, 1.30225] },
          properties: { source_id: "h0", label: "NEAR HAWKER" },
        },
        {
          type: "Feature", geometry: { type: "Point", coordinates: [103.8, 1.48] },
          properties: { source_id: "h1", label: "TEST HAWKER" },
        },
      ]),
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

function findMapLayers() {
  return screen.findByRole("group", { name: "Map layers" });
}

beforeEach(() => { sessionStorage.clear(); window.history.replaceState({}, "", "/"); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("matching map uses all transaction filters without search pagination", async () => {
  const fetcher = mockApi();
  window.history.replaceState({}, "", "/?town=YISHUN&page=3&view=map");
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await findMapLayers()).toBeTruthy();
  const urls = fetcher.mock.calls.map(([url]) => url);
  expect(urls.some((url) => url.includes("/api/transactions?") && url.includes("page=3") && !url.includes("view="))).toBe(true);
  expect(urls.some((url) => url.includes("/api/map/points?") && url.includes("town=YISHUN") && url.includes("scope=matching") && !url.includes("page="))).toBe(true);
  expect(screen.queryByText(/HDB blocks mapped/)).toBeNull();
  expect(screen.getByText("mrt exits data is unavailable.")).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: /MRT exits unavailable/ }).disabled).toBe(true);
  expect(screen.getByRole("checkbox", { name: "Hawker centres" }).disabled).toBe(false);
  for (const name of ["HDB blocks", "Schools", "Hawker centres"]) {
    expect(screen.getByRole("checkbox", { name }).checked).toBe(true);
  }
});

test("amenities are limited to the chosen distance around shown blocks", async () => {
  mockApi();
  window.history.replaceState({}, "", "/?view=map");
  render(<BrowserRouter><App /></BrowserRouter>);

  // Without a search, the distance starts at its maximum.
  const radius = await screen.findByRole("combobox", { name: "Amenities within" });
  expect(radius.options.length).toBe(17);
  expect(radius.selectedOptions[0].textContent).toBe("50 km of shown blocks");
  expect(await screen.findByText("hdb_blocks: 1")).toBeTruthy();
  expect(screen.getByText("hawker_centres: 2")).toBeTruthy();

  fireEvent.change(radius, { target: { value: "8" } });
  expect(radius.selectedOptions[0].textContent).toBe("2 km of shown blocks");
  expect(screen.getByText("schools: 1")).toBeTruthy();
  expect(screen.getByText("hawker_centres: 1")).toBeTruthy();

  fireEvent.change(radius, { target: { value: "0" } });
  expect(radius.selectedOptions[0].textContent).toBe("100 m of shown blocks");
  expect(screen.getByText("schools: 1")).toBeTruthy();
  expect(screen.getByText("hawker_centres: 0")).toBeTruthy();
});

test("a search starts the amenity radius at 2 km", async () => {
  mockApi();
  window.history.replaceState({}, "", "/?town=YISHUN&view=map");
  render(<BrowserRouter><App /></BrowserRouter>);
  const radius = await screen.findByRole("combobox", { name: "Amenities within" });
  expect(radius.value).toBe("8");
  expect(await screen.findByText("hawker_centres: 1")).toBeTruthy();
});

test("amenity details show the nearest amenities", async () => {
  mockApi();
  window.history.replaceState({}, "", "/?view=map");
  render(<BrowserRouter><App /></BrowserRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Select mapped school" }));

  const panel = await screen.findByRole("region", { name: "Selected map location" });
  expect(within(panel).getByRole("heading", { name: "Test School" })).toBeTruthy();
  expect(within(panel).getByRole("link", {
    name: "Analyse resale prices near this place",
  }).getAttribute("href")).toBe("/insights?place=TEST+SCHOOL&kind=school");
  expect(within(panel).queryByText(/source record|Address/)).toBeNull();
  expect(within(panel).getByText("None within 1 km")).toBeTruthy();
  expect(within(panel).getByText("Unavailable")).toBeTruthy();
  expect(within(panel).getByText("250 m away")).toBeTruthy();
  expect(within(panel).queryByText("Test Hawker")).toBeNull();

  fireEvent.click(within(panel).getByRole("button", { name: "Near Hawker" }));
  const hawker = await screen.findByRole("region", { name: "Selected map location" });
  expect(within(hawker).getByRole("heading", { name: "Near Hawker" })).toBeTruthy();
  expect(within(hawker).getByRole("button", { name: "Test School" })).toBeTruthy();
});

test("a place opened from Insights shows its details on the map", async () => {
  mockApi();
  window.history.replaceState({}, "", "/?view=map&map_place=hawker_centres%3ATest+Hawker");
  render(<BrowserRouter><App /></BrowserRouter>);
  const panel = await screen.findByRole("region", { name: "Selected map location" });
  expect(within(panel).getByRole("heading", { name: "Test Hawker" })).toBeTruthy();
  // Choosing something else replaces it.
  fireEvent.click(screen.getByRole("button", { name: "Select mapped school" }));
  expect(within(await screen.findByRole("region", { name: "Selected map location" }))
    .getByRole("heading", { name: "Test School" })).toBeTruthy();
  expect(window.location.search).toContain("map_place=schools%3ATEST+SCHOOL");
});

test("a chosen amenity is still shown after switching to Results and back", async () => {
  mockApi();
  window.history.replaceState({}, "", "/?view=map");
  render(<BrowserRouter><App /></BrowserRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Select mapped school" }));
  expect(await screen.findByRole("region", { name: "Selected map location" })).toBeTruthy();
  const views = within(screen.getByRole("group", { name: "Explore view" }));
  fireEvent.click(views.getByRole("button", { name: "Results" }));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Selected map location" })).toBeNull());
  fireEvent.click(views.getByRole("button", { name: "Map" }));
  const panel = await screen.findByRole("region", { name: "Selected map location" });
  expect(within(panel).getByRole("heading", { name: "Test School" })).toBeTruthy();
});

test("all-caps source names are title-cased without breaking acronyms", () => {
  expect(displayName("CHIJ ST. NICHOLAS GIRLS' SCHOOL")).toBe("CHIJ St. Nicholas Girls' School");
  expect(displayName("SCHOOL OF THE ARTS, SINGAPORE")).toBe("School of the Arts, Singapore");
  expect(displayName("YISHUN MRT STATION")).toBe("Yishun MRT Station");
  expect(displayName("Yishun Park Hawker Centre")).toBe("Yishun Park Hawker Centre");
});

test("all-block scope ignores filters and keeps zero-sale blocks honest", async () => {
  const fetcher = mockApi();
  window.history.replaceState({}, "", "/?town=YISHUN&view=map");
  render(<BrowserRouter><App /></BrowserRouter>);
  await findMapLayers();
  fireEvent.change(screen.getByRole("combobox", { name: "Show blocks" }), { target: { value: "all" } });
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

test("the Explore search narrows the map instead of a separate map search", async () => {
  const fetcher = mockApi();
  window.history.replaceState({}, "", "/?view=map");
  render(<BrowserRouter><App /></BrowserRouter>);
  await findMapLayers();
  expect(screen.queryByRole("combobox", { name: /Find a mapped block/ })).toBeNull();

  fireEvent.change(screen.getByRole("combobox", { name: "Search recorded sales" }), { target: { value: "yishun ave 4" } });
  fireEvent.submit(screen.getByRole("search", { name: "Search recorded sales" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) =>
    url === "/api/map/points?q=yishun+ave+4&scope=matching")).toBe(true));
  expect(new URLSearchParams(window.location.search).get("view")).toBe("map");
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
