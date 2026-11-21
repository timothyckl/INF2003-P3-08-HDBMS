import { useEffect, useMemo, useState } from "react";
import { RiSearchLine } from "react-icons/ri";

const LIMIT = 8;

function matches(label, query) {
  const words = label.toLocaleUpperCase().split(/\s+/);
  return query.toLocaleUpperCase().split(/\s+/).every((term) =>
    words.some((word) => word.startsWith(term)),
  );
}

function suggestionsFor(options, places, query) {
  if (query.trim().length < 2) return [];
  const sources = [
    ["Town", options?.town],
    ["Street", options?.street_name],
    ["Flat type", options?.flat_type],
    ["Place", places?.map(({ name, kind }) => ({ label: name, detail: kind }))],
  ];
  const seen = new Set();
  return sources.flatMap(([group, values = []]) => values.map((value) => {
    const item = typeof value === "string" ? { label: value } : value;
    return { ...item, group };
  })).filter(({ label }) => typeof label === "string").filter(({ label }) => {
    const key = label.toLocaleUpperCase();
    if (seen.has(key) || !matches(label, query.trim())) return false;
    seen.add(key);
    return true;
  }).sort((left, right) => {
    const queryUpper = query.trim().toLocaleUpperCase();
    const leftPrefix = left.label.toLocaleUpperCase().startsWith(queryUpper);
    const rightPrefix = right.label.toLocaleUpperCase().startsWith(queryUpper);
    return Number(rightPrefix) - Number(leftPrefix) || left.label.length - right.label.length
      || left.label.localeCompare(right.label);
  }).slice(0, LIMIT);
}

// Search words added to an Explore address; a new search starts at page 1
// with no map block chosen, and keeps the other filters and view settings.
export function withKeywords(params, keywords) {
  const next = new URLSearchParams(params);
  if (keywords) next.set("q", keywords);
  else next.delete("q");
  next.delete("page");
  next.delete("map_block");
  return next;
}

export default function SaleSearch({ value = "", onSearch, options, places = [], examples = [], compact = false }) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = useMemo(
    () => suggestionsFor(options, places, text),
    [options, places, text],
  );

  useEffect(() => setText(value), [value]);

  function submit(next = text) {
    const query = next.trim();
    setText(query);
    setOpen(false);
    setActive(-1);
    onSearch(query);
  }

  function keyDown(event) {
    if (!open || suggestions.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + direction + suggestions.length) % suggestions.length);
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      submit(suggestions[active].label);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const listId = compact ? "header-search-suggestions" : "explore-search-suggestions";
  return (
    <form className={compact ? "sale-search compact" : "sale-search"} role="search"
      aria-label={compact ? "Search past sales" : "Search recorded sales"}
      onSubmit={(event) => { event.preventDefault(); submit(); }}>
      {!compact && <label htmlFor="explore-search">Search recorded sales</label>}
      <div className="sale-search-control">
        <RiSearchLine aria-hidden="true" />
        <input id={compact ? undefined : "explore-search"} type="search" value={text}
          role="combobox" maxLength={100} autoComplete="off" aria-autocomplete="list"
          aria-expanded={open && suggestions.length > 0} aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label={compact ? "Search past sales" : undefined}
          placeholder={compact ? "Search past sales" : "Search block, street, town, flat type or nearby place"}
          onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={keyDown}
          onChange={(event) => { setText(event.target.value); setOpen(true); setActive(-1); }} />
        <button className="sale-search-submit" type="submit"
          aria-label={compact ? "Search" : undefined}>
          {compact ? <RiSearchLine aria-hidden="true" /> : "Search"}
        </button>
        {!compact && open && text.trim().length >= 2 && (
          <ul id={listId} className="sale-search-options" role="listbox">
            {suggestions.map((item, index) => (
              <li id={`${listId}-${index}`} key={`${item.group}-${item.label}`} role="option"
                aria-selected={active === index}
                onMouseDown={(event) => { event.preventDefault(); submit(item.label); }}>
                <span>{item.label}</span><small>{item.detail || item.group}</small>
              </li>
            ))}
            {suggestions.length === 0 && <li className="sale-search-empty">
              No suggestions. Press Enter to search this text.
            </li>}
          </ul>
        )}
      </div>
      {!compact && examples.length > 0 && <div className="sale-search-examples" aria-label="Example searches">
        <span>Try</span>
        {examples.map(({ label, query = label }) => <button type="button" key={query}
          onClick={() => submit(query)}>{label}</button>)}
      </div>}
    </form>
  );
}
