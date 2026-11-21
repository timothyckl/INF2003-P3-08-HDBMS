import { useEffect, useState } from "react";
import { RiArrowDownSLine } from "react-icons/ri";
import { useSearchParams } from "react-router";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getJson } from "../api";
import { money, recorded, saleMonth } from "../format";
import MetricStrip from "../MetricStrip";
import TransactionFilters, { FILTER_NAMES, FilterToggle } from "../TransactionFilters";

const METRICS = [
  ["prices", "Mean and median resale prices", "S$"],
  ["median_price", "Median resale price", "S$"],
  ["mean_price", "Mean resale price", "S$"],
  ["transactions", "Recorded sales", "sales"],
  ["mean_price_per_sqm", "Mean price per m²", "S$/m²"],
];
// Trends has no keyword search, so a place search term is never applied.
const TREND_FILTERS = FILTER_NAMES.filter((name) => name !== "q");

function chartMonths(items) {
  if (items.length < 2) return items;
  const byMonth = new Map(items.map((item) => [item.month, item]));
  const first = items[0].month;
  const last = items.at(-1).month;
  if (!/^\d{4}-\d{2}$/.test(first || "") || !/^\d{4}-\d{2}$/.test(last || "")) return items;
  const start = Number(first.slice(0, 4)) * 12 + Number(first.slice(5)) - 1;
  const end = Number(last.slice(0, 4)) * 12 + Number(last.slice(5)) - 1;
  if (end < start || end - start > 240) return items;
  const series = [];
  for (let index = start; index <= end; index += 1) {
    const month = `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
    series.push(byMonth.get(month) || { month });
  }
  return series;
}

function TrendsChart({ items, by }) {
  const [metric, setMetric] = useState("prices");
  const activeMetric = by === "town" && metric === "prices" ? "median_price" : metric;
  const [key, label, unit] = METRICS.find(([name]) => name === activeMetric);
  const category = by === "month" ? "month" : "town";
  const chartItems = by === "month" ? chartMonths(items) : items;
  const tick = by === "month" ? Math.max(0, Math.ceil(chartItems.length / 8) - 1) : 0;
  const chartHeight = by === "town" ? Math.max(360, items.length * 34) : 340;
  const formatValue = (value) => unit === "sales" ? recorded(value) : money(value);
  const axisValue = (value) => unit === "sales" ? recorded(value) : `S$${recorded(value)}`;

  return <section className="trend-chart-panel panel" aria-label="Historical resale chart">
    <div className="trend-chart-heading">
      <div><p className="eyebrow">Visual summary</p><h2>{by === "month" ? "Prices over time" : "Compare towns"}</h2></div>
      <label className="field">Measure
        <select value={activeMetric} onChange={(event) => setMetric(event.target.value)}>
          {METRICS.filter(([name]) => by === "month" || name !== "prices")
            .map(([name, title]) => <option value={name} key={name}>{title}</option>)}
        </select>
      </label>
    </div>
    <p className="section-help">{label} ({unit}) by {by === "month" ? "sale month" : "town"}. Hover or focus a data point for its value.
      {by === "month" && " Months without recorded sales appear as gaps."}</p>
    <div className={by === "town" ? "trend-chart-scroll town" : "trend-chart-scroll"}>
      <div className="trend-chart" style={{ height: chartHeight }}>
        <ResponsiveContainer width="100%" height="100%">
          {by === "month" ? <LineChart data={chartItems} margin={{ top: 12, right: 25, bottom: 8, left: 20 }} accessibilityLayer>
            <CartesianGrid stroke="#e7eee8" vertical={false} />
            <XAxis dataKey={category} tickFormatter={saleMonth} interval={tick} tick={{ fontSize: 12 }} />
            <YAxis width={76} tickFormatter={axisValue} tick={{ fontSize: 12 }} />
            <Tooltip labelFormatter={saleMonth} formatter={(value, name) => [formatValue(value), name]} />
            {key === "prices" ? <>
              <Legend />
              <Line dataKey="median_price" name="Median price" type="monotone" stroke="#146758" strokeWidth={2.5}
                dot={items.length <= 18} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />
              <Line dataKey="mean_price" name="Mean price" type="monotone" stroke="#c27b2d" strokeWidth={2.5}
                dot={items.length <= 18} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />
            </> : <Line dataKey={key} name={label} type="monotone" stroke="#146758" strokeWidth={2.5}
              dot={items.length <= 18} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />}
          </LineChart> : <BarChart data={items} layout="vertical" margin={{ top: 8, right: 36, bottom: 8, left: 12 }} accessibilityLayer>
            <CartesianGrid stroke="#e7eee8" horizontal={false} />
            <XAxis type="number" tickFormatter={axisValue} tick={{ fontSize: 12 }} />
            <YAxis dataKey={category} type="category" width={145} tick={{ fontSize: 12 }}
              tickFormatter={(value) => value ?? "Town not recorded"} />
            <Tooltip formatter={(value) => [formatValue(value), label]} />
            <Bar dataKey={key} name={label} fill="#146758" radius={[0, 3, 3, 0]} isAnimationActive={false} />
          </BarChart>}
        </ResponsiveContainer>
      </div>
    </div>
    {by === "town" && <p className="section-help">Scroll within the chart to see every town.</p>}
  </section>;
}

// The first month has nothing above it to compare with.
const signedPercent = (value) => (value == null ? "–" : `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`);

function TrendsTable({ items, by }) {
  const [open, setOpen] = useState(true);
  const monthly = by === "month";
  return <section className="trend-table-panel panel" aria-label="Historical resale figures">
    <div className="trend-table-heading">
      <div><p className="eyebrow">Exact figures</p><h2>All {by === "month" ? "months" : "towns"}</h2></div>
      <button className="text-action" type="button" aria-expanded={open} aria-controls="trend-table"
        onClick={() => setOpen(!open)}>
        {open ? "Collapse table" : "Show table"}<RiArrowDownSLine aria-hidden="true" className={open ? "flipped" : undefined} />
      </button>
    </div>
    <p className="section-help">Mean is the average price. Median is the middle price when sales are ordered by price.
      {monthly && " Monthly change compares each month's median with the month listed above it."}</p>
    <div className="trend-table-scroll" id="trend-table" hidden={!open}><table>
      <thead><tr><th scope="col">{monthly ? "Sale month" : "Town"}</th>
        <th scope="col">Sales</th><th scope="col">Mean price</th><th scope="col">Median price</th>
        {monthly && <th scope="col">Monthly change</th>}
        <th scope="col">Mean price per m²</th></tr></thead>
      <tbody>{items.map((item, index) => <tr key={`${item[by]}-${index}`}>
        <th scope="row">{monthly ? saleMonth(item.month) : item.town ?? "Town not recorded"}</th>
        <td>{recorded(item.transactions)}</td><td>{money(item.mean_price)}</td>
        <td>{money(item.median_price)}</td>
        {monthly && <td>{signedPercent(item.median_change_percent)}</td>}
        <td>{money(item.mean_price_per_sqm)}</td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}

function trendMetrics(items, by, total) {
  if (by === "town") {
    const medians = items.map((item) => item.median_price).filter((value) => value != null);
    const busiest = items.reduce((best, item) =>
      !best || item.transactions > best.transactions ? item : best, null);
    return [
      { label: "Recorded sales", value: recorded(total) },
      { label: "Town groups", value: recorded(items.length) },
      { label: "Median price range", value: medians.length
        ? `${money(Math.min(...medians))}–${money(Math.max(...medians))}` : "Not available" },
      { label: "Most recorded sales", value: busiest?.town || "Not available",
        detail: busiest ? `${recorded(busiest.transactions)} sales` : null },
    ];
  }
  const first = items[0];
  const latest = items.at(-1);
  const change = first?.median_price && latest?.median_price
    ? (latest.median_price - first.median_price) / first.median_price * 100 : null;
  return [
    { label: "Recorded sales", value: recorded(total) },
    { label: "Months shown", value: recorded(items.length),
      detail: items.length ? `${saleMonth(first.month)}–${saleMonth(latest.month)}` : null },
    { label: "Latest median", value: latest?.median_price == null ? "Not available" : money(latest.median_price),
      detail: latest ? saleMonth(latest.month) : null },
    { label: "Median change", value: change == null ? "Not available" : signedPercent(change),
      detail: items.length > 1 ? "First to latest month shown" : "More months needed" },
  ];
}

export default function Trends() {
  const [params, setParams] = useSearchParams();
  const by = params.get("by") || "month";
  const filterParams = new URLSearchParams();
  for (const name of TREND_FILTERS) {
    if (params.has(name)) filterParams.set(name, params.get(name));
  }
  const filters = filterParams.toString();
  const trendParams = new URLSearchParams(filterParams);
  if (params.has("by")) trendParams.set("by", params.get("by"));
  const query = trendParams.toString();
  const [options, setOptions] = useState({ kind: "loading" });
  const [result, setResult] = useState({ kind: "loading" });
  const [optionsRetry, setOptionsRetry] = useState(0);
  const [resultRetry, setResultRetry] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    document.title = "Resale trends · HDBMS";
    return () => { document.title = "Explore past HDB sales · HDBMS"; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getJson("/api/filter-options", controller.signal)
      .then((data) => { if (!controller.signal.aborted) setOptions({ kind: "ready", data }); })
      .catch(() => { if (!controller.signal.aborted) setOptions({ kind: "error" }); });
    return () => controller.abort();
  }, [optionsRetry]);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ kind: "loading" });
    getJson(`/api/trends?${query}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ kind: "ready", data }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ kind: "error", error }); });
    return () => controller.abort();
  }, [query, resultRetry]);

  function applyFilters(next) {
    if (by === "town") next.set("by", "town");
    setParams(next);
    setFiltersOpen(false);
  }
  function setGrouping(nextBy) {
    const next = new URLSearchParams(filters);
    if (nextBy === "town") next.set("by", "town");
    setParams(next);
  }
  function clearFilters() {
    const next = new URLSearchParams();
    if (by === "town") next.set("by", "town");
    setParams(next);
  }
  const invalid = result.error?.status === 400 || result.error?.status === 422;
  const items = result.kind === "ready" ? result.data.items : [];
  const total = items.reduce((sum, item) => sum + item.transactions, 0);
  const activeFilters = TREND_FILTERS.filter((name) => params.has(name)).length;

  return <div className="page-wrap">
    <header className="page-intro"><div>
      <h1>Explore resale trends</h1>
    </div></header>
    <div className="trends-layout">
      <aside className="filter-panel panel" aria-label="Trends filters">
        {options.kind === "loading" && <p role="status">Loading filters…</p>}
        {options.kind === "error" && <div role="alert"><p>Filters are unavailable.</p>
          <button type="button" onClick={() => setOptionsRetry((n) => n + 1)}>Try again</button></div>}
        {options.kind === "ready" && <>
          <FilterToggle open={filtersOpen} count={activeFilters} controls="trends-filters"
            onToggle={() => setFiltersOpen((open) => !open)} />
          <div id="trends-filters" className={filtersOpen ? "" : "mobile-filters-collapsed"}>
            <TransactionFilters key={filters} params={filterParams}
              options={options.data} onApply={applyFilters} onClear={clearFilters} />
          </div>
        </>}
      </aside>
      <div className="trends-content">
        <div className="trend-controls panel"><div><p className="eyebrow">Group records by</p>
          <div className="explore-view-switch" role="group" aria-label="Trend grouping">
            <button type="button" aria-pressed={by === "month"} onClick={() => setGrouping("month")}>Month</button>
            <button type="button" aria-pressed={by === "town"} onClick={() => setGrouping("town")}>Town</button>
          </div></div>
        </div>
        {result.kind === "ready" && items.length > 0 && <MetricStrip label="Trend summary"
          items={trendMetrics(items, by, total)} />}
        {result.kind === "loading" && <div className="feedback" role="status">Loading historical analysis…</div>}
        {result.kind === "error" && <div className="feedback" role="alert">
          <h2>{invalid ? "Check your filters" : "Trends are unavailable"}</h2>
          <p>{invalid ? result.error.message : "We could not load the analysis. Try again shortly."}</p>
          <button type="button" onClick={() => setResultRetry((n) => n + 1)}>Try again</button>
        </div>}
        {result.kind === "ready" && items.length === 0 && <div className="feedback empty-state">
          <h2>No transactions match these filters</h2><p>Try a wider date range or clear a filter.</p>
          {activeFilters > 0 && <button type="button" onClick={clearFilters}>Clear filters</button>}
        </div>}
        {result.kind === "ready" && items.length > 0 && <>
          <TrendsChart items={items} by={by} />
          <TrendsTable items={items} by={by} />
          <p className="section-help trend-caution">These summaries describe recorded sales and do not establish what caused a price change.</p>
        </>}
      </div>
    </div>
  </div>;
}
