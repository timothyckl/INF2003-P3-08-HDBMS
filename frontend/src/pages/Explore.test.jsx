import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";

const options = {
  town: ["ANG MO KIO", "BEDOK"],
  flat_type: ["2 ROOM", "4 ROOM"],
  flat_model: ["Improved"],
  street_name: ["ANG MO KIO AVE 10", "BEDOK NORTH RD"],
  streets_by_town: { "ANG MO KIO": ["ANG MO KIO AVE 10"], BEDOK: ["BEDOK NORTH RD"] },
};

const sale = {
  resale_id: 7, block_id: 3, registration_month: "2025-01",
  town: "ANG MO KIO", blk_no: "406", street_name: "ANG MO KIO AVE 10",
  flat_type: "4 ROOM", floor_area_sqm: 95, resale_price: 500000,
  price_per_sqm: 5263.16, property_information_available: true,
};
const originalScrollIntoView = Element.prototype.scrollIntoView;

function json(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

function mockApi(search = { items: [sale], total: 101, page: 1, page_size: 50 }) {
  const fetcher = vi.fn((url) => Promise.resolve(url === "/api/filter-options"
    ? json(options)
    : url === "/api/insights/places" ? json({ items: [] }) : json(search)));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

test("suggests known places and submits a selected search", async () => {
  const fetcher = vi.fn((url) => Promise.resolve(url === "/api/filter-options"
    ? json(options)
    : url === "/api/insights/places"
      ? json({ items: [{ name: "YISHUN MRT STATION", kind: "MRT station" }] })
      : json({ items: [sale], total: 1, page: 1, page_size: 20 })));
  vi.stubGlobal("fetch", fetcher);
  openApp();

  const search = await screen.findByRole("combobox", { name: "Search recorded sales" });
  const examples = await screen.findByLabelText("Example searches");
  const form = screen.getByRole("search", { name: "Search recorded sales" });
  expect(within(form).getByRole("button", { name: "Search" }).type).toBe("submit");
  const firstExample = within(examples).getByRole("button", { name: "Ang Mo Kio" });
  expect(firstExample.type).toBe("button");
  expect(within(examples).getByRole("button", { name: "4 Room" })).toBeTruthy();
  expect(within(examples).getByRole("button", { name: "Yishun MRT Station" })).toBeTruthy();
  fireEvent.change(search, { target: { value: "yish" } });
  const choices = await screen.findByRole("listbox");
  fireEvent.mouseDown(within(choices).getByRole("option", { name: /YISHUN MRT STATION/ }));

  await waitFor(() => expect(fetcher.mock.calls.some(([url]) =>
    url === "/api/transactions?q=YISHUN+MRT+STATION&page_size=20")).toBe(true));
});

function openApp(url = "/") {
  window.history.replaceState({}, "", url);
  return render(<BrowserRouter><App /></BrowserRouter>);
}

beforeEach(() => window.history.replaceState({}, "", "/"));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Element.prototype.scrollIntoView = originalScrollIntoView;
});

test("shows historical sales and labels every available filter", async () => {
  const fetcher = mockApi();
  openApp();

  expect(await screen.findByText("406 ANG MO KIO AVE 10")).toBeTruthy();
  expect(screen.getByText("S$500,000")).toBeTruthy();
  expect(screen.getByText("S$5,263.16")).toBeTruthy();
  expect(screen.getByText("Jan 2025")).toBeTruthy();
  expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeTruthy();
  expect(fetcher.mock.calls.some(([url]) => url === "/api/transactions?page_size=20")).toBe(true);
  expect(screen.getByRole("link", { name: "Compare" })).toBeTruthy();
  for (const label of [
    "Town", "Flat type", "From month", "To month", "Minimum price (S$)",
    "Maximum price (S$)", "Street", "Flat model", "Minimum floor area (m²)",
    "Maximum floor area (m²)", "Minimum storey", "Maximum storey",
    "Minimum remaining lease (months)", "Completed from year", "Residential property",
  ]) {
    expect(screen.getByLabelText(label)).toBeTruthy();
  }
});

test("Apply hides again once every filter is back to what is applied", async () => {
  mockApi();
  openApp("/?town=BEDOK");
  const town = await screen.findByLabelText("Town");
  expect(screen.queryByRole("button", { name: "Apply filters" })).toBeNull();
  fireEvent.change(town, { target: { value: "ANG MO KIO" } });
  expect(screen.getByRole("button", { name: "Apply filters" })).toBeTruthy();
  fireEvent.change(town, { target: { value: "BEDOK" } });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Apply filters" })).toBeNull());
  fireEvent.change(screen.getByLabelText("Flat type"), { target: { value: "4 ROOM" } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.getByRole("button", { name: "Apply filters" })).toBeTruthy();
});

test("Street lists only the chosen town's streets and follows Town before Apply", async () => {
  mockApi();
  openApp("/?town=ANG+MO+KIO&street_name=ANG+MO+KIO+AVE+10");

  const street = await screen.findByLabelText("Street");
  const streets = () => [...street.options].map((option) => option.value);
  expect(streets()).toEqual(["", "ANG MO KIO AVE 10"]);
  expect(street.value).toBe("ANG MO KIO AVE 10");

  fireEvent.change(screen.getByLabelText("Town"), { target: { value: "BEDOK" } });
  expect(streets()).toEqual(["", "BEDOK NORTH RD"]);
  expect(street.value).toBe("");

  fireEvent.change(screen.getByLabelText("Town"), { target: { value: "" } });
  expect(streets()).toEqual(["", "ANG MO KIO AVE 10", "BEDOK NORTH RD"]);
});

test("greys out Best match until the filters leave few enough blocks", async () => {
  mockApi({ items: [sale], total: 101, page: 1, page_size: 20, best_match_available: false });
  openApp("/");

  const option = await screen.findByRole("option", { name: "Sort: Best match – narrow your filters" });
  expect(option.disabled).toBe(true);
  expect(screen.queryByRole("combobox", { name: "Priorities" })).toBeNull();
});

test("Best match orders by priority and shows each block's relative match", async () => {
  const fetcher = mockApi({
    items: [
      { ...sale, match_score: 82.4, match_components: { price: 90, lease: 40, mrt: 100, school: 70, hawker: 60 } },
      { ...sale, resale_id: 8, match_score: null, match_components: null },
    ],
    total: 2, page: 1, page_size: 20, best_match_available: true,
    top_blocks: [{
      block_id: 3, blk_no: "406", street_name: "ANG MO KIO AVE 10", town: "ANG MO KIO", transactions: 12,
      score: 82.4, components: { price: 90, lease: 40, mrt: 100, school: 70, hawker: 60 },
      median_price_per_sqm: 5000, median_remaining_lease_months: 700,
      distance_mrt_metres: 1240, distance_school_metres: 310, distance_hawker_metres: null,
    }],
  });
  openApp("/?town=BEDOK&sort=best_match&priority=mrt");

  // The top block and its sale card share the block's score.
  const [score] = await screen.findAllByText("82.4");
  expect(score.parentElement.textContent).toBe("82.4 · relative match");
  expect(score.parentElement.getAttribute("title")).toBe("Price 90 · Lease 40 · MRT 100 · School 70 · Hawker 60");
  expect(screen.getByText("No score")).toBeTruthy();
  expect(screen.getByText("Not a price prediction.")).toBeTruthy();
  expect(fetcher.mock.calls.some(([url]) =>
    url === "/api/transactions?town=BEDOK&sort=best_match&priority=mrt&page_size=20")).toBe(true);
  const priorities = screen.getByRole("combobox", { name: "Priorities" });
  expect(priorities.value).toBe("mrt");
  expect(priorities.disabled).toBe(false);

  const top = screen.getByRole("region", { name: "Top matching blocks" });
  const block = within(top).getByRole("article", { name: "Top block 1: 406 ANG MO KIO AVE 10" });
  expect(within(block).getByText("12 matching sales")).toBeTruthy();
  expect(within(block).getByText("1.2 km")).toBeTruthy();
  expect(within(block).getByText("310 m")).toBeTruthy();
  expect(within(block).getByText("Not available")).toBeTruthy();
  expect(within(block).getByRole("link", { name: "View this block’s sales" }).getAttribute("href"))
    .toBe("/?town=BEDOK&sort=price_low&q=406+ANG+MO+KIO+AVE+10");

  // Another sort drops the priority, which only weights Best match.
  fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "price_low" } });
  await waitFor(() => expect(window.location.search).toBe("?town=BEDOK&sort=price_low"));
});

test("Best match falls back to newest first when the filters are too broad", async () => {
  mockApi({ items: [sale], total: 101, page: 1, page_size: 20, best_match_available: false });
  openApp("/?sort=best_match");

  expect(await screen.findByText(/Best match needs narrower filters/)).toBeTruthy();
  expect(screen.getByRole("combobox", { name: "Priorities" }).disabled).toBe(true);
  expect(screen.queryByText("82.4")).toBeNull();
  expect(screen.queryByRole("region", { name: "Top matching blocks" })).toBeNull();
});

test("applies all search filters using API names and resets the page", async () => {
  const fetcher = mockApi();
  openApp("/?page=2");
  await screen.findByRole("option", { name: "ANG MO KIO" });
  fireEvent.change(screen.getByLabelText("Town"), { target: { value: "ANG MO KIO" } });
  fireEvent.change(screen.getByLabelText("Flat type"), { target: { value: "4 ROOM" } });
  fireEvent.change(screen.getByLabelText("From month"), { target: { value: "2024-01" } });
  fireEvent.change(screen.getByLabelText("To month"), { target: { value: "2025-12" } });
  fireEvent.change(screen.getByLabelText("Minimum price (S$)"), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText("Maximum price (S$)"), { target: { value: "600000" } });
  fireEvent.change(screen.getByLabelText("Street"), { target: { value: "ANG MO KIO AVE 10" } });
  fireEvent.change(screen.getByLabelText("Flat model"), { target: { value: "Improved" } });
  fireEvent.change(screen.getByLabelText("Minimum floor area (m²)"), { target: { value: "50.5" } });
  fireEvent.change(screen.getByLabelText("Maximum floor area (m²)"), { target: { value: "120" } });
  fireEvent.change(screen.getByLabelText("Minimum storey"), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText("Maximum storey"), { target: { value: "20" } });
  fireEvent.change(screen.getByLabelText("Minimum remaining lease (months)"), { target: { value: "600" } });
  fireEvent.change(screen.getByLabelText("Completed from year"), { target: { value: "1990" } });
  fireEvent.change(screen.getByLabelText("Residential property"), { target: { value: "false" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));

  await waitFor(() => expect(window.location.search).toContain("residential=false"));
  const params = new URLSearchParams(window.location.search);
  expect(Object.fromEntries(params)).toEqual({
    town: "ANG MO KIO", flat_type: "4 ROOM", month_from: "2024-01",
    month_to: "2025-12", price_min: "0", price_max: "600000",
    street_name: "ANG MO KIO AVE 10", flat_model: "Improved",
    area_min: "50.5", area_max: "120", storey_min: "0", storey_max: "20",
    lease_min_months: "600", completed_from: "1990", residential: "false",
  });
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) =>
    url.startsWith("/api/transactions?") && url.includes("lease_min_months=600") &&
    url.includes("residential=false") && !url.includes("page=2"),
  )).toBe(true));
  expect(document.getElementById("explore-filters").classList.contains("mobile-filters-collapsed")).toBe(true);
  await waitFor(() => expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Search results" }),
  ));
});

test("Explore search keeps filters and survives applying more filters", async () => {
  const fetcher = mockApi();
  openApp("/?town=BEDOK&page=3");
  await screen.findByText("406 ANG MO KIO AVE 10");

  // Explore has its own search box, so the sidebar layout shows no header search here.
  expect(screen.queryByRole("search", { name: "Search past sales" })).toBeNull();
  const search = screen.getByRole("combobox", { name: "Search recorded sales" });
  fireEvent.change(search, { target: { value: "  bedok 4 room 90  " } });
  fireEvent.submit(screen.getByRole("search", { name: "Search recorded sales" }));

  await waitFor(() => expect(window.location.search).toBe("?town=BEDOK&q=bedok+4+room+90"));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) =>
    url === "/api/transactions?town=BEDOK&q=bedok+4+room+90&page_size=20",
  )).toBe(true));

  fireEvent.change(screen.getByLabelText("Flat type"), { target: { value: "4 ROOM" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() => expect(window.location.search).toContain("flat_type=4+ROOM"));
  expect(new URLSearchParams(window.location.search).get("q")).toBe("bedok 4 room 90");

  expect(screen.getByRole("combobox", { name: "Search recorded sales" }).value).toBe("bedok 4 room 90");
  fireEvent.change(search, { target: { value: " " } });
  fireEvent.submit(screen.getByRole("search", { name: "Search recorded sales" }));
  await waitFor(() => expect(window.location.search).not.toContain("q="));
});

test("a place-name search says which place the sales are near", async () => {
  mockApi({
    items: [sale], total: 1, page: 1, page_size: 20,
    place: { name: "YISHUN MRT STATION", kind: "MRT station", radius_metres: 1000 },
  });
  openApp("/?q=yishun+mrt");

  expect(await screen.findByText((_, element) => element?.classList?.contains("results-place")
    && element.textContent === "Sales within 1 km of Yishun MRT Station (MRT station), measured to "
      + "its nearest exit, nearest first. Distances are geographical, not walking distances.")).toBeTruthy();
});

test("an address search does not name a place", async () => {
  mockApi({ items: [sale], total: 1, page: 1, page_size: 20, place: null });
  openApp("/?q=ang+mo+kio");

  await screen.findByRole("article", { name: "Past sale 7" });
  expect(document.querySelector(".results-place")).toBeNull();
});

test("header search starts a new Explore search from other pages", async () => {
  mockApi();
  openApp("/compare");

  fireEvent.change(screen.getByRole("combobox", { name: "Search past sales" }),
    { target: { value: "yishun" } });
  fireEvent.submit(screen.getByRole("search"));

  await waitFor(() => expect(window.location.pathname + window.location.search).toBe("/?q=yishun"));
});

test("numbered page buttons jump to either end", async () => {
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url === "/api/filter-options") return Promise.resolve(json(options));
    const page = Number(new URL(url, "http://localhost").searchParams.get("page") || 1);
    return Promise.resolve(json({ items: [sale], total: 101, page, page_size: 20 }));
  }));
  openApp("/");
  await screen.findByText("406 ANG MO KIO AVE 10");
  expect(screen.getByRole("button", { name: "Page 1" }).getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("button", { name: "Previous page" }).disabled).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Page 6" }));
  await waitFor(() => expect(window.location.search).toContain("page=6"));
  await waitFor(() => expect(screen.getByRole("button", { name: "Page 6" }).getAttribute("aria-current")).toBe("page"));
  expect(screen.getByRole("button", { name: "Next page" }).disabled).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Page 1" }));
  await waitFor(() => expect(window.location.search).not.toContain("page=6"));
  await waitFor(() => expect(screen.getByRole("button", { name: "Page 1" }).getAttribute("aria-current")).toBe("page"));
});

test("pagination, reload, back and forward follow the URL", async () => {
  const fetcher = vi.fn((url) => {
    if (url === "/api/filter-options") return Promise.resolve(json(options));
    const page = Number(new URL(url, "http://localhost").searchParams.get("page") || 1);
    return Promise.resolve(json({
      items: page === 1 ? [sale] : [{ ...sale, resale_id: 8, blk_no: "408" }],
      total: 101, page, page_size: 20,
    }));
  });
  vi.stubGlobal("fetch", fetcher);
  const view = openApp("/?town=ANG%20MO%20KIO");
  await screen.findByText("406 ANG MO KIO AVE 10");
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  await waitFor(() => expect(window.location.search).toContain("page=2"));
  expect(await screen.findByText("408 ANG MO KIO AVE 10")).toBeTruthy();
  expect(screen.getByLabelText("Town").value).toBe("ANG MO KIO");

  view.unmount();
  openApp(window.location.pathname + window.location.search);
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes("page=2"))).toBe(true));
  expect(await screen.findByText("408 ANG MO KIO AVE 10")).toBeTruthy();
  expect(screen.getByLabelText("Town").value).toBe("ANG MO KIO");

  window.history.back();
  await waitFor(() => expect(window.location.search).not.toContain("page=2"));
  expect(await screen.findByText("406 ANG MO KIO AVE 10")).toBeTruthy();
  window.history.forward();
  await waitFor(() => expect(window.location.search).toContain("page=2"));
  expect(await screen.findByText("408 ANG MO KIO AVE 10")).toBeTruthy();
});

test("explore requests the chosen page size and falls back to 20", async () => {
  const pageSizeOf = (fetcher, path) => new URL(
    fetcher.mock.calls.filter(([url]) => url.startsWith(path)).at(-1)[0], "http://localhost",
  ).searchParams.get("page_size");

  let fetcher = mockApi();
  openApp("/?page_size=999");
  await screen.findByRole("article", { name: "Past sale 7" });
  expect(pageSizeOf(fetcher, "/api/transactions?")).toBe("20");
  cleanup();

  fetcher = mockApi();
  openApp("/?page_size=80");
  await screen.findByRole("article", { name: "Past sale 7" });
  expect(pageSizeOf(fetcher, "/api/transactions?")).toBe("80");
  expect(pageSizeOf(fetcher, "/api/price-distribution?")).toBeNull();
  expect(screen.getByRole("combobox", { name: "Sales per page" }).value).toBe("80");
});

test("readable sale cards keep price prominent and pagination returns to results", async () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  mockApi({ items: [sale], total: 41, page: 1, page_size: 20 });
  openApp();

  const card = await screen.findByRole("article", { name: "Past sale 7" });
  expect(card.closest(".sale-card")).toBeTruthy();
  expect(within(card).getByText("Jan 2025")).toBeTruthy();
  expect(within(card).getByText("4 ROOM")).toBeTruthy();
  expect(within(card).getByText("95 m²")).toBeTruthy();
  expect(within(card).getByText("S$500,000").tagName).toBe("STRONG");
  expect(within(card).getByText("S$5,263.16")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));

  const heading = screen.getByRole("heading", { name: "Search results" });
  expect(document.activeElement).toBe(heading);
  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
  await waitFor(() => expect(window.location.search).toBe("?page=2"));
});

test("applied filters can be reopened from the compact mobile control", async () => {
  mockApi();
  openApp("/?town=ANG+MO+KIO");
  await screen.findByRole("article", { name: "Past sale 7" });

  const edit = screen.getByRole("button", { name: "Edit filters 1 applied" });
  expect(edit.getAttribute("aria-controls")).toBe("explore-filters");
  expect(edit.getAttribute("aria-expanded")).toBe("false");
  const panel = document.getElementById("explore-filters");
  expect(panel.classList.contains("mobile-filters-collapsed")).toBe(true);
  fireEvent.click(edit);
  expect(edit.getAttribute("aria-expanded")).toBe("true");
  expect(panel.classList.contains("mobile-filters-collapsed")).toBe(false);
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Town")));
  expect(screen.getByLabelText("Town").value).toBe("ANG MO KIO");
  fireEvent.click(edit);
  expect(edit.getAttribute("aria-expanded")).toBe("false");
  expect(panel.classList.contains("mobile-filters-collapsed")).toBe(true);
});

test("on phones the menu button opens and closes the main navigation", async () => {
  const width = window.innerWidth;
  window.innerWidth = 500;
  try {
    mockApi();
    openApp();
    await screen.findByRole("article", { name: "Past sale 7" });

    const menu = await screen.findByRole("button", { name: "Open menu" });
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).toBeNull();
    expect(menu.getAttribute("aria-controls")).toBe("main-navigation");
    expect(menu.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(menu);
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    expect(await screen.findByRole("navigation", { name: "Main navigation" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close menu" }));
    await waitFor(() => expect(menu.getAttribute("aria-expanded")).toBe("false"));

    fireEvent.click(menu);
    const nav = await screen.findByRole("navigation", { name: "Main navigation" });
    fireEvent.click(within(nav).getByRole("link", { name: "Trends" }));
    await waitFor(() => expect(window.location.pathname).toBe("/trends"));
    await waitFor(() => expect(menu.getAttribute("aria-expanded")).toBe("false"));
  } finally {
    window.innerWidth = width;
  }
});

test("clear filters removes the page and all active criteria", async () => {
  mockApi();
  openApp("/?town=BEDOK&page=3");
  await screen.findByRole("option", { name: "BEDOK" });
  fireEvent.click(within(screen.getByRole("region", { name: "Search filters" }))
    .getByRole("button", { name: "Clear all" }));
  await waitFor(() => expect(window.location.search).toBe(""));
  expect(screen.getByLabelText("Town").value).toBe("");
});

test("shows recorded zero values and missing values separately", async () => {
  mockApi({
    items: [
      { ...sale, resale_id: 7, resale_price: 0, floor_area_sqm: 0, price_per_sqm: 0,
        property_information_available: false },
      { ...sale, resale_id: 8, resale_price: null, floor_area_sqm: null,
        price_per_sqm: null, town: null, property_information_available: true },
    ], total: 2, page: 1, page_size: 50,
  });
  openApp();
  const zero = await screen.findByRole("article", { name: "Past sale 7" });
  const missing = screen.getByRole("article", { name: "Past sale 8" });
  expect(within(zero).getAllByText("S$0").length).toBe(2);
  expect(within(zero).getByText("0 m²")).toBeTruthy();
  expect(within(zero).getByText("Block property details are not recorded.")).toBeTruthy();
  expect(within(missing).getAllByText("Not recorded").length).toBeGreaterThan(0);
  expect(within(missing).getByText("Town not recorded")).toBeTruthy();
});

test("shows loading, empty, validation and database errors", async () => {
  let resolveSearch;
  vi.stubGlobal("fetch", vi.fn((url) => url === "/api/filter-options"
    ? Promise.resolve(json(options))
    : new Promise((resolve) => { resolveSearch = resolve; })));
  const view = openApp();
  expect(screen.getByText("Loading past sales…")).toBeTruthy();
  resolveSearch(json({ items: [], total: 0, page: 1, page_size: 50 }));
  expect(await screen.findByText("No past sales found")).toBeTruthy();
  view.unmount();

  vi.stubGlobal("fetch", vi.fn((url) => Promise.resolve(url === "/api/filter-options"
    ? json(options)
    : json({ error: { code: "invalid_filter", message: "Minimum values must not exceed maximum values." } }, 422))));
  const invalid = openApp("/?price_min=600000&price_max=100000");
  expect(await screen.findByText("Check your filters")).toBeTruthy();
  expect(screen.getByText("Minimum values must not exceed maximum values.")).toBeTruthy();
  invalid.unmount();

  vi.stubGlobal("fetch", vi.fn((url) => Promise.resolve(url === "/api/filter-options"
    ? json(options)
    : json({ error: { code: "database_unavailable", message: "The transaction database is unavailable." } }, 503))));
  openApp();
  expect(await screen.findByText("Search is unavailable")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Retry search" })).toBeTruthy();
});

test("distinguishes an out-of-range page from zero matching sales", async () => {
  mockApi({ items: [], total: 3, page: 99, page_size: 20 });
  openApp("/?town=BEDOK&page=99");

  expect(await screen.findByText("No sales on this page")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Go to page 1" }));
  await waitFor(() => expect(window.location.search).toBe("?town=BEDOK"));
});

test("filter-choice failure leaves the result visible and offers retry", async () => {
  vi.stubGlobal("fetch", vi.fn((url) => Promise.resolve(url === "/api/filter-options"
    ? json({ error: { code: "database_unavailable", message: "Unavailable." } }, 503)
    : json({ items: [sale], total: 1, page: 1, page_size: 20 }))));
  openApp();

  expect(await screen.findByText("Filter choices are unavailable.")).toBeTruthy();
  expect(await screen.findByText("406 ANG MO KIO AVE 10")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
});

test("a late response cannot replace newer results", async () => {
  const pending = [];
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url === "/api/filter-options") return Promise.resolve(json(options));
    if (url === "/api/insights/places") return Promise.resolve(json({ items: [] }));
    if (url.startsWith("/api/price-distribution?")) return Promise.resolve(json({ total: 0, bands: [] }));
    return new Promise((resolve) => pending.push(resolve));
  }));
  openApp();
  await screen.findByRole("option", { name: "BEDOK" });
  fireEvent.change(screen.getByLabelText("Town"), { target: { value: "BEDOK" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() => expect(pending.length).toBe(2));
  pending[1](json({ items: [{ ...sale, resale_id: 9, blk_no: "9" }], total: 1, page: 1, page_size: 50 }));
  expect(await screen.findByText("9 ANG MO KIO AVE 10")).toBeTruthy();
  pending[0](json({ items: [sale], total: 1, page: 1, page_size: 50 }));
  await waitFor(() => expect(screen.queryByText("406 ANG MO KIO AVE 10")).toBeNull());
});

test("the price slider and price boxes stay in step", async () => {
  const bands = { total: 3, bands: [
    { min: 300000, max: 350000, count: 1 }, { min: 350000, max: 400000, count: 2 },
  ] };
  vi.stubGlobal("fetch", vi.fn((url) => Promise.resolve(url === "/api/filter-options" ? json(options)
    : url.startsWith("/api/price-distribution?") ? json(bands)
      : json({ items: [sale], total: 1, page: 1, page_size: 20 }))));
  openApp("/?price_max=350000");
  const low = await screen.findByLabelText("Minimum price");
  const high = screen.getByLabelText("Maximum price");
  const lowBox = screen.getByLabelText("Minimum price (S$)");
  const highBox = screen.getByLabelText("Maximum price (S$)");
  expect([low.value, high.value]).toEqual(["300000", "350000"]);
  expect([lowBox.value, highBox.value]).toEqual(["", "350000"]);

  fireEvent.change(low, { target: { value: "320000" } });
  expect(lowBox.value).toBe("320000");
  fireEvent.change(low, { target: { value: "390000" } });
  expect(low.value).toBe("350000");
  fireEvent.change(high, { target: { value: "400000" } });
  expect(highBox.value).toBe("");
  fireEvent.change(highBox, { target: { value: "370000" } });
  expect(high.value).toBe("370000");

  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() => expect(window.location.search).toBe("?price_min=350000&price_max=370000"));
});

test("a linked price outside the chart's range is kept", async () => {
  const bands = { total: 3, bands: [
    { min: 300000, max: 350000, count: 1 }, { min: 350000, max: 400000, count: 2 },
  ] };
  vi.stubGlobal("fetch", vi.fn((url) => Promise.resolve(url === "/api/filter-options" ? json(options)
    : url.startsWith("/api/price-distribution?") ? json(bands)
      : json({ items: [], total: 0, page: 1, page_size: 20 }))));
  openApp("/?price_max=200000");
  const high = await screen.findByLabelText("Maximum price");
  expect(high.value).toBe("300000");
  expect(screen.getByLabelText("Maximum price (S$)").value).toBe("200000");
  fireEvent.change(screen.getByLabelText("Town"), { target: { value: "BEDOK" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() => expect(window.location.search).toBe("?town=BEDOK&price_max=200000"));
});

test("sort, table layout and the price chart follow the search", async () => {
  const bands = { total: 3, bands: [
    { min: 300000, max: 350000, count: 1 }, { min: 350000, max: 400000, count: 2 },
  ] };
  const fetcher = vi.fn((url) => Promise.resolve(url === "/api/filter-options" ? json(options)
    : url === "/api/insights/places" ? json({ items: [] })
      : url.startsWith("/api/price-distribution?") ? json(bands)
        : json({ items: [sale], total: 1, page: 1, page_size: 20 })));
  vi.stubGlobal("fetch", fetcher);
  openApp("/?town=BEDOK&price_max=350000");
  fireEvent.click(await screen.findByRole("button", { name: "Max price: S$350,000" }));
  expect(await screen.findByRole("img", { name: /Recorded sale prices range from S\$300K to S\$400K/ })).toBeTruthy();
  expect(fetcher.mock.calls.some(([url]) => url === "/api/price-distribution?town=BEDOK")).toBe(true);
  fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "price_low" } });
  await waitFor(() => expect(window.location.search).toBe("?town=BEDOK&price_max=350000&sort=price_low"));
  expect(fetcher.mock.calls.some(([url]) => url.startsWith("/api/transactions?") && url.includes("sort=price_low"))).toBe(true);
  fireEvent.click(within(screen.getByRole("group", { name: "Result layout" })).getByRole("button", { name: "Table" }));
  const table = await screen.findByRole("table");
  expect(within(table).getByRole("link", { name: "406 ANG MO KIO AVE 10" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Town"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() => expect(window.location.search).toBe("?price_max=350000&sort=price_low&layout=table"));
});
