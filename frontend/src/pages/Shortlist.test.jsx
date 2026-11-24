import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";

const result = {
  profile: "balanced",
  candidate_count: 8,
  minimum_sales: 3,
  weights: { price: 30, lease: 20, mrt: 20, school: 15, hawker: 15 },
  available: { mrt: true, school: true, hawker: true },
  items: [{
    block_id: 4, blk_no: "1", street_name: "TEST ROAD", town: "BEDOK",
    transactions: 12, median_price: 480000, median_price_per_sqm: 5000,
    median_remaining_lease_months: 720, distance_mrt_metres: 250,
    distance_school_metres: 400, distance_hawker_metres: 600, score: 82.5,
    components: { price: 70, lease: 80, mrt: 90, school: 75, hawker: 65 },
    missing: [],
  }],
};

function json(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

function openApp(url) {
  window.history.replaceState({}, "", url);
  return render(<BrowserRouter><App /></BrowserRouter>);
}

beforeEach(() => window.history.replaceState({}, "", "/"));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("shows five-part ranking details without adding a navigation item", async () => {
  const fetcher = vi.fn(() => Promise.resolve(json(result)));
  vi.stubGlobal("fetch", fetcher);
  openApp("/shortlist?town=BEDOK&flat_type=4+ROOM");

  const card = await screen.findByRole("article", { name: "Rank 1: 1 TEST ROAD" });
  expect(within(card).getByText("82.5")).toBeTruthy();
  expect(within(card).getByText("S$5,000/m²")).toBeTruthy();
  expect(within(card).getByText("Nearest MRT exit")).toBeTruthy();
  expect(within(card).getByText("Score breakdown")).toBeTruthy();
  expect(screen.getByText("8 eligible blocks")).toBeTruthy();
  expect(screen.queryByRole("navigation", { name: "Main navigation" })
    .querySelector('a[href="/shortlist"]')).toBeNull();
  const request = fetcher.mock.calls.find(([url]) => url.startsWith("/api/shortlist?"))[0];
  const parameters = new URL(request, "http://localhost").searchParams;
  expect(parameters.get("town")).toBe("BEDOK");
  expect(parameters.get("flat_type")).toBe("4 ROOM");
  expect(parameters.get("profile")).toBe("balanced");
});

test("applies a preset while keeping the Explore filters", async () => {
  const fetcher = vi.fn(() => Promise.resolve(json(result)));
  vi.stubGlobal("fetch", fetcher);
  openApp("/shortlist?town=BEDOK");
  await screen.findByText("1 TEST ROAD");

  fireEvent.click(screen.getByRole("radio", { name: /MRT access/ }));
  fireEvent.click(screen.getByText("Customize priorities"));
  expect(screen.getByRole("slider", { name: /Nearer MRT exit/ }).value).toBe("50");
  fireEvent.click(screen.getByRole("button", { name: "Update ranking" }));

  await waitFor(() => expect(new URLSearchParams(window.location.search).get("profile")).toBe("mrt"));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => {
    const parameters = new URL(url, "http://localhost").searchParams;
    return parameters.get("profile") === "mrt" && parameters.get("town") === "BEDOK";
  })).toBe(true));
});

test("changing a hidden priority creates a complete custom request", async () => {
  const fetcher = vi.fn(() => Promise.resolve(json(result)));
  vi.stubGlobal("fetch", fetcher);
  openApp("/shortlist?town=BEDOK");
  await screen.findByText("1 TEST ROAD");

  fireEvent.click(screen.getByText("Customize priorities"));
  fireEvent.change(screen.getByRole("slider", { name: /Lower historical price/ }),
    { target: { value: "50" } });
  fireEvent.click(screen.getByRole("button", { name: "Update ranking" }));

  await waitFor(() => expect(new URLSearchParams(window.location.search).get("profile"))
    .toBe("custom"));
  const parameters = new URLSearchParams(window.location.search);
  expect(parameters.get("price_weight")).toBe("50");
  for (const name of ["lease", "mrt", "school", "hawker"]) {
    expect(parameters.has(`${name}_weight`)).toBe(true);
  }
});

test("explains when the candidate set needs narrower filters", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json({
    error: { code: "invalid_request", message: "Too many blocks match. Add a town filter." },
  }, 400))));
  openApp("/shortlist");

  expect(await screen.findByRole("heading", { name: "Narrow the Explore results" })).toBeTruthy();
  expect(screen.getByText("Too many blocks match. Add a town filter.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Change Explore filters" })).toHaveProperty(
    "pathname", "/",
  );
});

test("explains an empty candidate set without describing a top zero", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(json({
    ...result, candidate_count: 0, items: [],
  }))));
  openApp("/shortlist?town=BEDOK&month_from=2099-01");

  expect(await screen.findByRole("heading", { name: "No eligible blocks" })).toBeTruthy();
  expect(screen.getByText("No ranked results.")).toBeTruthy();
  expect(screen.queryByText("Showing the top 0.")).toBeNull();
});
