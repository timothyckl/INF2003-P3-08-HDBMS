import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";

function response(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

const SALE = {
  month: "2025-01", town: "ANG MO KIO", flat_type: "2 ROOM", block: "406",
  street_name: "ANG MO KIO AVE 10", storey_range: "10 TO 12", floor_area_sqm: "44.00",
  flat_model: "Improved", lease_commence_date: 1979, remaining_lease: "61 years 04 months",
  resale_price: "232000.00",
};

const PROPERTY = { blk_no: "406", street: "ANG MO KIO AVE 10", residential: "Y", commercial: "N" };

function mockAdmin() {
  let authenticated = false;
  let csrf = "initial-token";
  let rows = [{ id: 1, blk_no: "406", street_name: "ANG MO KIO AVE 10",
    registration_month: "2025-01", resale_price: "232000" }];
  const fetcher = vi.fn((url, options = {}) => {
    const method = options.method || "GET";
    if (url === "/api/admin/session") return Promise.resolve(response({ authenticated, csrf_token: csrf }));
    if (url === "/api/admin/login") {
      authenticated = true;
      csrf = "signed-in-token";
      return Promise.resolve(response({ authenticated, csrf_token: csrf }));
    }
    if (url === "/api/admin/logout") {
      authenticated = false;
      return Promise.resolve(response({ authenticated, csrf_token: csrf }));
    }
    if (url === "/api/filter-options") return Promise.resolve(response({
      town: ["ANG MO KIO"], flat_type: ["2 ROOM"], street_name: [], flat_model: [],
    }));
    if (!authenticated) return Promise.resolve(response({ error: { message: "Sign in" } }, 401));
    if (url === "/api/admin/counts") return Promise.resolve(response({ counts: {
      transactions: 240807, properties: 13357, schools: 337, mrt_exits: null, hawker_centres: 129,
    } }));
    if (url.startsWith("/api/admin/records/properties?")) return Promise.resolve(response({
      items: [{ id: 5, blk_no: "406", street_name: "ANG MO KIO AVE 10" }], page: 1, page_size: 20, has_more: false,
    }));
    if (url === "/api/admin/records/properties/5") return Promise.resolve(response({ record: PROPERTY }));
    if (url.startsWith("/api/admin/records/schools?")) return Promise.resolve(response({
      items: [], page: 1, page_size: 20, has_more: false,
    }));
    if (url.includes("month_from=2021-06&month_to=2017-01")) return Promise.resolve(response({
      error: { message: "Minimum values must not exceed maximum values." } }, 422));
    if (url.startsWith("/api/admin/records/transactions?")) return Promise.resolve(response({
      items: rows, page: 1, page_size: 20, has_more: false,
    }));
    if (url === "/api/admin/records/transactions/template") return Promise.resolve(response({ record: SALE }));
    if (url === "/api/admin/records/transactions" && method === "POST") return Promise.resolve(response({ id: 2 }, 201));
    if (url === "/api/admin/records/transactions/2") return Promise.resolve(response({ record: SALE }));
    if (url === "/api/admin/records/transactions/1" && method === "GET") return Promise.resolve(response({ record: SALE }));
    if (url === "/api/admin/records/transactions/1" && method === "PUT") return Promise.resolve(response({ id: 1 }));
    if (url === "/api/admin/records/transactions/1" && method === "DELETE") {
      rows = [];
      return Promise.resolve(response({ id: 1, deleted: true }));
    }
    return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

beforeEach(() => { sessionStorage.clear(); window.history.replaceState({}, "", "/admin"); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("admin records remain hidden before sign-in and credentials are not retained", async () => {
  const fetcher = mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByRole("region", { name: "Administrator sign in" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Source records" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByRole("region", { name: "Source records" })).toBeTruthy();
  expect(fetcher.mock.calls.find(([url]) => url === "/api/admin/login")[1].headers["X-CSRF-Token"]).toBe("initial-token");
  expect(screen.queryByLabelText("Password")).toBeNull();
  const row = (await screen.findByRole("cell", { name: "S$232,000" })).closest("tr");
  expect(within(row).getByRole("cell", { name: "Jan 2025" })).toBeTruthy();
  expect(within(row).getByRole("cell", { name: "406 ANG MO KIO AVE 10" })).toBeTruthy();
});

test("the sidebar shows the admin account while signed in", async () => {
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  const account = await screen.findByRole("link", { name: "admin" });
  expect(account.getAttribute("href")).toBe("/admin");
  expect(screen.queryByRole("link", { name: "Admin log in" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  fireEvent.click(await screen.findByRole("link", { name: "HDBMS home" }));
  expect(await screen.findByRole("link", { name: "Admin log in" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "admin" })).toBeNull();
});

test("admin keeps comparison selections without showing the selection bar", async () => {
  sessionStorage.setItem("hdbms:comparison-ids", "[3,2]");
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByRole("region", { name: "Administrator sign in" })).toBeTruthy();
  // The sign-in page stands alone: only the logo and theme button remain.
  await waitFor(() => expect(screen.queryByRole("navigation", { name: "Main navigation" })).toBeNull());
  expect(screen.getByRole("link", { name: "HDBMS home" })).toBeTruthy();
  expect(screen.queryByLabelText("Selected past sales")).toBeNull();
  expect(sessionStorage.getItem("hdbms:comparison-ids")).toBe("[3,2]");
});

test("browse selection edits without typed ids and requires delete confirmation", async () => {
  const fetcher = mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open record" }));
  const price = await screen.findByLabelText("Resale price (S$)");
  expect(screen.getByRole("button", { name: "Delete record" }).disabled).toBe(true);
  expect(price.value).toBe("232000.00");
  expect(price.min).toBe("0.01");
  expect(screen.getByLabelText("Sale month").pattern).toBe(String.raw`\d{4}-(0[1-9]|1[0-2])`);
  expect(screen.getByLabelText("Lease start year").max).toBe("2200");
  fireEvent.change(price, { target: { value: "250000" } });
  fireEvent.change(screen.getByLabelText("Lease start year"), { target: { value: "1980" } });
  const json = screen.getByLabelText("Source record (JSON)");
  expect(json.value).toContain('"resale_price": "250000"');
  expect(json.value).toContain('"lease_commence_date": 1980');
  fireEvent.change(json, { target: { value: json.value.replace('"406"', '"407"') } });
  expect(screen.getByLabelText("Block").value).toBe("407");
  fireEvent.change(json, { target: { value: "{ not json" } });
  expect(json.validationMessage).toMatch(/not valid/);
  expect(screen.getByLabelText("Block").value).toBe("407");
  fireEvent.change(json, { target: { value: "[]" } });
  expect(json.validationMessage).toBe("The source record must be a JSON object.");
  fireEvent.change(screen.getByLabelText("Block"), { target: { value: "406" } });
  expect(json.validationMessage).toBe("");
  expect(JSON.parse(json.value).block).toBe("406");
  const storeys = screen.getByLabelText("Storey range");
  fireEvent.change(storeys, { target: { value: "12 TO 10" } });
  expect(screen.getByText("The lower storey must not be above the upper storey.")).toBeTruthy();
  expect(storeys.validationMessage).toBe("The lower storey must not be above the upper storey.");
  fireEvent.change(storeys, { target: { value: "10 TO 12" } });
  expect(storeys.validationMessage).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url, options]) =>
    url === "/api/admin/records/transactions/1" && options?.method === "PUT" &&
    options.headers["X-CSRF-Token"] === "signed-in-token" &&
    JSON.parse(options.body).resale_price === "250000")).toBe(true));
  fireEvent.click(screen.getByLabelText(/I confirm deletion/));
  fireEvent.click(screen.getByRole("button", { name: "Delete record" }));
  expect(await screen.findByText("Record deleted.")).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Source record editor" })).toBeNull();
});

test("resale search, filters and sort reach the records request", async () => {
  const fetcher = mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  const recordCalls = () => fetcher.mock.calls.map(([url]) => url)
    .filter((url) => url.startsWith("/api/admin/records/"));
  const search = await screen.findByLabelText("Address, price, month or sale number");
  expect(search.placeholder).toBe("e.g. 406 Ang Mo Kio Ave 10, 300,000, Jan 2017 or #214086");
  fireEvent.change(search, { target: { value: "Jan 2017" } });
  fireEvent.click(within(screen.getByRole("region", { name: "Source records" }))
    .getByRole("button", { name: "Search" }));
  fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "price" } });
  const descending = screen.getByRole("button", { name: "Descending order" });
  expect(descending.getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(descending);
  expect(descending.getAttribute("aria-pressed")).toBe("true");
  fireEvent.change(await screen.findByLabelText("Town"), { target: { value: "ANG MO KIO" } });
  fireEvent.change(screen.getByLabelText("From month"), { target: { value: "jun 2021" } });
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  await waitFor(() => expect(recordCalls().at(-1)).toBe(
    "/api/admin/records/transactions?town=ANG+MO+KIO&month_from=2021-06&q=Jan+2017&sort=price&order=desc&page=1&page_size=20"));
  expect(screen.getByText("2 applied")).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: /^Schools/ }));
  await waitFor(() => expect(recordCalls().at(-1)).toBe("/api/admin/records/schools?page=1&page_size=20"));
  expect(screen.queryByLabelText("Sort by")).toBeNull();
  expect(screen.queryByRole("button", { name: "Descending order" })).toBeNull();
  expect(screen.getByLabelText("Name")).toBeTruthy();
});

test("opening a record shows the editor tab and closing returns to the records", async () => {
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  const tabs = within(await screen.findByRole("group", { name: "Administration view" }));
  const records = tabs.getByRole("button", { name: "Records" });
  const editor = tabs.getByRole("button", { name: "Record editor" });
  expect(records.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(await screen.findByRole("button", { name: "Open record" }));
  expect(editor.getAttribute("aria-pressed")).toBe("true");
  const price = await screen.findByLabelText("Resale price (S$)");
  fireEvent.change(price, { target: { value: "250000" } });
  fireEvent.click(records);
  expect(records.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(editor);
  expect(screen.getByLabelText("Resale price (S$)").value).toBe("250000");
  fireEvent.click(screen.getByRole("button", { name: "Close editor" }));
  expect(records.getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("region", { name: "Source record editor" })).toBeNull();
  fireEvent.click(editor);
  expect(screen.getByText("Select a record to inspect")).toBeTruthy();
});

test("a created record opens with its address, month and price as the title", async () => {
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.click(await screen.findByRole("button", { name: "Create record" }));
  const editor = await screen.findByRole("region", { name: "Source record editor" });
  fireEvent.click(within(editor).getByRole("button", { name: "Create record" }));
  expect(await screen.findByText("Record #2 created.")).toBeTruthy();
  expect(await screen.findByRole("heading", { name: "406 ANG MO KIO AVE 10 · Jan 2025 · S$232,000" })).toBeTruthy();
});

test("required indicators offer a blank choice only while the value is missing", async () => {
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.click(await screen.findByRole("radio", { name: /^HDB properties/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Open record" }));
  const commercial = await screen.findByLabelText("Commercial");
  const choices = () => [...commercial.options].map((option) => option.text);
  expect(commercial.value).toBe("false");
  expect(choices()).toEqual(["Yes", "No"]);
  const json = screen.getByLabelText("Source record (JSON)");
  fireEvent.change(json, { target: { value: json.value.replace('"commercial": "N"', '"commercial": null') } });
  expect(commercial.value).toBe("");
  expect(choices()).toEqual(["Choose…", "Yes", "No"]);
  fireEvent.change(commercial, { target: { value: "true" } });
  expect(choices()).toEqual(["Yes", "No"]);
  expect(JSON.parse(json.value).commercial).toBe(true);
});

test("rejected filters explain the problem and can be cleared", async () => {
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.change(await screen.findByLabelText("From month"), { target: { value: "Jun 2021" } });
  fireEvent.change(screen.getByLabelText("To month"), { target: { value: "Jan 2017" } });
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
  expect(await screen.findByRole("heading", { name: "Check your filters" })).toBeTruthy();
  expect(screen.getByText("Minimum values must not exceed maximum values.")).toBeTruthy();
  expect(screen.queryByText("Records are unavailable. Try again.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(await screen.findByRole("button", { name: "Open record" })).toBeTruthy();
  expect(screen.getByText("0 applied")).toBeTruthy();
});

test("failed record loading leaves the browser available", async () => {
  const fetcher = mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  const original = fetcher.getMockImplementation();
  fetcher.mockImplementation((url, options) => url === "/api/admin/records/transactions/1"
    ? Promise.resolve(response({ error: { message: "Not found" } }, 404)) : original(url, options));
  fireEvent.click(await screen.findByRole("button", { name: "Open record" }));
  expect(await screen.findByText("Could not load this record.")).toBeTruthy();
  expect(screen.getByRole("region", { name: "Source records" })).toBeTruthy();
});

test("clicking anywhere on a record row opens it, and the header has only Sign out", async () => {
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  const row = (await screen.findByRole("button", { name: "Open record" })).closest("tr");
  fireEvent.click(row.querySelectorAll("td")[1]);
  expect(await screen.findByLabelText("Resale price (S$)")).toBeTruthy();
  expect(row.classList.contains("selected")).toBe(true);
  // Sign out sits once, in the top bar.
  const signOut = screen.getByRole("button", { name: "Sign out" });
  expect(signOut.closest(".header-actions")).toBeTruthy();
  expect(screen.queryByText("Signed in as admin")).toBeNull();
});

test("editor tabs switch views and Discard restores the loaded record", async () => {
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open record" }));
  const price = await screen.findByLabelText("Resale price (S$)");
  const json = screen.getByLabelText("Source record (JSON)");
  const views = within(screen.getByRole("group", { name: "Editor view" }));
  expect(json.closest(".record-json").hidden).toBe(true);
  fireEvent.click(views.getByRole("button", { name: "JSON" }));
  expect(json.closest(".record-json").hidden).toBe(false);
  expect(price.closest(".record-fields").hidden).toBe(true);
  expect(screen.getByRole("button", { name: "Discard changes" }).disabled).toBe(true);
  fireEvent.change(price, { target: { value: "250000" } });
  expect(screen.getByText("Unsaved changes")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
  expect(price.value).toBe("232000.00");
  expect(screen.queryByText("Unsaved changes")).toBeNull();
});

test("the dataset list shows each dataset's record count", async () => {
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  const datasets = within(await screen.findByRole("navigation", { name: "Datasets" }));
  expect(await datasets.findByText("240,807")).toBeTruthy();
  expect(datasets.getByRole("radio", { name: /^Resale transactions/ }).checked).toBe(true);
  expect(datasets.queryByText("null")).toBeNull();
});

test("a saved change that left the station summary stale says so", async () => {
  const fetcher = mockAdmin();
  const base = fetcher.getMockImplementation();
  const warning = "The change was saved, but the MRT station summary could not be refreshed.";
  fetcher.mockImplementation((url, options = {}) => (options.method === "DELETE"
    ? Promise.resolve(response({ id: 1, deleted: true, warning }))
    : base(url, options)));
  render(<BrowserRouter><App /></BrowserRouter>);
  await screen.findByLabelText("Password");
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open record" }));
  await screen.findByLabelText("Resale price (S$)");
  fireEvent.click(screen.getByLabelText(/I confirm deletion/));
  fireEvent.click(screen.getByRole("button", { name: "Delete record" }));
  expect(await screen.findByText(`Record deleted. ${warning}`)).toBeTruthy();
});
