import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter } from "react-router";
import App from "../App";

function response(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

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
    if (!authenticated) return Promise.resolve(response({ error: { message: "Sign in" } }, 401));
    if (url.startsWith("/api/admin/records/transactions?")) return Promise.resolve(response({
      items: rows, page: 1, page_size: 20, has_more: false,
    }));
    if (url === "/api/admin/records/transactions/template") return Promise.resolve(response({
      record: { block: "406", resale_price: "232000" },
    }));
    if (url === "/api/admin/records/transactions/1" && method === "GET") return Promise.resolve(response({
      record: { block: "406", resale_price: "232000" },
    }));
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
  expect(await screen.findByText(/Jan 2025 · S\$232,000/)).toBeTruthy();
});

test("admin keeps comparison selections without showing the selection bar", async () => {
  sessionStorage.setItem("hdbms:comparison-ids", "[3,2]");
  mockAdmin();
  render(<BrowserRouter><App /></BrowserRouter>);
  expect(await screen.findByRole("region", { name: "Administrator sign in" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Compare (2)" })).toBeTruthy();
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
  expect(await screen.findByLabelText("Source record (JSON)")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Delete record" }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Source record (JSON)"), { target: { value: "{invalid" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Enter valid JSON before saving.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Source record (JSON)"), { target: { value: '{"block":"406"}' } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url, options]) =>
    url === "/api/admin/records/transactions/1" && options?.method === "PUT" &&
    options.headers["X-CSRF-Token"] === "signed-in-token")).toBe(true));
  fireEvent.click(screen.getByLabelText(/I confirm deletion/));
  fireEvent.click(screen.getByRole("button", { name: "Delete record" }));
  expect(await screen.findByText("Record deleted.")).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Source record editor" })).toBeNull();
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
