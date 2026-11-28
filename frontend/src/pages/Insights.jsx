import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronDown, Map as MapIcon, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loading, Nothing, Problem } from "@/components/states";
import { GrowIn } from "@/components/collapse";
import { getJson } from "../api";
import { AXIS, TOOLTIP } from "../chartStyle";
import { displayName, money, recorded } from "../format";
import { MARKERS } from "../mapMarkers";
import MetricStrip from "../MetricStrip";
import TransactionFilters, { FilterSheet, FilterToggle, INSIGHT_FILTER_NAMES } from "../TransactionFilters";

const METRICS = [
  ["median_price_per_sqm", "Median price per m²", "S$/m²"],
  ["median_price", "Median resale price", "S$"],
  ["transactions", "Recorded sales", "sales"],
];
const PLACE_KINDS = ["MRT station", "school", "hawker centre"];

function distanceLabel(item) {
  return `${recorded(item.distance_min_metres)}–${recorded(item.distance_max_metres)} m`;
}

function kindLabel(kind) {
  return { school: "School", "MRT station": "MRT station", "hawker centre": "Hawker centre" }[kind] || kind;
}

function PlaceCombobox({ choices, available, state, value, onValue, onSelect, onRetry }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const suggestions = useMemo(() => {
    const words = value.toUpperCase().match(/[A-Z0-9]+/g) || [];
    if (!words.length) return [];
    return choices.filter((item) => {
      const name = item.name.toUpperCase();
      return words.every((word) => name.includes(word));
    }).sort((a, b) => {
      const first = a.name.toUpperCase().startsWith(words[0]) ? 0 : 1;
      const second = b.name.toUpperCase().startsWith(words[0]) ? 0 : 1;
      return first - second || a.name.length - b.name.length || a.name.localeCompare(b.name);
    }).slice(0, 10);
  }, [choices, value]);
  const examples = useMemo(() => PLACE_KINDS.map((kind) =>
    choices.find((item) => item.kind === kind)).filter(Boolean), [choices]);
  const unavailable = PLACE_KINDS.filter((kind) => available?.[kind] === false);

  function choose(item) {
    setOpen(false);
    setActive(-1);
    onValue(displayName(item.name));
    onSelect(item);
  }

  function submit(event) {
    event.preventDefault();
    const exact = choices.find((item) =>
      displayName(item.name).toLowerCase() === value.trim().toLowerCase());
    const item = exact || suggestions[0];
    if (item) choose(item);
    else if (value.trim()) onSelect({ name: value.trim(), kind: null });
  }

  function keyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter" && open && suggestions.length) {
      event.preventDefault();
      choose(suggestions[Math.max(active, 0)]);
    } else if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  return <div className="grid gap-2">
    <form role="search" onSubmit={submit} className="grid gap-2">
      <label htmlFor="insight-place" className="sr-only">Choose a school, MRT station, or hawker centre</label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input id="insight-place" type="search" required maxLength={100} value={value} className="pl-9"
            role="combobox" aria-autocomplete="list" aria-expanded={open && value.trim().length > 0}
            aria-controls="insight-place-options"
            aria-activedescendant={active >= 0 ? `insight-place-${active}` : undefined}
            onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 120)}
            onKeyDown={keyDown} onChange={(event) => { onValue(event.target.value); setOpen(true); setActive(-1); }}
            placeholder="Start with a place name, such as Yishun" />
          <GrowIn open={open && value.trim().length > 0} className="absolute inset-x-0 top-11 z-30"><ul id="insight-place-options" role="listbox"
            className="max-h-80 overflow-auto rounded-md border border-input bg-popover/95 p-1 text-popover-foreground shadow-lg backdrop-blur-md">
            {suggestions.map((item, index) => <li id={`insight-place-${index}`} role="option"
              aria-selected={index === active}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-sm px-2 py-1.5 text-sm hover:bg-accent aria-selected:bg-accent"
              key={`${item.kind}-${item.name}`} onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(item)}><span>{displayName(item.name)}</span>
              <small className="text-xs text-muted-foreground">{kindLabel(item.kind)}</small></li>)}
            {suggestions.length === 0 && <li className="px-2 py-1.5 text-sm text-muted-foreground">No matching places.</li>}
          </ul></GrowIn>
        </div>
        <Button type="submit">Show analysis</Button>
      </div>
    </form>
    {state === "loading" && <p className="text-xs text-muted-foreground" role="status">Loading place choices…</p>}
    {state === "error" && <div className="flex items-center gap-2 text-xs" role="alert">
      <p className="text-muted-foreground">The place list could not load.</p>
      <Button variant="link" size="sm" className="h-auto p-0 text-xs" type="button" onClick={onRetry}>Try again</Button></div>}
    {unavailable.length > 0 && <p className="text-xs text-muted-foreground" role="status">
      {unavailable.map(kindLabel).join(" and ")} choices are not available. Other place types still work.
    </p>}
    {examples.length > 0 && <div className="flex flex-wrap items-center gap-1.5" aria-label="Example places">
      <span className="mr-1 text-xs text-muted-foreground">Popular</span>
      {examples.map((item) => <Button type="button" variant="outline" size="xs" className="font-normal"
        key={`${item.kind}-${item.name}`} onClick={() => choose(item)}>{displayName(item.name)}</Button>)}</div>}
  </div>;
}

const PLACE_MARKERS = { "MRT station": "mrt_exits", school: "schools", "hawker centre": "hawker_centres" };

// The analysed place, with a link to see it on the Explore map.
function SelectedPlace({ data }) {
  const color = MARKERS[PLACE_MARKERS[data.place.kind]]?.color || "var(--primary)";
  return <Card className="flex-row flex-wrap items-center gap-4 p-5" role="region" aria-label="Selected place">
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full text-white" style={{ background: color }}>
      <MapPin className="size-5" aria-hidden="true" /></span>
    <div className="min-w-0 flex-1">
      <p className="text-xs text-muted-foreground">Selected place</p>
      <h2 className="text-lg font-semibold tracking-tight">{displayName(data.place.name)}</h2>
      <p className="text-xs text-muted-foreground">{kindLabel(data.place.kind)} · straight-line distances up to {recorded(data.radius_metres / 1000)} km
        {data.place.kind === "MRT station" ? ", measured to its nearest exit" : ""}</p>
    </div>
    <Button asChild variant="outline" className="max-sm:w-full"><Link to={`/?${new URLSearchParams({ q: displayName(data.place.name), view: "map",
      map_place: `${PLACE_MARKERS[data.place.kind]}:${data.place.name}` })}`}>
      <MapIcon aria-hidden="true" />View on map</Link></Button>
  </Card>;
}

// Each distance group as a ring around the place, nearest in the middle.
function DistanceRings({ items }) {
  const size = 220;
  const centre = size / 2;
  const step = (centre - 8) / Math.max(items.length, 1);
  return <Card className="gap-2 p-5" role="region" aria-label="Distance groups">
    <h2 className="card-title">Distance groups</h2>
    <p className="text-xs text-muted-foreground">Sales are grouped by straight-line distance</p>
    <svg viewBox={`0 0 ${size} ${size}`} className="m-auto w-full max-w-60 pt-2" role="img"
      aria-label={`Rings for ${items.map(distanceLabel).join(", ")}`}>
      {[...items].reverse().map((item, index) => {
        const radius = (items.length - index) * step;
        return <g key={item.distance_max_metres}>
          <circle cx={centre} cy={centre} r={radius} className="fill-brand/5 stroke-brand-border" />
          <text x={centre} y={centre - radius + 14} textAnchor="middle" className="fill-brand-foreground text-[9px]">{distanceLabel(item)}</text>
        </g>;
      })}
      <circle cx={centre} cy={centre} r={5} className="fill-brand stroke-background" strokeWidth={2} />
    </svg>
  </Card>;
}

function InsightsChart({ items }) {
  const [metric, setMetric] = useState("median_price_per_sqm");
  const [, label, unit] = METRICS.find(([name]) => name === metric);
  const chartItems = items.map((item) => ({ ...item, distance: distanceLabel(item) }));
  const value = (number) => unit === "sales" ? recorded(number) : money(number);
  const axis = (number) => unit === "sales" ? recorded(number) : `S$${recorded(number)}`;
  return <Card className="gap-4 py-5" role="region" aria-label="Prices by distance chart">
    <CardHeader className="px-5">
      <CardTitle className="card-title" role="heading" aria-level={2}>Prices by distance</CardTitle>
      <CardDescription className="max-sm:col-span-2">{label} ({unit}) in each straight-line distance group.</CardDescription>
      <CardAction className="max-sm:row-[1/2]"><label><span className="sr-only">Measure</span>
        <NativeSelect value={metric} aria-label="Measure" className="w-auto" onChange={(event) => setMetric(event.target.value)}>
          {METRICS.map(([name, title]) => <NativeSelectOption value={name} key={name}>{title}</NativeSelectOption>)}
        </NativeSelect></label></CardAction>
    </CardHeader>
    {/* Narrow screens scroll the chart sideways rather than squeeze the bars. */}
    <CardContent className="h-72 overflow-x-auto px-3" tabIndex={0}>
      <div className="h-full min-w-[32rem]">
      <ResponsiveContainer width="100%" height="100%"><BarChart data={chartItems}
        margin={{ top: 12, right: 25, bottom: 8, left: 0 }} accessibilityLayer>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="distance" tick={AXIS} stroke="var(--border)" />
        <YAxis width="auto" tickFormatter={axis} tick={AXIS} stroke="var(--border)" />
        <Tooltip formatter={(number) => [value(number), label]} cursor={{ fill: "var(--muted)" }} {...TOOLTIP} />
        <Bar dataKey={metric} name={label} radius={[4, 4, 0, 0]} maxBarSize={72} isAnimationActive={false}>
          {chartItems.map((item, index) => <Cell key={item.distance} fill={index === 0 ? "var(--chart-1)" : "var(--chart-2)"} />)}
          <LabelList dataKey={metric} position="top" formatter={(number) => (number == null ? "" : value(number))}
            style={{ fontSize: 11, fontWeight: 500, fill: "var(--foreground)" }} />
        </Bar>
      </BarChart></ResponsiveContainer>
      </div>
    </CardContent>
  </Card>;
}

function ObservedResult({ difference }) {
  if (!difference) return <Card className="gap-2 p-5">
    <p className="eyebrow">Observed result</p><h2 className="section-title">More comparable data is needed</h2>
    <p className="text-sm text-muted-foreground">At least two distance groups need enough sales and blocks for this comparison.</p>
  </Card>;
  const amount = Math.abs(difference.percent);
  const relation = amount < 0.05 ? "about the same as" :
    difference.percent > 0 ? `${amount.toFixed(1)}% higher than` : `${amount.toFixed(1)}% lower than`;
  const near = distanceLabel({ distance_min_metres: difference.near_distance_min_metres,
    distance_max_metres: difference.near_distance_max_metres });
  const far = distanceLabel({ distance_min_metres: difference.far_distance_min_metres,
    distance_max_metres: difference.far_distance_max_metres });
  return <Card className="gap-1.5 border-brand-border bg-brand-soft p-5">
    <p className="text-xs text-brand-foreground">Observed result</p>
    <h2 className="text-lg font-semibold tracking-tight">The closer group recorded {relation} the farther group</h2>
    <p className="text-sm">Median price per m² was {money(difference.near_median_price_per_sqm)} within {near}, compared
      with {money(difference.far_median_price_per_sqm)} at {far}.</p>
    <p className="text-xs text-muted-foreground">This describes recorded sales only. It does not show that distance caused the difference.</p>
  </Card>;
}

function InsightsTable({ items, minimumSample, minimumBlocks }) {
  return <Card className="gap-4 py-5" role="region" aria-label="Distance group figures">
    <CardHeader className="px-5">
      <CardTitle className="card-title" role="heading" aria-level={2}>All distance groups</CardTitle>
      <CardDescription>A group is used when it has at least {recorded(minimumSample)} sales from {recorded(minimumBlocks)} blocks.</CardDescription>
    </CardHeader>
    <CardContent className="px-5"><div className="overflow-x-auto"><Table>
      <TableHeader className="bg-muted/50"><TableRow>
        <TableHead scope="col">Distance</TableHead><TableHead scope="col" className="text-right">Sales</TableHead>
        <TableHead scope="col" className="text-right">Blocks</TableHead><TableHead scope="col" className="text-right">Median price</TableHead>
        <TableHead scope="col" className="text-right">Median price per m²</TableHead><TableHead scope="col">Used in comparison</TableHead>
      </TableRow></TableHeader>
      <TableBody>{items.map((item) => <TableRow key={item.distance_max_metres}>
        <TableHead scope="row" className="font-medium text-foreground">{distanceLabel(item)}</TableHead>
        <TableCell className="text-right">{recorded(item.transactions)}</TableCell>
        <TableCell className="text-right">{recorded(item.blocks)}</TableCell>
        <TableCell className="text-right">{item.median_price == null ? "No sales" : money(item.median_price)}</TableCell>
        <TableCell className="text-right">{item.median_price_per_sqm == null ? "No sales" : money(item.median_price_per_sqm)}</TableCell>
        <TableCell>{item.reliable ? <Badge variant="brand">Yes</Badge>
          : <span className="text-muted-foreground">{item.transactions ? "No, more data needed" : "No sales"}</span>}</TableCell>
      </TableRow>)}</TableBody>
    </Table></div></CardContent>
  </Card>;
}

function Disclosure({ title, open = false, children }) {
  return <details className="group border-t first:border-t-0" open={open}>
    <summary className="flex cursor-pointer list-none items-center justify-between py-3.5 text-sm font-medium">
      {title}<ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
    <div className="grid gap-2 pb-4 text-sm text-muted-foreground">{children}</div>
  </details>;
}

function ReadingNotes({ data }) {
  const value = data.correlation_price_per_sqm;
  return <Card className="gap-0 px-5 py-1.5">
    <Disclosure title="How to read this analysis" open>
      <p>Median is the middle value when prices are ordered. Price per m² reduces the effect of different flat sizes.</p>
      <p>Other property and location differences can still affect the recorded prices.</p>
    </Disclosure>
    <Disclosure title="Technical details">
      <p>Correlation shows whether price per m² tends to rise or fall as distance increases. It ranges from -1 to 1.</p>
      <p>The calculation uses one median price per m² from each HDB block.</p>
      <dl className="grid gap-3 sm:grid-cols-2">
        {[["Distance and price correlation", value == null ? "Not available" : value.toFixed(2)],
          ["Matching sales", recorded(data.coverage.total)],
          ["Sales with a confirmed location", recorded(data.coverage.mapped)],
          ["Sales without a confirmed location", recorded(data.coverage.unmapped)]].map(([term, detail]) =>
          <div key={term} className="rounded-md bg-muted p-3"><dt className="text-xs">{term}</dt>
            <dd className="mt-1 font-medium text-foreground">{detail}</dd></div>)}
      </dl>
      <p className="text-xs">The results describe recorded sales. They do not prove that distance caused a price difference.</p>
    </Disclosure>
  </Card>;
}

export default function Insights() {
  const [params, setParams] = useSearchParams();
  const place = params.get("place") || "";
  const kind = params.get("kind") || "";
  const [placeInput, setPlaceInput] = useState(displayName(place));
  const filterParams = new URLSearchParams();
  for (const name of INSIGHT_FILTER_NAMES) if (params.has(name)) filterParams.set(name, params.get(name));
  const filters = filterParams.toString();
  const requestParams = new URLSearchParams(filterParams);
  if (place) requestParams.set("place", place);
  if (kind) requestParams.set("kind", kind);
  const query = requestParams.toString();
  const [options, setOptions] = useState({ kind: place ? "loading" : "idle" });
  const [places, setPlaces] = useState({ kind: "loading", items: [], available: {} });
  const [result, setResult] = useState({ kind: place ? "loading" : "idle" });
  const [optionsRetry, setOptionsRetry] = useState(0);
  const [placesRetry, setPlacesRetry] = useState(0);
  const [resultRetry, setResultRetry] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const closeFilters = useCallback(() => setFiltersOpen(false), []);

  useEffect(() => { document.title = "Amenity Insights · HDBMS";
    return () => { document.title = "Explore Past HDB Sales · HDBMS"; }; }, []);
  useEffect(() => setPlaceInput(displayName(place)), [place]);
  useEffect(() => {
    if (!place) { setOptions({ kind: "idle" }); return undefined; }
    const controller = new AbortController();
    setOptions({ kind: "loading" });
    getJson("/api/filter-options", controller.signal)
      .then((data) => { if (!controller.signal.aborted) setOptions({ kind: "ready", data }); })
      .catch(() => { if (!controller.signal.aborted) setOptions({ kind: "error" }); });
    return () => controller.abort();
  }, [place, optionsRetry]);
  useEffect(() => {
    const controller = new AbortController();
    setPlaces((current) => ({ ...current, kind: "loading" }));
    getJson("/api/insights/places", controller.signal)
      .then((data) => { if (!controller.signal.aborted) setPlaces({
        kind: "ready", items: data.items, available: data.available || {},
      }); })
      .catch(() => { if (!controller.signal.aborted) setPlaces({
        kind: "error", items: [], available: {},
      }); });
    return () => controller.abort();
  }, [placesRetry]);
  useEffect(() => {
    if (!place) { setResult({ kind: "idle" }); return undefined; }
    const controller = new AbortController(); setResult({ kind: "loading" });
    getJson(`/api/insights?${query}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ kind: "ready", data }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ kind: "error", error }); });
    return () => controller.abort();
  }, [place, query, resultRetry]);

  function selectPlace(item) {
    const next = new URLSearchParams(filters); next.set("place", item.name);
    if (item.kind) next.set("kind", item.kind); setParams(next);
  }
  function applyFilters(next) {
    next.set("place", place); if (kind) next.set("kind", kind); setParams(next); setFiltersOpen(false);
  }
  function clearFilters() {
    const next = new URLSearchParams({ place }); if (kind) next.set("kind", kind); setParams(next);
  }

  const activeFilters = INSIGHT_FILTER_NAMES.filter((name) => params.has(name)).length;
  const invalid = result.error?.status === 400 || result.error?.status === 422;
  const notFound = result.error?.status === 404;
  const data = result.kind === "ready" ? result.data : null;
  const hasSales = data?.coverage.within_radius > 0;
  const includedBlocks = data?.items.reduce((sum, item) => sum + item.blocks, 0) || 0;
  const reliableGroups = data?.items.filter((item) => item.reliable).length || 0;
  const mappedPercent = data?.coverage.total
    ? data.coverage.mapped / data.coverage.total * 100 : null;

  return <div className="mx-auto w-full max-w-7xl px-4 py-8 md:px-8 md:py-10">
    <h1 className="page-title">Amenity Insights</h1>
    <div className="mt-6">
      <PlaceCombobox choices={places.items} available={places.available} state={places.kind}
        value={placeInput} onValue={setPlaceInput} onSelect={selectPlace}
        onRetry={() => setPlacesRetry((number) => number + 1)} />
    </div>
    {!place && <Nothing className="mt-6" headingLevel={2} icon={MapPin} title="Choose a place to start">
      The analysis groups recorded sales by their distance from the selected place.</Nothing>}
    {place && <>
      <section className="mt-6" aria-label="Filters">
        {options.kind === "loading" && <p role="status" className="text-sm text-muted-foreground">Loading filters…</p>}
        {options.kind === "error" && <div role="alert" className="flex items-center gap-3 text-sm"><p>The filters could not load.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setOptionsRetry((number) => number + 1)}>Try again</Button></div>}
        {options.kind === "ready" && <><FilterToggle open={filtersOpen} count={activeFilters} controls="insights-filters"
          onToggle={() => setFiltersOpen((open) => !open)} />
          <FilterSheet id="insights-filters" open={filtersOpen} onClose={closeFilters}
            onClear={activeFilters > 0 ? clearFilters : undefined}>
            <TransactionFilters key={filters} params={filterParams} options={options.data} layout="bar"
              onApply={applyFilters} onClear={clearFilters} variant="insights" /></FilterSheet></>}
      </section>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6">
        {result.kind === "loading" && <Loading>Calculating price groups…</Loading>}
        {result.kind === "error" && <Problem headingLevel={2}
          title={notFound ? "Place not found" : invalid ? "Check your filters" : "Insights are unavailable"}
          actions={!notFound && <Button type="button" variant="outline" onClick={() => setResultRetry((number) => number + 1)}>Try again</Button>}>
          {notFound || invalid ? result.error.message : "The analysis could not load. Try again."}
        </Problem>}
        {data && <SelectedPlace data={data} />}
        {data && <MetricStrip label="Insight coverage summary" items={[
          { label: "Included sales", value: recorded(data.coverage.within_radius) },
          { label: "Included blocks", value: recorded(includedBlocks) },
          { label: "Mapped locations", value: mappedPercent == null ? "Not available" : `${mappedPercent.toFixed(2)}%`,
            detail: `${recorded(data.coverage.mapped)} of ${recorded(data.coverage.total)} matching sales` },
          { label: "Reliable groups", value: `${recorded(reliableGroups)} of ${recorded(data.items.length)}`,
            detail: "Meet the sample thresholds" },
        ]} />}
        {data && !hasSales && <Nothing headingLevel={2} title="No sales match these filters"
          actions={activeFilters > 0 && <Button type="button" variant="outline" onClick={clearFilters}>Clear filters</Button>}>
          Use a wider sale period or clear a filter.</Nothing>}
        {data && hasSales && <><ObservedResult difference={data.observed_difference} />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <InsightsChart items={data.items} /><DistanceRings items={data.items} /></div>
          <InsightsTable items={data.items} minimumSample={data.minimum_sample} minimumBlocks={data.minimum_blocks} />
          <ReadingNotes data={data} /></>}
      </div>
    </>}
  </div>;
}
