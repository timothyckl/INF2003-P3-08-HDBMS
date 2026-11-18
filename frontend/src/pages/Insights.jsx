import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getJson } from "../api";
import { displayName, money, recorded } from "../format";
import MetricStrip from "../MetricStrip";
import TransactionFilters, { FilterToggle, INSIGHT_FILTER_NAMES } from "../TransactionFilters";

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

  return <div className="place-picker panel">
    <form role="search" onSubmit={submit}>
      <label className="field" htmlFor="insight-place"><span>Choose a school, MRT station, or hawker centre</span>
        <div className="place-combobox">
          <input id="insight-place" type="search" required maxLength={100} value={value}
            role="combobox" aria-autocomplete="list" aria-expanded={open && suggestions.length > 0}
            aria-controls="insight-place-options"
            aria-activedescendant={active >= 0 ? `insight-place-${active}` : undefined}
            onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 120)}
            onKeyDown={keyDown} onChange={(event) => { onValue(event.target.value); setOpen(true); setActive(-1); }}
            placeholder="Start with a place name, such as Yishun" />
          {open && suggestions.length > 0 && <ul id="insight-place-options" className="place-options" role="listbox">
            {suggestions.map((item, index) => <li id={`insight-place-${index}`} role="option"
              aria-selected={index === active} className={index === active ? "active" : ""}
              key={`${item.kind}-${item.name}`} onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(item)}><span>{displayName(item.name)}</span>
              <small>{kindLabel(item.kind)}</small></li>)}
          </ul>}
        </div>
      </label>
      <button className="primary-button" type="submit">Show analysis</button>
    </form>
    {state === "loading" && <p className="section-help" role="status">Loading place choices…</p>}
    {state === "error" && <div className="place-choice-error" role="alert">
      <p className="section-help">The place list could not load.</p>
      <button className="text-button" type="button" onClick={onRetry}>Try again</button></div>}
    {unavailable.length > 0 && <p className="section-help" role="status">
      {unavailable.map(kindLabel).join(" and ")} choices are not available. Other place types still work.
    </p>}
    {examples.length > 0 && <div className="place-examples" aria-label="Example places"><span>Examples</span>
      {examples.map((item) => <button type="button" key={`${item.kind}-${item.name}`}
        onClick={() => choose(item)}>{displayName(item.name)}</button>)}</div>}
  </div>;
}

function InsightsChart({ items }) {
  const [metric, setMetric] = useState("median_price_per_sqm");
  const [, label, unit] = METRICS.find(([name]) => name === metric);
  const chartItems = items.map((item) => ({ ...item, distance: distanceLabel(item) }));
  const value = (number) => unit === "sales" ? recorded(number) : money(number);
  const axis = (number) => unit === "sales" ? recorded(number) : `S$${recorded(number)}`;
  return <section className="insight-chart-panel panel" aria-label="Prices by distance chart">
    <div className="trend-chart-heading"><div><p className="eyebrow">Price pattern</p><h2>Prices by distance</h2></div>
      <label className="field">Measure<select value={metric} onChange={(event) => setMetric(event.target.value)}>
        {METRICS.map(([name, title]) => <option value={name} key={name}>{title}</option>)}</select></label></div>
    <p className="section-help">{label} ({unit}) in each straight-line distance group.</p>
    <div className="trend-chart-scroll"><div className="trend-chart insight-chart">
      <ResponsiveContainer width="100%" height="100%"><BarChart data={chartItems}
        margin={{ top: 12, right: 25, bottom: 8, left: 20 }} accessibilityLayer>
        <CartesianGrid stroke="#e7eee8" vertical={false} /><XAxis dataKey="distance" tick={{ fontSize: 12 }} />
        <YAxis width={76} tickFormatter={axis} tick={{ fontSize: 12 }} />
        <Tooltip formatter={(number) => [value(number), label]} />
        <Bar dataKey={metric} name={label} fill="#146758" radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart></ResponsiveContainer>
    </div></div>
  </section>;
}

function ObservedResult({ difference }) {
  if (!difference) return <section className="insight-observation panel">
    <p className="eyebrow">Observed result</p><h2>More comparable data is needed</h2>
    <p>At least two distance groups need enough sales and blocks for this comparison.</p>
  </section>;
  const amount = Math.abs(difference.percent);
  const relation = amount < 0.05 ? "about the same as" :
    difference.percent > 0 ? `${amount.toFixed(1)}% higher than` : `${amount.toFixed(1)}% lower than`;
  const near = distanceLabel({ distance_min_metres: difference.near_distance_min_metres,
    distance_max_metres: difference.near_distance_max_metres });
  const far = distanceLabel({ distance_min_metres: difference.far_distance_min_metres,
    distance_max_metres: difference.far_distance_max_metres });
  return <section className="insight-observation panel"><p className="eyebrow">Observed result</p>
    <h2>The closer group recorded {relation} the farther group</h2>
    <p>The median price per m² for {near} was {money(difference.near_median_price_per_sqm)}.</p>
    <p>The median price per m² for {far} was {money(difference.far_median_price_per_sqm)}.</p></section>;
}

function InsightsTable({ items, minimumSample, minimumBlocks }) {
  return <section className="insight-table-panel panel" aria-label="Distance group figures">
    <div><p className="eyebrow">Supporting figures</p><h2>All distance groups</h2></div>
    <p className="section-help">A group is used when it has at least {recorded(minimumSample)} sales from {recorded(minimumBlocks)} blocks.</p>
    <div className="trend-table-scroll"><table><thead><tr><th scope="col">Distance</th><th scope="col">Sales</th>
      <th scope="col">Blocks</th><th scope="col">Median price</th>
      <th scope="col">Median price per m²</th><th scope="col">Used in comparison</th></tr></thead>
      <tbody>{items.map((item) => <tr key={item.distance_max_metres}><th scope="row">{distanceLabel(item)}</th>
        <td>{recorded(item.transactions)}</td><td>{recorded(item.blocks)}</td>
        <td>{item.median_price == null ? "No sales" : money(item.median_price)}</td>
        <td>{item.median_price_per_sqm == null ? "No sales" : money(item.median_price_per_sqm)}</td>
        <td>{item.reliable ? "Yes" : item.transactions ? "No, more data needed" : "No sales"}</td></tr>)}</tbody>
    </table></div>
  </section>;
}

function TechnicalDetails({ data }) {
  const value = data.correlation_price_per_sqm;
  return <details className="insight-technical panel"><summary>Technical details</summary>
    <div className="insight-technical-body"><h2>Method and coverage</h2>
      <p>Correlation shows whether price per m² tends to rise or fall as distance increases. It ranges from -1 to 1.</p>
      <p>The calculation uses one median price per m² from each HDB block.</p>
      <dl><div><dt>Distance and price correlation</dt><dd>{value == null ? "Not available" : value.toFixed(2)}</dd></div>
        <div><dt>Matching sales</dt><dd>{recorded(data.coverage.total)}</dd></div>
        <div><dt>Sales with a confirmed location</dt><dd>{recorded(data.coverage.mapped)}</dd></div>
        <div><dt>Sales without a confirmed location</dt><dd>{recorded(data.coverage.unmapped)}</dd></div></dl>
      <p className="section-help">The results describe recorded sales. They do not prove that distance caused a price difference.</p>
    </div></details>;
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

  useEffect(() => { document.title = "Amenity insights · HDBMS";
    return () => { document.title = "Explore past HDB sales · HDBMS"; }; }, []);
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

  return <div className="page-wrap"><header className="page-intro"><div><h1>Amenity and price insights</h1>
    <p>Compare recorded resale prices at different distances from one neighbourhood place.</p></div></header>
    <PlaceCombobox choices={places.items} available={places.available} state={places.kind}
      value={placeInput} onValue={setPlaceInput} onSelect={selectPlace}
      onRetry={() => setPlacesRetry((number) => number + 1)} />
    {!place && <div className="feedback empty-state insight-start"><h2>Choose a place to start</h2>
      <p>The analysis groups recorded sales by their distance from the selected place.</p></div>}
    {place && <div className="trends-layout insights-layout"><aside className="filter-panel panel" aria-label="Filters">
      {options.kind === "loading" && <p role="status">Loading filters…</p>}
      {options.kind === "error" && <div role="alert"><p>The filters could not load.</p>
        <button type="button" onClick={() => setOptionsRetry((number) => number + 1)}>Try again</button></div>}
      {options.kind === "ready" && <><FilterToggle open={filtersOpen} count={activeFilters} controls="insights-filters"
        onToggle={() => setFiltersOpen((open) => !open)} />
        <div id="insights-filters" className={filtersOpen ? "" : "mobile-filters-collapsed"}>
          <TransactionFilters key={filters} params={filterParams} options={options.data}
            onApply={applyFilters} onClear={clearFilters} variant="insights" /></div></>}
    </aside><div className="trends-content">
      {result.kind === "loading" && <div className="feedback" role="status">Calculating price groups…</div>}
      {result.kind === "error" && <div className="feedback" role="alert">
        <h2>{notFound ? "Place not found" : invalid ? "Check the filters" : "Insights are unavailable"}</h2>
        <p>{notFound || invalid ? result.error.message : "The analysis could not load. Try again."}</p>
        {!notFound && <button type="button" onClick={() => setResultRetry((number) => number + 1)}>Try again</button>}
      </div>}
      {data && <section className="insight-summary panel" aria-label="Selected place"><div>
        <p className="eyebrow">Selected place</p><h2>{displayName(data.place.name)}</h2>
        <p>{kindLabel(data.place.kind)} · Straight-line distances up to {recorded(data.radius_metres / 1000)} km</p></div>
      </section>}
      {data && <MetricStrip label="Insight coverage summary" items={[
        { label: "Included sales", value: recorded(data.coverage.within_radius) },
        { label: "Included blocks", value: recorded(includedBlocks) },
        { label: "Mapped locations", value: mappedPercent == null ? "Not available" : `${mappedPercent.toFixed(2)}%`,
          detail: `${recorded(data.coverage.mapped)} of ${recorded(data.coverage.total)} matching sales` },
        { label: "Reliable groups", value: `${recorded(reliableGroups)} of ${recorded(data.items.length)}`,
          detail: "Meet the sample thresholds" },
      ]} />}
      {data && !hasSales && <div className="feedback empty-state"><h2>No sales match these filters</h2>
        <p>Use a wider sale period or clear a filter.</p>
        {activeFilters > 0 && <button type="button" onClick={clearFilters}>Clear filters</button>}</div>}
      {data && hasSales && <><ObservedResult difference={data.observed_difference} /><InsightsChart items={data.items} />
        <InsightsTable items={data.items} minimumSample={data.minimum_sample} minimumBlocks={data.minimum_blocks} />
        <section className="insight-reading panel"><h2>How to read this analysis</h2>
          <p>Median is the middle value when prices are ordered. Price per m² reduces the effect of different flat sizes.</p>
          <p>Other property and location differences can still affect the recorded prices.</p></section>
        <TechnicalDetails data={data} /></>}
    </div></div>}
  </div>;
}
