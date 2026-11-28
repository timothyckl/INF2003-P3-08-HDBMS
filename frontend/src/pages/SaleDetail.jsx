import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Info } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loading, Problem } from "@/components/states";
import { cn } from "@/lib/utils";
import { getJson } from "../api";
import { address, displayName, formatRadius, leaseLeft, money, recorded, saleMonth } from "../format";
import { MARKERS } from "../mapMarkers";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import AccessibilityTable from "@/components/AccessibilityTable";

// The map library is large, so the mini map loads after the rest of the page.
const MiniMap = lazy(() => import("./MapCanvas").then((module) => ({ default: module.MiniMap })));

const MAX_ID = 9223372036854775807n;
const RELATED_PAGE_SIZE = 5;
const HISTORY_SIZE = 200;
const RADII = [100, 500, 1000, 2000, 5000];
const AMENITY_TYPES = [
  ["schools", "Schools", "School", "schools"],
  ["mrt_exits", "MRT exits", "MRT exit", "mrt_exits"],
  ["mrt_stations", "MRT stations", null, "mrt_exits"],
  ["hawker_centres", "Hawker centres", "Hawker centre", "hawker_centres"],
];
const PROPERTY_FLAGS = [
  ["Residential", "residential"], ["Commercial", "commercial"],
  ["Market or hawker centre", "market_hawker"], ["Miscellaneous", "miscellaneous"],
  ["Multi-storey car park", "multistorey_carpark"], ["Precinct pavilion", "precinct_pavilion"],
];

function returnPath(value) {
  return value === "/" || value === "/compare" || value?.startsWith("/?") ? value : "/";
}

function Fact({ label, value }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-sm">{value}</dd></div>;
}

function Facts({ children }) {
  return <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">{children}</dl>;
}

function SectionError({ title, retry }) {
  return (
    <div className="rounded-lg border border-dashed p-4 text-sm" role="alert">
      <strong className="font-medium">{title}</strong>
      <p className="text-muted-foreground">The sale details are still available.</p>
      <Button type="button" variant="outline" size="sm" className="mt-3" onClick={retry}>Try again</Button>
    </div>
  );
}

function MarkerDot({ kind }) {
  return <span className="inline-block size-2 shrink-0 rounded-full"
    style={{ background: MARKERS[kind].color }} aria-hidden="true" />;
}

function remainingLease(months) {
  return months == null ? "Not recorded" : `${leaseLeft(months)} (${recorded(months)} months)`;
}

const DWELLING_NAMES = {
  "1room": "1-room", "2room": "2-room", "3room": "3-room", "4room": "4-room", "5room": "5-room",
  exec: "Executive", multigen: "Multi-generation", studio_apartment: "Studio apartment", other_room: "Other room",
};
const MIX_COLOURS = ["#2563eb", "#93c5fd", "#1e40af", "#60a5fa", "#bfdbfe", "#3b82f6", "#1d4ed8"];

// The block's dwelling units by flat type and tenure, as one bar.
function UnitMix({ mix }) {
  if (!mix?.length) return null;
  const total = mix.reduce((sum, item) => sum + item.unit_count, 0);
  const label = (item) => `${DWELLING_NAMES[item.dwelling_type] || item.dwelling_type} ${item.tenure}`;
  return <div className="mt-5 border-t pt-4">
    <p className="mb-2 text-xs font-medium">Unit mix</p>
    <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img"
      aria-label={mix.map((item) => `${label(item)}: ${recorded(item.unit_count)}`).join(", ")}>
      {mix.map((item, index) => <span key={label(item)} style={{
        width: `${(item.unit_count / total) * 100}%`, background: MIX_COLOURS[index % MIX_COLOURS.length],
      }} />)}
    </div>
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">{mix.map((item, index) => <li key={label(item)}
      className="flex items-center gap-1.5">
      <span className="size-2 rounded-full" style={{ background: MIX_COLOURS[index % MIX_COLOURS.length] }} aria-hidden="true" />
      {label(item)} · {recorded(item.unit_count)}
    </li>)}</ul>
  </div>;
}

function monthIndex(value) {
  const [year, month] = value.split("-").map(Number);
  return year * 12 + month;
}

const compactPrice = new Intl.NumberFormat("en-SG", { notation: "compact", maximumSignificantDigits: 3 });

// Every recorded sale at the block as a point; the viewed sale is labelled.
function BlockPriceChart({ sales, currentId }) {
  const points = sales.filter((item) => item.registration_month && item.resale_price != null)
    .sort((a, b) => monthIndex(a.registration_month) - monthIndex(b.registration_month) || a.resale_id - b.resale_id);
  if (points.length < 2) return null;
  const width = 666;
  const height = 130;
  const [left, right, top, bottom] = [52, 12, 10, 24];
  const months = points.map((item) => monthIndex(item.registration_month));
  const prices = points.map((item) => Number(item.resale_price));
  const [firstMonth, lastMonth] = [Math.min(...months), Math.max(...months)];
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  const x = (month) => left + ((month - firstMonth) / Math.max(1, lastMonth - firstMonth)) * (width - left - right);
  const y = (price) => height - bottom - ((price - low) / Math.max(1, high - low)) * (height - top - bottom);
  const firstYear = Math.floor((firstMonth - 1) / 12);
  const lastYear = Math.floor((lastMonth - 1) / 12);
  const step = Math.max(1, Math.ceil((lastYear - firstYear) / 5));
  const years = [];
  for (let year = firstYear; year <= lastYear; year += step) years.push(year);
  return <figure className="mb-4">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" className="text-[11px]"
      aria-label={`Recorded prices at this block from ${money(low)} to ${money(high)}`}>
      {[high, (low + high) / 2, low].map((price) => <g key={price}>
        <line className="stroke-border" x1={left} x2={width - right} y1={y(price)} y2={y(price)} />
        <text x={left - 8} y={y(price) + 4} textAnchor="end" className="fill-muted-foreground">S${compactPrice.format(price)}</text>
      </g>)}
      {years.map((year) => <text key={year} x={x(year * 12 + 1)} y={height - 4} textAnchor="middle"
        className="fill-muted-foreground">{year}</text>)}
      {points.map((item, index) => {
        const current = item.resale_id === currentId;
        return <g key={item.resale_id}>
          <circle cx={x(months[index])} cy={y(prices[index])} r={current ? 4.5 : 3.5}
            className={current ? "fill-foreground" : "fill-chart-2"}>
            <title>{saleMonth(item.registration_month)} · {money(item.resale_price)}</title>
          </circle>
          {current && <text x={x(months[index]) + 8} y={y(prices[index]) - 6} className="fill-foreground font-medium">This sale</text>}
        </g>;
      })}
    </svg>
  </figure>;
}

function AmenityCard({ type, data }) {
  const [key, title, kind, marker] = type;
  const summary = data.summary[key];
  const rows = kind === null ? data.stations : data.amenities.filter((item) => item.kind === kind);
  const available = summary.status !== "unavailable";
  return (
    <section className="border-t pt-3 text-sm first:border-t-0 first:pt-0" aria-label={title}>
      <div className="flex items-start gap-2">
        <span className="mt-1.5 flex"><MarkerDot kind={marker} /></span>
        <div className="flex-1">
          <h3 className="font-medium">{title}</h3>
          {available && <p className="text-xs text-muted-foreground">{key === "mrt_stations" ? "Nearest recorded exit" : "Nearest"}: {summary.nearest_distance_metres === null
            ? "None within radius" : recorded(Math.round(summary.nearest_distance_metres), " m")}</p>}
        </div>
        <Badge variant="secondary">{available ? `${recorded(summary.count)} within ${formatRadius(data.radius_m)}` : "Unavailable"}</Badge>
      </div>
      {summary.status === "partial" && <p className="mt-1 ml-4 text-xs text-warning">Partial data. The count may be incomplete.</p>}
      {rows.length > 0 && available && (
        <ul className="mt-1.5 ml-4" aria-label={`Closest ${Math.min(rows.length, 3)} recorded places`}>
          {rows.slice(0, 3).map((item) => (
            <li key={item.identifier ?? item.name} className="flex justify-between gap-3 py-1">
              <span>{displayName(item.name)}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{recorded(Math.round(item.distance_metres), " m")}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// The single nearest school, MRT exit and hawker centre within the radius.
function NearestPlaces({ data }) {
  const kinds = [["MRT exit", "mrt_exits"], ["School", "schools"], ["Hawker centre", "hawker_centres"]];
  return <Card className="gap-4 py-5">
    <CardHeader className="px-5">
      <CardTitle className="card-title">Nearest places</CardTitle>
      <CardDescription>Straight-line distance</CardDescription>
    </CardHeader>
    <CardContent className="px-5">
      <ul className="grid">
        {kinds.map(([kind, marker]) => {
          const nearest = data.amenities.filter((item) => item.kind === kind)
            .sort((a, b) => a.distance_metres - b.distance_metres)[0];
          return <li key={kind} className="flex items-center gap-2.5 border-t py-3 text-sm first:border-t-0 first:pt-0 last:pb-0">
            <MarkerDot kind={marker} />
            <div className="min-w-0 flex-1"><p className="font-medium">{kind}</p>
              <p className="truncate text-xs text-muted-foreground">{nearest ? displayName(nearest.name) : "None within radius"}</p></div>
            <span className="shrink-0 font-medium">{nearest ? recorded(Math.round(nearest.distance_metres), " m") : "Not available"}</span>
          </li>;
        })}
      </ul>
    </CardContent>
  </Card>;
}

function Nearby({ data, radius, blockId }) {
  return (
    <div className="grid gap-4">
      {data.location === null && <p className="text-sm text-warning">Block coordinates are unavailable. Nearby results cannot be calculated.</p>}
      {data.notices?.map((notice) => <p className="text-sm text-warning" key={notice}>{notice}</p>)}
      {data.location && <div className="relative">
        <Suspense fallback={<div className="h-56 rounded-lg bg-muted" aria-hidden="true" />}>
          <MiniMap location={data.location} amenities={data.amenities} radius={radius}
            label={`Map of this block and the amenities within ${formatRadius(radius)}`} />
        </Suspense>
        <Button asChild size="xs" variant="outline" className="absolute right-2 bottom-2 bg-background">
          <Link to={`/?view=map&map_block=${blockId}`}>Open in map</Link></Button>
      </div>}
      <div className="grid gap-3">
        {AMENITY_TYPES.map((type) => <AmenityCard key={type[0]} type={type} data={data} />)}
      </div>
      <AccessibilityTable data={data.accessibility} />
      <p className="flex gap-1.5 border-t pt-3 text-xs text-muted-foreground">
        <Info className="size-3.5 shrink-0" aria-hidden="true" />
        Distances are geographical, not walking distances or travel times.</p>
    </div>
  );
}

export default function SaleDetail() {
  const { saleId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState({ kind: "loading" });
  const [nearby, setNearby] = useState({ kind: "loading" });
  const [related, setRelated] = useState({ kind: "loading" });
  const [history, setHistory] = useState({ kind: "loading" });
  const [radius, setRadius] = useState(1000);
  const [relatedPage, setRelatedPage] = useState(1);
  const [detailRetry, setDetailRetry] = useState(0);
  const [nearbyRetry, setNearbyRetry] = useState(0);
  const [relatedRetry, setRelatedRetry] = useState(0);
  const headingRef = useRef(null);
  // The top bar shows "Explore / address"; look for its slot again on each render.
  const [crumb, setCrumb] = useState(null);
  const [mobileBack, setMobileBack] = useState(null);
  useEffect(() => {
    const slot = document.getElementById("crumb-current");
    if (slot !== crumb) setCrumb(slot);
    const back = document.getElementById("mobile-back");
    if (back !== mobileBack) setMobileBack(back);
  });
  const from = returnPath(params.get("from"));
  const valid = /^\d+$/.test(saleId || "") && BigInt(saleId) > 0n && BigInt(saleId) <= MAX_ID;

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    setDetail({ kind: "loading" });
    getJson(`/api/transactions/${saleId}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setDetail({ kind: "ready", data, id: saleId }); })
      .catch((error) => { if (!controller.signal.aborted) setDetail({ kind: "error", error }); });
    return () => controller.abort();
  }, [saleId, valid, detailRetry]);

  const detailReady = detail.kind === "ready" && detail.id === saleId;
  const blockId = detailReady ? detail.data.block.block_id : null;

  useEffect(() => {
    document.title = detailReady
      ? `${address(detail.data.block)} · Past Sale · HDBMS`
      : "Past Sale Details · HDBMS";
    if (detailReady) headingRef.current?.focus({ preventScroll: true });
  }, [detailReady, detail.data]);

  useEffect(() => {
    if (blockId == null) return;
    const controller = new AbortController();
    setNearby({ kind: "loading" });
    getJson(`/api/blocks/${blockId}/nearby?radius_m=${radius}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setNearby({ kind: "ready", data }); })
      .catch((error) => { if (!controller.signal.aborted) setNearby({ kind: "error", error }); });
    return () => controller.abort();
  }, [blockId, radius, nearbyRetry]);

  useEffect(() => {
    if (blockId == null) return;
    const controller = new AbortController();
    setRelated({ kind: "loading" });
    getJson(`/api/blocks/${blockId}/sales?scope=all&page=${relatedPage}&page_size=${RELATED_PAGE_SIZE}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setRelated({ kind: "ready", data }); })
      .catch((error) => { if (!controller.signal.aborted) setRelated({ kind: "error", error }); });
    return () => controller.abort();
  }, [blockId, relatedPage, relatedRetry]);

  useEffect(() => {
    if (blockId == null) return;
    const controller = new AbortController();
    setHistory({ kind: "loading" });
    getJson(`/api/blocks/${blockId}/sales?scope=all&page=1&page_size=${HISTORY_SIZE}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setHistory({ kind: "ready", data }); })
      .catch(() => { if (!controller.signal.aborted) setHistory({ kind: "error" }); });
    return () => controller.abort();
  }, [blockId, relatedRetry]);

  function backToResults(event) {
    event.preventDefault();
    navigate(from, { state: from === "/compare" ? null : { restoreScroll: true } });
  }

  const relatedPages = related.kind === "ready" ? Math.ceil(related.data.total / RELATED_PAGE_SIZE) : 1;

  const sale = detailReady ? detail.data.sale : null;
  const section = "gap-4 py-5";
  const backLink = (className) => <Button asChild variant="ghost" size="sm" className={className}>
    <Link to={from} onClick={backToResults}>
      <ChevronLeft aria-hidden="true" />{from === "/compare" ? "Back to comparison" : "Back to results"}
    </Link>
  </Button>;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 md:px-8 md:py-8">
      {mobileBack ? createPortal(backLink("-ml-2"), mobileBack) : backLink("-ml-2")}
      {!valid && <Problem className="mt-6" headingLevel={1} title="Invalid sale ID">Use a valid past sale link.</Problem>}
      {valid && (detail.kind === "loading" || (detail.kind === "ready" && !detailReady)) && <Loading className="mt-6">Loading past sale…</Loading>}
      {valid && detail.kind === "error" && (
        <Problem className="mt-6" headingLevel={1}
          title={detail.error.status === 404 ? "Past sale not found" : "Sale details are unavailable"}
          actions={detail.error.status !== 404 && <Button type="button" variant="outline" onClick={() => setDetailRetry((n) => n + 1)}>Try again</Button>}>
          {detail.error.status === 404 ? "This historical transaction was not found." : "Try again shortly."}
        </Problem>
      )}
      {valid && detailReady && <>
        {crumb && createPortal(address(detail.data.block), crumb)}
        <header className="mt-6 flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <Badge variant="secondary">Past sale</Badge>
            <h1 className="page-title mt-3 outline-none" tabIndex={-1} ref={headingRef}>{address(detail.data.block)}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {detail.data.block.town || "Town not recorded"} · {saleMonth(sale.registration_month)}
              {sale.flat_type ? ` · ${sale.flat_type}` : ""}</p>
          </div>
          <p className="grid sm:text-right"><span className="text-xs text-muted-foreground">Resale price</span>
            <strong className="price text-3xl">{money(sale.resale_price)}</strong>
            <small className="text-xs text-muted-foreground">{money(sale.price_per_sqm)} per m²</small></p>
        </header>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid min-w-0 content-start gap-6 max-lg:contents">
            <Card className={section} aria-labelledby="sale-facts-heading" role="region">
              <CardHeader className="px-5"><CardTitle id="sale-facts-heading" className="card-title" role="heading" aria-level={2}>
                Sale and block details</CardTitle></CardHeader>
              <CardContent className="px-5">
                <Facts>
                  <Fact label="Sale month" value={saleMonth(sale.registration_month)} />
                  <Fact label="Flat type" value={sale.flat_type || "Not recorded"} />
                  <Fact label="Floor area" value={recorded(sale.floor_area_sqm, " m²")} />
                  <Fact label="Storey range" value={sale.storey_lower == null || sale.storey_upper == null
                    ? "Not recorded" : `${recorded(sale.storey_lower)}–${recorded(sale.storey_upper)}`} />
                  <Fact label="Price per m²" value={money(sale.price_per_sqm)} />
                  <Fact label="Flat model" value={sale.flat_model || "Not recorded"} />
                  <Fact label="Remaining lease" value={remainingLease(sale.remaining_lease_months)} />
                  <Fact label="Lease commenced" value={sale.lease_commence_year ?? "Not recorded"} />
                  <Fact label="Block number" value={detail.data.block.blk_no || "Not recorded"} />
                  <Fact label="Street" value={detail.data.block.street_name || "Not recorded"} />
                  <Fact label="Town" value={detail.data.block.town || "Not recorded"} />
                </Facts>
              </CardContent>
            </Card>

            <Card className={section} aria-labelledby="property-heading" role="region">
              <CardHeader className="px-5"><CardTitle id="property-heading" className="card-title" role="heading" aria-level={2}>
                Property information</CardTitle></CardHeader>
              <CardContent className="px-5">
                {detail.data.property === null
                  ? <p className="text-sm text-muted-foreground">Property information is not recorded for this block.</p> : <>
                    <Facts>
                      <Fact label="Year completed" value={detail.data.property.year_completed ?? "Not recorded"} />
                      <Fact label="Maximum floor" value={recorded(detail.data.property.max_floor_lvl)} />
                      <Fact label="Total dwelling units" value={recorded(detail.data.property.total_dwelling_units)} />
                    </Facts>
                    <div className="mt-5 border-t pt-4" role="group" aria-label="Block uses">
                      <Facts>
                        {PROPERTY_FLAGS.map(([label, key]) => {
                          const value = detail.data.property[key];
                          return <Fact key={key} label={label} value={value == null ? "Not recorded" : value ? "Yes" : "No"} />;
                        })}
                      </Facts>
                    </div>
                    <UnitMix mix={detail.data.property.dwelling_mix} />
                  </>}
              </CardContent>
            </Card>

            <Card className={section} aria-labelledby="related-heading" role="region">
              <CardHeader className="px-5">
                <CardTitle id="related-heading" className="card-title" role="heading" aria-level={2}>Recorded sales at this block</CardTitle>
                {related.kind === "ready" && related.data.total > 0 && (
                  <CardDescription>{recorded(related.data.total)} recorded past sales, including this one</CardDescription>
                )}
              </CardHeader>
              <CardContent className="px-5">
                {blockId == null ? <p className="text-sm text-muted-foreground">Block information is unavailable.</p> : related.kind === "loading"
                  ? <p role="status" className="text-sm text-muted-foreground">Loading other past sales…</p>
                  : related.kind === "error" ? <SectionError title="Other sales are unavailable" retry={() => setRelatedRetry((n) => n + 1)} />
                    : related.data.total === 0 ? <p className="text-sm text-muted-foreground">No recorded sales at this block.</p> : <>
                      {history.kind === "ready" && <BlockPriceChart sales={history.data.items} currentId={Number(saleId)} />}
                      <Table>
                        <TableHeader><TableRow>
                          <TableHead className="text-xs text-muted-foreground">Month</TableHead>
                          <TableHead className="text-xs text-muted-foreground max-md:hidden">Flat type</TableHead>
                          <TableHead className="text-xs text-muted-foreground max-md:hidden">Storey</TableHead>
                          <TableHead className="text-xs text-muted-foreground max-md:hidden">Floor area</TableHead>
                          <TableHead className="text-right text-xs text-muted-foreground">Price</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>{related.data.items.map((item) => {
                          const current = item.resale_id === Number(saleId);
                          const storey = item.storey_lower == null || item.storey_upper == null ? "Not recorded"
                            : `${String(item.storey_lower).padStart(2, "0")}–${String(item.storey_upper).padStart(2, "0")}`;
                          return <TableRow key={item.resale_id} className={cn(current && "bg-brand-soft hover:bg-brand-soft")}>
                            <TableCell className="py-2.5">{current ? saleMonth(item.registration_month)
                              : <Link className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                                to={`/sales/${item.resale_id}?${new URLSearchParams({ from })}`}
                                aria-label={`${saleMonth(item.registration_month)} · ${item.flat_type || "Flat type not recorded"} · ${money(item.resale_price)}`}>
                                {saleMonth(item.registration_month)}</Link>}
                              {current && <Badge variant="brand" className="ml-2 md:hidden">This sale</Badge>}
                              <span className="block text-xs text-muted-foreground md:hidden">{item.flat_type || "Not recorded"} · Storey {storey}</span></TableCell>
                            <TableCell className="max-md:hidden">{current ? <Badge variant="brand">This sale</Badge> : item.flat_type || "Not recorded"}</TableCell>
                            <TableCell className="max-md:hidden">{storey}</TableCell>
                            <TableCell className="max-md:hidden">{recorded(item.floor_area_sqm, " m²")}</TableCell>
                            <TableCell className="text-right">{money(item.resale_price)}</TableCell>
                          </TableRow>;
                        })}</TableBody>
                      </Table>
                      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>Page {relatedPage} of {relatedPages}</span>
                        <div className="flex gap-2">
                          <Button type="button" variant="outline" disabled={relatedPage <= 1}
                            onClick={() => setRelatedPage(relatedPage - 1)}>Previous</Button>
                          <Button type="button" variant="outline" disabled={relatedPage >= relatedPages}
                            onClick={() => setRelatedPage(relatedPage + 1)}>Next</Button>
                        </div>
                      </div>
                    </>}
              </CardContent>
            </Card>
          </div>

          <div className="grid content-start gap-6 max-lg:contents">
            {nearby.kind === "ready" && <div className="max-lg:-order-1"><NearestPlaces data={nearby.data} /></div>}
            <Card className={section} aria-labelledby="nearby-heading" role="region">
              <CardHeader className="flex items-start justify-between gap-3 px-5">
                <div>
                  <CardTitle id="nearby-heading" className="card-title" role="heading" aria-level={2}>Nearby amenities</CardTitle>
                  <CardDescription className="mt-1.5">Straight-line distances within {formatRadius(radius)}</CardDescription>
                </div>
                <NativeSelect value={radius} aria-label="Nearby radius" className="w-24"
                  onChange={(event) => setRadius(Number(event.target.value))}>
                  {RADII.map((value) => <NativeSelectOption key={value} value={value}>{formatRadius(value)}</NativeSelectOption>)}
                </NativeSelect>
              </CardHeader>
              <CardContent className="px-5">
                {blockId == null ? <p className="text-sm text-muted-foreground">Block information is unavailable.</p> : nearby.kind === "loading"
                  ? <p role="status" className="text-sm text-muted-foreground">Loading nearby amenities…</p>
                  : nearby.kind === "error" ? <SectionError title="Nearby amenities are unavailable" retry={() => setNearbyRetry((n) => n + 1)} />
                    : <Nearby data={nearby.data} radius={radius} blockId={blockId} />}
              </CardContent>
            </Card>
          </div>
        </div>
      </>}
    </div>
  );
}
