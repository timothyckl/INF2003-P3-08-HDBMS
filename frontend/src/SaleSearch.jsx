import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { GrowIn } from "@/components/collapse";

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
    <form className={cn("relative", compact ? "w-64" : "w-full")} role="search"
      aria-label={compact ? "Search past sales" : "Search recorded sales"}
      onSubmit={(event) => { event.preventDefault(); submit(); }}>
      {!compact && <label htmlFor="explore-search" className="sr-only">Search recorded sales</label>}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true" />
          <Input id={compact ? undefined : "explore-search"} type="search" value={text}
            className={cn("pl-9", compact ? "h-8 pr-9" : "h-10")}
            role="combobox" maxLength={100} autoComplete="off" aria-autocomplete="list"
            aria-expanded={open && suggestions.length > 0} aria-controls={listId}
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            aria-label={compact ? "Search past sales" : undefined}
            placeholder={compact ? "Search past sales…" : "Search block, street, town, flat type or nearby place"}
            onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={keyDown}
            onChange={(event) => { setText(event.target.value); setOpen(true); setActive(-1); }} />
          {compact && <Button type="submit" variant="ghost" size="icon"
            className="absolute top-0 right-0 size-8 text-muted-foreground" aria-label="Search">
            <ArrowRight aria-hidden="true" />
          </Button>}
        </div>
        {!compact && <Button type="submit" size="lg" className="h-10">Search</Button>}
      </div>
      {!compact && <GrowIn open={open && text.trim().length >= 2} className="absolute inset-x-0 top-12 z-30">
        <ul id={listId} role="listbox"
          className="max-h-80 overflow-auto rounded-md border border-input bg-popover/95 p-1 text-popover-foreground shadow-lg backdrop-blur-md">
          {suggestions.map((item, index) => (
            <li id={`${listId}-${index}`} key={`${item.group}-${item.label}`} role="option"
              aria-selected={active === index}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-sm px-2 py-1.5 text-sm hover:bg-accent aria-selected:bg-accent"
              onMouseDown={(event) => { event.preventDefault(); submit(item.label); }}>
              <span>{item.label}</span><small className="text-xs text-muted-foreground">{item.detail || item.group}</small>
            </li>
          ))}
          {suggestions.length === 0 && <li className="px-2 py-1.5 text-sm text-muted-foreground">
            No suggestions. Press Enter to search this text.
          </li>}
        </ul>
      </GrowIn>}
      {!compact && examples.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1.5"
        aria-label="Example searches">
        <span className="mr-1 text-xs text-muted-foreground">Popular</span>
        {examples.map(({ label, query = label }) => <Button type="button" key={query} variant="outline"
          size="xs" className="font-normal" onClick={() => submit(query)}>{label}</Button>)}
      </div>}
    </form>
  );
}
