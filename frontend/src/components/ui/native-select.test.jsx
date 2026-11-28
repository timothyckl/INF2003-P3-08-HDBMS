import React, { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NativeSelect, NativeSelectOption } from "./native-select";

afterEach(cleanup);

function Town({ onChange = () => {} }) {
  const [value, setValue] = useState("");
  return <NativeSelect aria-label="Town" value={value}
    onChange={(event) => { setValue(event.target.value); onChange(event.target.value); }}>
    <NativeSelectOption value="">All towns</NativeSelectOption>
    <NativeSelectOption value="BEDOK">BEDOK</NativeSelectOption>
    <NativeSelectOption value="CLOSED" disabled>CLOSED</NativeSelectOption>
    <NativeSelectOption value="YISHUN">YISHUN</NativeSelectOption>
  </NativeSelect>;
}

test("a click opens the page's list and choosing an option changes the select", async () => {
  const changed = vi.fn();
  render(<Town onChange={changed} />);
  const select = screen.getByLabelText("Town");
  fireEvent.mouseDown(select);
  const list = screen.getByRole("listbox", { name: "Town" });
  expect(select.getAttribute("aria-expanded")).toBe("true");
  expect(within(list).getByRole("option", { name: "All towns" }).getAttribute("aria-selected")).toBe("true");
  fireEvent.click(within(list).getByRole("option", { name: "YISHUN" }));
  expect(changed).toHaveBeenCalledWith("YISHUN");
  expect(select.value).toBe("YISHUN");
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  expect(select.getAttribute("aria-expanded")).toBe("false");
});

test("disabled options cannot be chosen", () => {
  const changed = vi.fn();
  render(<Town onChange={changed} />);
  fireEvent.mouseDown(screen.getByLabelText("Town"));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "CLOSED" }));
  expect(changed).not.toHaveBeenCalled();
  expect(screen.getByRole("listbox")).toBeTruthy();
});

test("the keyboard opens, moves through and chooses from the list", async () => {
  const changed = vi.fn();
  render(<Town onChange={changed} />);
  const select = screen.getByLabelText("Town");
  fireEvent.keyDown(select, { key: "Enter" });
  expect(screen.getByRole("listbox")).toBeTruthy();
  fireEvent.keyDown(select, { key: "ArrowDown" });
  fireEvent.keyDown(select, { key: "ArrowDown" });
  // The disabled option is skipped.
  expect(select.getAttribute("aria-activedescendant")).toMatch(/-3$/);
  fireEvent.keyDown(select, { key: "Enter" });
  expect(changed).toHaveBeenCalledWith("YISHUN");
  fireEvent.keyDown(select, { key: " " });
  fireEvent.keyDown(select, { key: "b" });
  fireEvent.keyDown(select, { key: "Enter" });
  expect(changed).toHaveBeenLastCalledWith("BEDOK");
  fireEvent.keyDown(select, { key: "Enter" });
  fireEvent.keyDown(select, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  expect(changed).toHaveBeenCalledTimes(2);
});

test("a form listening for changes hears the choice", () => {
  const formChanged = vi.fn();
  render(<form onChange={formChanged}><NativeSelect aria-label="Flat type" name="flat_type" defaultValue="">
    <NativeSelectOption value="">All flat types</NativeSelectOption>
    <NativeSelectOption value="4 ROOM">4 ROOM</NativeSelectOption>
  </NativeSelect></form>);
  fireEvent.mouseDown(screen.getByLabelText("Flat type"));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "4 ROOM" }));
  expect(formChanged).toHaveBeenCalled();
  expect(new FormData(document.querySelector("form")).get("flat_type")).toBe("4 ROOM");
});

test("a tap opens the list and a scroll does not", () => {
  render(<Town />);
  const select = screen.getByLabelText("Town");
  fireEvent.touchStart(select, { touches: [{ clientX: 10, clientY: 10 }] });
  fireEvent.touchEnd(select, { changedTouches: [{ clientX: 10, clientY: 60 }] });
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.touchStart(select, { touches: [{ clientX: 10, clientY: 10 }] });
  const tap = fireEvent.touchEnd(select, { changedTouches: [{ clientX: 12, clientY: 11 }] });
  // The phone's own picker is held back.
  expect(tap).toBe(false);
  expect(screen.getByRole("listbox", { name: "Town" })).toBeTruthy();
});
