import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Info } from "lucide-react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loading, Nothing, Problem } from "@/components/states";
import { ON_PILL, SlidingGroup } from "@/components/sliding-group";
import { cn } from "@/lib/utils";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line,
  ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getJson } from "../api";
import { money, recorded, saleMonth } from "../format";
import { AXIS, TOOLTIP } from "../chartStyle";
import { slideViews } from "../slide";
import MetricStrip from "../MetricStrip";
import TransactionFilters, { FILTER_NAMES, FilterSheet, FilterToggle } from "../TransactionFilters";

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

// The measure a grouping can show: towns have no paired mean and median line.
const measureFor = (metric, by) => (by === "town" && metric === "prices" ? "median_price" : metric);

function LegendKey({ color, children }) {
  return <span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full" style={{ background: color }} />{children}</span>;
}

function TrendsChart({ items, by, metric }) {
  const activeMetric = measureFor(metric, by);
  const [key, label, unit] = METRICS.find(([name]) => name === activeMetric);
  const category = by === "month" ? "month" : "town";
  const chartItems = by === "month" ? chartMonths(items) : items;
  // Month charts mark each January, or every month when the range is short.
  const yearTicks = chartItems.length > 24
    ? chartItems.filter((item) => item.month?.endsWith("-01")).map((item) => item.month) : undefined;
  const chartHeight = by === "town" ? Math.max(360, items.length * 34) : 340;
  const formatValue = (value) => unit === "sales" ? recorded(value) : money(value);
  const axisValue = (value) => unit === "sales" ? recorded(value) : `S$${recorded(value)}`;

  return <Card className="gap-4 py-5" role="region" aria-label="Historical resale chart">
    <CardHeader className="px-5">
      <CardTitle className="card-title" role="heading" aria-level={2}>{by === "month" ? "Prices over time" : "Compare towns"}</CardTitle>
      <CardDescription>{label} ({unit}) by {by === "month" ? "sale month" : "town"}. Hover a point for its value{by === "month"
        ? "; months without sales appear as gaps." : "."}</CardDescription>
      {key === "prices" && <CardAction className="flex gap-4 text-xs font-medium" aria-hidden="true">
        <LegendKey color="var(--chart-1)">Median price</LegendKey><LegendKey color="var(--chart-2)">Mean price</LegendKey>
      </CardAction>}
    </CardHeader>
    <CardContent className={cn("px-3", by === "town" && "max-h-[32rem] overflow-y-auto")}>
      <div style={{ height: chartHeight }}>
        <ResponsiveContainer width="100%" height="100%">
          {by === "month" ? <ComposedChart data={chartItems} margin={{ top: 12, right: 25, bottom: 8, left: 20 }} accessibilityLayer>
            <defs><linearGradient id="median-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.14} />
              <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
            </linearGradient></defs>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey={category} ticks={yearTicks} interval={yearTicks ? 0 : "preserveStartEnd"}
              tickFormatter={(value) => (yearTicks ? value.slice(0, 4) : saleMonth(value))}
              tick={AXIS} stroke="var(--border)" tickLine={false} />
            <YAxis width={76} tickFormatter={axisValue} tick={AXIS} stroke="var(--border)"
              domain={unit === "sales" ? [0, "auto"] : ["auto", "auto"]} />
            <Tooltip labelFormatter={saleMonth} formatter={(value, name) => [formatValue(value), name]} {...TOOLTIP} />
            {key === "prices" ? <>
              <Area dataKey="median_price" type="monotone" fill="url(#median-fill)" stroke="none"
                isAnimationActive={false} connectNulls={false} legendType="none" tooltipType="none" />
              <Line dataKey="median_price" name="Median price" type="monotone" stroke="var(--chart-1)" strokeWidth={2}
                dot={items.length <= 18} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />
              <Line dataKey="mean_price" name="Mean price" type="monotone" stroke="var(--chart-2)" strokeWidth={2}
                dot={items.length <= 18} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />
            </> : <Line dataKey={key} name={label} type="monotone" stroke="var(--chart-1)" strokeWidth={2}
              dot={items.length <= 18} activeDot={{ r: 5 }} isAnimationActive={false} connectNulls={false} />}
          </ComposedChart> : <BarChart data={items} layout="vertical" margin={{ top: 8, right: 36, bottom: 8, left: 12 }} accessibilityLayer>
            <CartesianGrid stroke="var(--border)" horizontal={false} />
            <XAxis type="number" tickFormatter={axisValue} tick={AXIS} stroke="var(--border)" />
            <YAxis dataKey={category} type="category" width={145} tick={AXIS} stroke="var(--border)"
              tickFormatter={(value) => value ?? "Town not recorded"} />
            <Tooltip formatter={(value) => [formatValue(value), label]} cursor={{ fill: "var(--muted)" }} {...TOOLTIP} />
            <Bar dataKey={key} name={label} fill="var(--chart-1)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
          </BarChart>}
        </ResponsiveContainer>
      </div>
    </CardContent>
    {by === "town" && <p className="px-5 text-xs text-muted-foreground">Scroll within the chart to see every town.</p>}
  </Card>;
}

const signedPercent = (value) => (value == null ? "–" : `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`);
const PREVIEW_ROWS = 6;
// How far back the monthly table reaches, counted back from the latest month.
const TABLE_PERIODS = [["6", "Last 6 months"], ["12", "Last year"], ["30", "Last 2.5 years"],
  ["60", "Last 5 years"], ["all", "All months"]];

// "2025-08" and 12 give "2024-09": the first month inside the last 12 months.
function monthsBack(month, count) {
  const [year, number] = month.split("-").map(Number);
  const index = year * 12 + (number - 1) - (count - 1);
  return `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, "0")}`;
}

function TrendsTable({ items, by }) {
  const [all, setAll] = useState(false);
  const [period, setPeriod] = useState(String(PREVIEW_ROWS));
  const monthly = by === "month";
  const noun = monthly ? "months" : "towns";
  // Months read newest first; towns keep the order the analysis returns.
  const ordered = monthly ? [...items].reverse() : items;
  const from = monthly && period !== "all" && ordered[0]?.month ? monthsBack(ordered[0].month, Number(period)) : null;
  const rows = monthly
    ? ordered.filter((item) => !from || item.month >= from)
    : all ? ordered : ordered.slice(0, PREVIEW_ROWS);
  const more = items.length > PREVIEW_ROWS;
  const partial = rows.length < items.length;
  return <Card className="gap-4 py-5" role="region" aria-label="Historical resale figures">
    <CardHeader className="px-5">
      <CardTitle className="card-title" role="heading" aria-level={2}>Exact figures</CardTitle>
      <CardDescription>Mean is the average price. Median is the middle price when sales are ordered by price.</CardDescription>
      {monthly && more && <CardAction>
        <NativeSelect value={period} aria-label="Months shown" aria-controls="trend-table"
          onChange={(event) => setPeriod(event.target.value)}>
          {TABLE_PERIODS.map(([value, label]) => <NativeSelectOption value={value} key={value}>
            {value === "all" ? `All ${recorded(items.length)} months` : label}</NativeSelectOption>)}
        </NativeSelect>
      </CardAction>}
      {!monthly && more && <CardAction>
        <Button variant="outline" size="sm" type="button" aria-expanded={all} aria-controls="trend-table"
          onClick={() => setAll(!all)}>{all ? `Show the first ${PREVIEW_ROWS}` : `Show all ${recorded(items.length)} ${noun}`}</Button>
      </CardAction>}
    </CardHeader>
    <CardContent className="px-5" id="trend-table">
      <div className={cn("overflow-auto", rows.length > 12 && "max-h-[28rem]")}>
        <Table>
          <TableHeader className="sticky top-0 bg-muted/50"><TableRow>
            <TableHead scope="col" className="text-xs text-muted-foreground">{monthly ? "Sale month" : "Town"}</TableHead>
            <TableHead scope="col" className="text-right text-xs text-muted-foreground">Sales</TableHead>
            <TableHead scope="col" className="text-right text-xs text-muted-foreground">Mean price</TableHead>
            <TableHead scope="col" className="text-right text-xs text-muted-foreground">Median price</TableHead>
            <TableHead scope="col" className="text-right text-xs text-muted-foreground">Mean price per m²</TableHead>
          </TableRow></TableHeader>
          <TableBody>{rows.map((item, index) => <TableRow key={`${item[by]}-${index}`}>
            <TableHead scope="row" className="py-3 font-medium text-foreground">
              {monthly ? saleMonth(item.month) : item.town ?? "Town not recorded"}</TableHead>
            <TableCell className="text-right">{recorded(item.transactions)}</TableCell>
            <TableCell className="text-right">{money(item.mean_price)}</TableCell>
            <TableCell className="text-right">{money(item.median_price)}</TableCell>
            <TableCell className="text-right">{money(item.mean_price_per_sqm)}</TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div>
      {partial && <p className="mt-3 text-xs text-muted-foreground">
        Showing the {monthly ? "latest" : "first"} {recorded(rows.length)} of {recorded(items.length)} {noun}</p>}
    </CardContent>
  </Card>;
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
  const gaps = chartMonths(items).length - items.length;
  return [
    { label: "Recorded sales", value: recorded(total),
      detail: items.length ? `${saleMonth(first.month)} – ${saleMonth(latest.month)}` : null },
    { label: "Months shown", value: recorded(items.length),
      detail: gaps > 0 ? `${recorded(gaps)} months without sales` : "Every month in range" },
    { label: "Latest median", value: latest?.median_price == null ? "Not available" : money(latest.median_price),
      detail: latest ? saleMonth(latest.month) : null,
      badge: latest?.median_change_percent != null && signedPercent(latest.median_change_percent) },
    { label: "Median change", value: change == null ? "Not available" : signedPercent(change),
      detail: change == null ? "More months needed" : `${money(first.median_price)} → ${money(latest.median_price)}`,
      badge: change != null && <><ArrowUpRight className="size-3" aria-hidden="true" />since {saleMonth(first.month)}</> },
  ];
}

export default function Trends() {
  const viewAreaRef = useRef(null);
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
  const [metric, setMetric] = useState("prices");
  const closeFilters = useCallback(() => setFiltersOpen(false), []);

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
  // Town comes in from the right as Month leaves to the left, and back again.
  function setGrouping(nextBy) {
    if (nextBy === by) return;
    const next = new URLSearchParams(filters);
    if (nextBy === "town") next.set("by", "town");
    slideViews(viewAreaRef.current, nextBy === "town", () => setParams(next));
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

  const groupButton = (value, label) => <Button type="button" size="sm" variant="ghost"
    aria-pressed={by === value} onClick={() => setGrouping(value)}
    className={cn("h-7", by === value ? ON_PILL : "text-muted-foreground")}>
    {label}</Button>;
  return <div className="mx-auto w-full max-w-7xl px-4 py-8 md:px-8 md:py-10">
    <h1 className="page-title">Price trends</h1>
    <section className="mt-6" aria-label="Trends filters">
      {options.kind === "loading" && <p role="status" className="text-sm text-muted-foreground">Loading filters…</p>}
      {options.kind === "error" && <div role="alert" className="flex items-center gap-3 text-sm"><p>Filters are unavailable.</p>
        <Button type="button" variant="outline" size="sm" onClick={() => setOptionsRetry((n) => n + 1)}>Try again</Button></div>}
      {options.kind === "ready" && <>
        <FilterToggle open={filtersOpen} count={activeFilters} controls="trends-filters"
          onToggle={() => setFiltersOpen((open) => !open)} />
        <FilterSheet id="trends-filters" open={filtersOpen} onClose={closeFilters}
          onClear={activeFilters > 0 ? clearFilters : undefined}>
          <TransactionFilters key={filters} params={filterParams} layout="bar"
            options={options.data} onApply={applyFilters} onClear={clearFilters} />
        </FilterSheet>
      </>}
    </section>
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="text-xs text-muted-foreground">Group by</span>
        <SlidingGroup value={by} className="flex rounded-md bg-muted p-[3px]" pillClassName="bg-background shadow-sm"
          role="group" aria-label="Trend grouping">
          {groupButton("month", "Month")}{groupButton("town", "Town")}
        </SlidingGroup>
      </div>
      <NativeSelect value={measureFor(metric, by)} aria-label="Measure" onChange={(event) => setMetric(event.target.value)}>
        {METRICS.filter(([name]) => by === "month" || name !== "prices")
          .map(([name, title]) => <NativeSelectOption value={name} key={name}>Measure: {title}</NativeSelectOption>)}
      </NativeSelect>
    </div>
    <div className="slide-view mt-6 grid grid-cols-1 gap-6" ref={viewAreaRef}>
      {result.kind === "ready" && items.length > 0 && <MetricStrip label="Trend summary"
        items={trendMetrics(items, by, total)} />}
      {result.kind === "loading" && <Loading>Loading historical analysis…</Loading>}
      {result.kind === "error" && <Problem headingLevel={2} title={invalid ? "Check your filters" : "Trends are unavailable"}
        actions={<Button type="button" variant="outline" onClick={() => setResultRetry((n) => n + 1)}>Try again</Button>}>
        {invalid ? result.error.message : "We could not load the analysis. Try again shortly."}
      </Problem>}
      {result.kind === "ready" && items.length === 0 && <Nothing headingLevel={2} title="No transactions match these filters"
        actions={activeFilters > 0 && <Button type="button" variant="outline" onClick={clearFilters}>Clear filters</Button>}>
        Try a wider date range or clear a filter.</Nothing>}
      {result.kind === "ready" && items.length > 0 && <>
        <TrendsChart items={items} by={by} metric={metric} />
        <TrendsTable items={items} by={by} />
        <p className="flex gap-1.5 text-xs text-muted-foreground"><Info className="size-3.5 shrink-0" aria-hidden="true" />
          These summaries describe recorded sales and do not establish what caused a price change.</p>
      </>}
    </div>
  </div>;
}
