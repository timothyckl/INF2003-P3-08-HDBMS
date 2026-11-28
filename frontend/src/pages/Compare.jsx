import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, CircleAlert, Info, Plus, X } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Loading, Nothing, Problem } from "@/components/states";
import { Collapse } from "@/components/collapse";
import AccessibilityTable from "@/components/AccessibilityTable";
import { cn } from "@/lib/utils";
import { getJson } from "../api";
import { address, formatRadius, money, recorded, saleMonth } from "../format";
import { useSelection } from "../selection";

const LIMIT = 4;
const FEATURES = [
  ["Residential", "residential"],
  ["Commercial", "commercial"],
  ["Market or hawker centre", "market_hawker"],
  ["Miscellaneous", "miscellaneous"],
  ["Multi-storey car park", "multistorey_carpark"],
  ["Precinct pavilion", "precinct_pavilion"],
];
const AMENITIES = [
  ["Schools", "schools"],
  ["MRT exits", "mrt_exits"],
  ["MRT stations", "mrt_stations"],
  ["Hawker centres", "hawker_centres"],
];
const signed = (value, text) => `${value >= 0 ? "+" : "−"}${text(Math.abs(value))}`;
const metres = (value) => `${recorded(Math.round(value))} m`;
const nearest = (key) => (item) => item.proximity.summary[key].nearest_distance_metres;
// A value's difference from the reference (the first sale), read like a share price: an arrow and the
// percentage, green when it is the better direction for this measure (lower
// prices and distances, more space and lease) and red when worse.
function Change({ measure, value, reference, className }) {
  const difference = value - reference;
  const text = `${measure.delta(difference)} vs reference`;
  if (difference === 0) return <small className={cn("block text-xs text-muted-foreground", className)}><span>{text}</span></small>;
  const better = measure.best === "min" ? difference < 0 : difference > 0;
  const percent = reference ? Math.abs(difference / reference) * 100 : null;
  const Arrow = difference > 0 ? ArrowUp : ArrowDown;
  return <small className={cn("flex flex-wrap items-center gap-x-1 text-xs", better ? "text-success" : "text-destructive", className)}>
    <Arrow className="size-3 shrink-0" aria-hidden="true" />
    {percent != null && <span className="font-medium tabular-nums">{percent < 10 ? percent.toFixed(1) : Math.round(percent)}%</span>}
    <span className="ml-1.5 text-muted-foreground">{text}</span>
    <span className="sr-only">({better ? "better" : "worse"})</span>
  </small>;
}

// Each measure in the At a glance table, with the record that earns its label.
const GLANCE = [
  { label: "Resale price", value: (item) => item.sale.resale_price, format: money,
    delta: (value) => signed(value, money), best: "min", badge: "Lowest" },
  { label: "Price per m²", value: (item) => item.sale.price_per_sqm, format: money,
    delta: (value) => signed(value, money), best: "min", badge: "Lowest" },
  { label: "Floor area", value: (item) => item.sale.floor_area_sqm,
    format: (value) => `${recorded(value)} m²`, delta: (value) => signed(value, (v) => `${recorded(v)} m²`),
    best: "max", badge: "Largest" },
  { label: "Remaining lease", value: (item) => item.sale.remaining_lease_months,
    format: (value) => `${recorded(value)} months`,
    delta: (value) => signed(value, (v) => `${recorded(v)} months`), best: "max", badge: "Longest" },
  { label: "Nearest MRT exit", value: nearest("mrt_exits"), format: metres,
    delta: (value) => signed(value, metres), best: "min", badge: "Closest" },
  { label: "Nearest school", value: nearest("schools"), format: metres,
    delta: (value) => signed(value, metres), best: "min", badge: "Closest" },
  { label: "Nearest hawker centre", value: nearest("hawker_centres"), format: metres,
    delta: (value) => signed(value, metres), best: "min", badge: "Closest" },
];

function flag(value) {
  return value === null || value === undefined ? "Not recorded" : value ? "Yes" : "No";
}

function amenityText(entry, radius) {
  if (entry.status === "unavailable") return "Unavailable";
  if (entry.status === "partial") return `${recorded(entry.count)} recorded (partial data)`;
  return `${recorded(entry.count)} · ${entry.nearest_distance_metres == null
    ? `none within ${formatRadius(radius)}` : `nearest ${metres(entry.nearest_distance_metres)}`}`;
}

// Sale 1 is the reference: each other sale shows its difference from it.
function GlanceTable({ items }) {
  const coverage = items.map((item) => item.proximity.school_coordinate_coverage).find((value) => value?.unmapped > 0);
  const notices = items.flatMap((item, index) => (item.proximity.location === null
    ? [`Sale ${index + 1}: block coordinates are unavailable.`]
    : (item.proximity.notices || []).map((notice) => `Sale ${index + 1}: ${notice}`)));
  return <Card className="gap-0 p-5 max-md:border-0 max-md:bg-transparent max-md:p-0 max-md:shadow-none" role="region" aria-label="Selected sale comparison">
    <h2 className="section-title">At a glance</h2>
    <p className="mt-1 text-xs text-muted-foreground">Differences use the first sale as the reference. Labels describe the records only.</p>
    <div className="mt-4 overflow-x-auto max-md:hidden" tabIndex={0}>
      <table className="w-full border-collapse text-sm">
        <thead><tr className="border-b-2">
          <th scope="col" className="w-48 py-2 pr-2 text-left align-top text-base font-semibold text-foreground">Measure</th>
          {items.map((item) => <th scope="col" key={item.sale.resale_id} className="min-w-40 px-2 py-2 text-left align-top font-normal">
            <SaleHeading item={item} />
          </th>)}
        </tr></thead>
        <tbody>
          {GLANCE.map((measure) => {
            const values = items.map(measure.value).map((value) => (value == null ? null : Number(value)));
            const shown = values.filter((value) => value != null);
            const best = items.length > 1 && shown.length > 0 ? Math[measure.best](...shown) : null;
            return <tr key={measure.label} className="border-b-2 align-top last:border-b-0">
              <th scope="row" className="py-3.5 pr-2 text-left text-base font-semibold text-foreground">{measure.label}</th>
              {values.map((value, index) => <td key={index} className="px-2 py-3.5">
                {value == null ? <span className="text-muted-foreground/60">Not recorded</span> : <>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span>{measure.format(value)}</span>
                    {value === best && <Badge variant="brand">{measure.badge}</Badge>}
                  </span>
                  {index === 0 ? <small className="block text-xs text-muted-foreground">Reference</small>
                    : values[0] != null && <Change measure={measure} value={value} reference={values[0]} />}
                </>}
              </td>)}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    <div className="mt-4 grid gap-3 md:hidden">
      {GLANCE.map((measure) => {
        const values = items.map(measure.value).map((value) => (value == null ? null : Number(value)));
        const shown = values.filter((value) => value != null);
        const best = items.length > 1 && shown.length > 0 ? Math[measure.best](...shown) : null;
        return <section key={measure.label} className="rounded-lg border p-3" aria-label={measure.label}>
          <h3 className="text-sm font-semibold text-foreground">{measure.label}</h3>
          <ul className="mt-2 divide-y-[3px]">{items.map((item, index) => <li key={item.sale.resale_id}
            className="flex items-start justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
            <span className="min-w-0"><SaleHeading item={item} compact /></span>
            <span className="text-right">
              <span className="flex items-center justify-end gap-1.5">
                {values[index] != null && values[index] === best && <Badge variant="brand">{measure.badge}</Badge>}
                {values[index] == null ? <span className="text-muted-foreground/60">Not recorded</span> : measure.format(values[index])}</span>
              {values[index] != null && (index === 0 ? <small className="block text-xs text-muted-foreground">Reference</small>
                : values[0] != null && <Change measure={measure} value={values[index]} reference={values[0]} className="justify-end text-right" />)}
            </span>
          </li>)}</ul>
        </section>;
      })}
    </div>
    {(coverage || notices.length > 0) && <div className="mt-3 grid gap-1 border-t pt-3 text-xs text-muted-foreground">
      {coverage && <p className="flex gap-1.5"><Info className="size-3.5 shrink-0" aria-hidden="true" />School coordinates: {recorded(coverage.mapped)} of {recorded(coverage.total)} records available.</p>}
      {notices.map((notice) => <p key={notice} className="flex gap-1.5"><Info className="size-3.5 shrink-0" aria-hidden="true" />{notice}</p>)}
    </div>}
  </Card>;
}

function Facts({ title, rows }) {
  return <div>
    <h4 className="mb-1.5 text-xs font-medium">{title}</h4>
    <dl className="grid gap-1.5 text-sm">
      {rows.map(([label, value]) => <div key={label} className="flex justify-between gap-3">
        <dt className="text-muted-foreground">{label}</dt><dd className="text-right">{value}</dd>
      </div>)}
    </dl>
  </div>;
}

function storeyRange(sale) {
  return sale.storey_lower == null || sale.storey_upper == null ? "Not recorded"
    : `${String(sale.storey_lower).padStart(2, "0")}–${String(sale.storey_upper).padStart(2, "0")}`;
}

// A sale's address in At a glance, with its month and storeys, which tell
// apart two sales from the same block.
function SaleHeading({ item, compact = false }) {
  const { sale } = item;
  const storeys = sale.storey_lower == null || sale.storey_upper == null ? null : `Storey ${storeyRange(sale)}`;
  return <>
    <span className={cn("block truncate font-semibold text-foreground", compact ? "text-sm" : "text-base")}>{address(item.block)}</span>
    <span className="block truncate text-xs text-muted-foreground">
      {[saleMonth(sale.registration_month), storeys].filter(Boolean).join(" · ")}</span>
  </>;
}

// One selected sale: its facts, its block and the amenities around it.
function SaleCard({ item, position, remove, radius }) {
  const { sale, block, property } = item;
  const [moreOpen, setMoreOpen] = useState(false);
  const storeys = storeyRange(sale);
  return <Card className="gap-0 p-4" role="region" aria-label={`Sale ${position} · #${sale.resale_id}`}>
    <div className="flex items-center justify-between gap-2">
      <span className="eyebrow">Sale {position}</span>
      {/* Pulled right so the × lines up with the values below it. */}
      <Button type="button" variant="ghost" size="icon-sm" className="-my-1 -mr-2.5" onClick={() => remove(sale.resale_id)}
        aria-label={`Remove sale #${sale.resale_id} from comparison`}><X className="size-5" aria-hidden="true" /></Button>
    </div>
    <h3 className="mt-2 text-2xl font-semibold">
      <Link className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        to={`/sales/${sale.resale_id}?${new URLSearchParams({ from: "/compare" })}`}>{address(block)}</Link></h3>
    <p className="text-xs text-muted-foreground">{block.town || "Town not recorded"} · {saleMonth(sale.registration_month)}</p>
    <strong className="price mt-3 block text-sm">{money(sale.resale_price)}</strong>
    <Separator className="my-3" />
    <Facts title="Sale facts" rows={[
      ["Flat type", sale.flat_type || "Not recorded"],
      ["Floor area", recorded(sale.floor_area_sqm, " m²")],
      ["Price per m²", money(sale.price_per_sqm)],
      ["Storey range", storeys],
      ["Flat model", sale.flat_model || "Not recorded"],
      ["Remaining lease", sale.remaining_lease_months == null ? "Not recorded" : `${recorded(sale.remaining_lease_months)} months`],
    ]} />
    <Separator className="my-3" />
    <Facts title="Block and property" rows={[
      ["Block ID", `#${recorded(block.block_id)}`],
      ["Year completed", property?.year_completed ?? "Not recorded"],
      ["Maximum floor", recorded(property?.max_floor_lvl)],
      ["Dwelling units", recorded(property?.total_dwelling_units)],
    ]} />
    {property === null ? <p className="mt-2 flex gap-1.5 text-xs text-warning">
      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />Property information is not recorded for this block.</p> : <>
      <Button type="button" variant="ghost" size="xs" className="mt-1.5 -ml-2 w-fit" aria-expanded={moreOpen}
        onClick={() => setMoreOpen(!moreOpen)}>More property details
        <ChevronDown aria-hidden="true" className={cn("transition-transform", moreOpen && "rotate-180")} /></Button>
      <Collapse open={moreOpen} spacing="pt-1"><dl className="grid gap-1.5 text-sm">{FEATURES.map(([label, key]) => <div key={key} className="flex justify-between gap-3">
        <dt className="text-muted-foreground">{label}</dt><dd>{flag(property[key])}</dd></div>)}</dl></Collapse>
    </>}
    <Separator className="my-3" />
    <Facts title={`Nearby amenities · ${formatRadius(radius)}`}
      rows={AMENITIES.map(([label, key]) => [label, amenityText(item.proximity.summary[key], radius)])} />
    {item.proximity.accessibility && <div className="mt-3">
      <AccessibilityTable data={item.proximity.accessibility} />
    </div>}
  </Card>;
}

function AddSaleCard() {
  return <div className="flex min-h-64 flex-col items-center justify-center gap-1 rounded-xl border border-dashed bg-muted/30 p-6 text-center">
    <span className="mb-2 flex size-8 items-center justify-center rounded-full bg-muted"><Plus className="size-4" aria-hidden="true" /></span>
    <strong className="text-sm font-medium">Add another sale</strong>
    <p className="text-xs text-muted-foreground">You can compare up to {LIMIT}.</p>
    <Button asChild variant="outline" size="sm" className="mt-3"><Link to="/">Explore past sales</Link></Button>
  </div>;
}

export default function Compare() {
  const { ids, remove, clear, replace } = useSelection();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [radiusDraft, setRadiusDraft] = useState(1000);
  const [radius, setRadius] = useState(1000);
  const [result, setResult] = useState({ kind: "empty" });
  const [retry, setRetry] = useState(0);
  const idsKey = ids.join(",");

  useEffect(() => {
    document.title = "Compare Past HDB Sales · HDBMS";
  }, []);

  // A shared link (/compare?ids=4,1,2) replaces the current selection once.
  useEffect(() => {
    const shared = params.get("ids");
    if (shared === null) return;
    replace(shared.split(",").map(Number));
    navigate("/compare", { replace: true });
  }, [params]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setRadius(radiusDraft), 300);
    return () => window.clearTimeout(timeout);
  }, [radiusDraft]);

  useEffect(() => {
    if (!idsKey) {
      setResult({ kind: "empty" });
      return;
    }
    const controller = new AbortController();
    setResult({ kind: "loading" });
    getJson(`/api/compare?${new URLSearchParams({ ids: idsKey, radius_m: String(radius) })}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ kind: "ready", data }); })
      .catch(async (error) => {
        if (controller.signal.aborted) return;
        if (error.status !== 404) {
          setResult({ kind: "error", error });
          return;
        }
        const checks = await Promise.all(ids.map(async (id) => {
          try {
            await getJson(`/api/transactions/${id}`, controller.signal);
            return { id, missing: false };
          } catch (saleError) {
            return { id, missing: saleError.status === 404 };
          }
        }));
        if (!controller.signal.aborted) {
          const missing = checks.filter((check) => check.missing).map((check) => check.id);
          setResult(missing.length ? { kind: "missing", ids: missing } : { kind: "error", error });
        }
      });
    return () => controller.abort();
  }, [idsKey, radius, retry]);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 md:px-8 md:py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">Compare</h1>
        {ids.length > 0 && <Button type="button" variant="outline" className="max-md:hidden" onClick={clear}>Clear selection</Button>}
      </header>

      {ids.length === 0 ? (
        <Nothing className="mt-6" headingLevel={2} title="No sales selected yet"
          actions={<Button asChild><Link to="/">Explore past sales</Link></Button>}>
          <p>Build a side-by-side comparison in three quick steps.</p>
          <ol className="mt-4 grid gap-2 text-left sm:grid-cols-3">
            <li className="rounded-lg border p-3"><strong className="block font-medium text-foreground">Search</strong><span>Find recorded sales on Explore.</span></li>
            <li className="rounded-lg border p-3"><strong className="block font-medium text-foreground">Select</strong><span>Add up to four relevant sales.</span></li>
            <li className="rounded-lg border p-3"><strong className="block font-medium text-foreground">Compare</strong><span>Review prices, property facts and nearby amenities.</span></li>
          </ol>
        </Nothing>
      ) : <>
        <Card className="mt-6 flex-row flex-wrap items-center justify-between gap-x-8 gap-y-4 px-5 py-4">
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
            <div>
            <strong className="text-sm font-medium">{ids.length} of 4 past sales selected</strong>
            {ids.length === 1 && <p className="text-xs text-muted-foreground">Add another sale to compare prices and amenities.</p>}
            </div>
            <Button type="button" variant="ghost" size="sm" className="md:hidden" onClick={clear}>Clear</Button>
          </div>
          <label className="grid w-full gap-2 sm:w-56">
            <span className="flex justify-between text-xs font-medium">Nearby radius
              <span className="text-brand-foreground">{formatRadius(radiusDraft)}{radiusDraft !== radius ? " · Updating…" : ""}</span></span>
            <input type="range" min="100" max="5000" step="100" value={radiusDraft} className="range-input"
              style={{ "--fill": `${((radiusDraft - 100) / 4900) * 100}%` }}
              aria-valuetext={formatRadius(radiusDraft)}
              onChange={(event) => setRadiusDraft(Number(event.target.value))} />
          </label>
        </Card>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Info className="size-3.5 shrink-0" aria-hidden="true" />
          Distances are straight-line, not walking routes.</p>

        <div className="mt-6">
          {result.kind === "loading" && <Loading>Loading comparison…</Loading>}
          {result.kind === "error" && <Problem headingLevel={2} title="Comparison is unavailable"
            actions={<Button type="button" variant="outline" onClick={() => setRetry((n) => n + 1)}>Try again</Button>}>
            {result.error.status === 400 ? "The selected sale IDs or radius are invalid." : "We could not load the comparison. Your selection is still saved."}
          </Problem>}
          {result.kind === "missing" && <Problem headingLevel={2} title="A selected sale is no longer available"
            actions={result.ids.map((id) => <Button variant="outline" type="button" key={id}
              onClick={() => remove(id)}>Remove sale #{id}</Button>)}>
            Your selection is unchanged. Remove the unavailable sale to continue.
          </Problem>}
          {result.kind === "ready" && <>
            <GlanceTable items={result.data.items} />
            <div className="mt-6 flex items-center justify-between sm:hidden">
              <h2 className="section-title">Sale details</h2>
              {result.data.items.length > 1 && <span className="text-xs text-muted-foreground">Swipe for more →</span>}
            </div>
            <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:mt-4 sm:grid sm:items-start sm:overflow-visible sm:pb-0 sm:grid-cols-2 xl:grid-cols-4">
              {result.data.items.map((item, index) => <div key={item.sale.resale_id}
                className="w-[85%] shrink-0 snap-start sm:w-auto"><SaleCard item={item}
                position={index + 1} remove={remove} radius={radius} /></div>)}
              {result.data.items.length < LIMIT && <div className="hidden sm:block"><AddSaleCard /></div>}
            </div>
            {result.data.items.length < LIMIT && <Button asChild variant="outline" className="mt-3 w-full sm:hidden">
              <Link to="/">Add another sale from Explore</Link></Button>}
          </>}
        </div>
      </>}
    </div>
  );
}
