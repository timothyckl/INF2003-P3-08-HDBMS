import React from "react";
import { afterEach, expect, test, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const maps = [];

vi.mock("maplibre-gl", () => {
  class Map {
    constructor() {
      this.handlers = {};
      maps.push(this);
    }
    on(event, handler) { this.handlers[event] = handler; }
    addControl() {}
    remove() {}
  }
  return { Map, NavigationControl: class {}, LngLatBounds: class {}, setWorkerUrl() {} };
});
vi.mock("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url", () => ({ default: "" }));
vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));

const { default: MapCanvas, MiniMap } = await import("./MapCanvas");

afterEach(() => {
  cleanup();
  maps.length = 0;
});

const empty = { geojson: { type: "FeatureCollection", features: [] } };
const layers = { hdb_blocks: empty, schools: empty, mrt_exits: empty, hawker_centres: empty };

test("the map says the tiles are unavailable when a base-map request fails", () => {
  render(<MapCanvas layers={layers} visible={{}} selected={null} onSelect={() => {}} />);
  expect(screen.queryByRole("status")).toBeNull();
  act(() => maps[0].handlers.error({ error: new Error("Failed to fetch") }));
  expect(screen.getByRole("status").textContent).toMatch(/Map tiles are unavailable offline.*Block search still works/);
});

test("the mini map keeps pointing to the lists when offline", () => {
  render(<MiniMap location={{ latitude: 1.3, longitude: 103.8 }} amenities={[]} radius={1000} label="Nearby map" />);
  act(() => maps[0].handlers.error({ error: new Error("Failed to fetch") }));
  expect(screen.getByRole("status").textContent).toMatch(/unavailable offline.*lists below/);
});
