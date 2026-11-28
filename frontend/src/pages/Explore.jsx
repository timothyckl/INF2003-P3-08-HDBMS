import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check, ChevronLeft, ChevronRight, CircleAlert, Info, LayoutGrid, List, Map as MapIcon, Plus, Rows3, X,
} from "lucide-react";
import { Link, useLocation, useNavigationType, useSearchParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { ON_PILL, SlidingGroup } from "@/components/sliding-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loading, Nothing, Problem } from "@/components/states";
import { cn } from "@/lib/utils";
import { getJson } from "../api";
import { address, displayName, formatRadius, leaseLeft, money, recorded, saleMonth } from "../format";
import { useSelection } from "../selection";
import SaleSearch, { withKeywords } from "../SaleSearch";
import TransactionFilters, { FILTER_NAMES, FilterSheet, FilterToggle } from "../TransactionFilters";
import { useIsMobile } from "@/hooks/use-mobile";
import ExploreMap from "./ExploreMap";
import { slideViews } from "../slide";

// The first size is the default; the API serves at most 200 a page.
const PAGE_SIZES = [20, 50, 80, 120, 150];
const SORTS = [
  ["", "Newest first"],
  ["oldest", "Oldest first"],
  ["price_high", "Highest price first"],
  ["price_low", "Lowest price first"],
  ["best_match", "Best match"],
];
const PRIORITIES = [
  ["", "Balanced"],
  ["price", "Lower prices"],
  ["mrt", "MRT access"],
  ["amenities", "Schools and food"],
];
const MATCH_PARTS = [["price", "Price"], ["lease", "Lease"], ["mrt", "MRT"], ["school", "School"], ["hawker", "Hawker"]];
// URL settings that change the view but not which sales match.
const VIEW_PARAMS = ["view", "map_scope", "map_block", "map_place", "layout"];

const numberFormat = new Intl.NumberFormat("en-SG", { maximumFractionDigits: 2 });

// A block's score relative to the other matching blocks; hover shows each part.
function MatchScore({ sale }) {
  if (sale.match_score == null) {
    return <Badge variant="outline" className="text-muted-foreground"
      title="This block has too few matching sales or no confirmed location to score.">
      <Info aria-hidden="true" />No score</Badge>;
  }
  const parts = MATCH_PARTS.filter(([name]) => sale.match_components?.[name] != null)
    .map(([name, label]) => `${label} ${sale.match_components[name]}`).join(" · ");
  return <Badge variant="brand" title={parts}>
    <span className="font-semibold">{sale.match_score.toFixed(1)}</span> · relative match</Badge>;
}

const distance = (value) => value == null ? "Not available"
  : value < 1000 ? `${Math.round(value)} m` : `${(value / 1000).toFixed(1)} km`;

// The five best-scoring blocks for these filters in one row, each with its score parts shown.
// Wide screens fit all five; narrower ones scroll the row sideways.
function TopBlocks({ blocks, params }) {
  return <section aria-labelledby="top-blocks-title" className="mt-6">
    <div className="flex items-center justify-between">
      <h3 id="top-blocks-title" className="text-lg font-semibold">Top matching blocks</h3>
      {blocks.length > 1 && <span className="text-xs text-muted-foreground 2xl:hidden">Swipe for more →</span>}
    </div>
    <ol className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 2xl:grid 2xl:grid-cols-5 2xl:overflow-visible 2xl:pb-0">
      {blocks.map((block, index) => {
        // One block on its own has nothing to be scored against, so its sales list cheapest first.
        const sales = new URLSearchParams(params);
        for (const name of ["page", "priority"]) sales.delete(name);
        sales.set("sort", "price_low");
        sales.set("q", address(block));
        const facts = [
          ["Median price/m²", money(block.median_price_per_sqm)],
          ["Median lease", block.median_remaining_lease_months == null ? null
            : leaseLeft(Math.round(block.median_remaining_lease_months))],
          ["Nearest MRT", distance(block.distance_mrt_metres)],
          ["Nearest school", distance(block.distance_school_metres)],
          ["Nearest hawker", distance(block.distance_hawker_metres)],
        ];
        return <li key={block.block_id} className="w-56 shrink-0 snap-start 2xl:w-auto">
          <Card className="lift h-full gap-0 p-3.5">
            <article aria-label={`Top block ${index + 1}: ${address(block)}`} className="flex h-full flex-col">
              <p className="text-xs text-muted-foreground">#{index + 1} · {displayName(block.town)}</p>
              <h3 className="mt-1 text-base leading-tight font-semibold">{address(block)}</h3>
              <p className="text-xs text-muted-foreground">{numberFormat.format(block.transactions)} matching sales</p>
              <div className="mt-2"><MatchScore sale={{ match_score: block.score, match_components: block.components }} /></div>
              <dl className="mt-3 grid gap-1 border-t pt-3 text-xs">
                {facts.map(([label, value]) => <div key={label} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground whitespace-nowrap">{label}</dt><dd className="text-right whitespace-nowrap">{value || "Not recorded"}</dd></div>)}
              </dl>
              <ul className="mt-3 grid gap-1.5 border-t pt-3" aria-label="Score parts">
                {MATCH_PARTS.map(([name, label]) => {
                  const value = block.components[name];
                  return <li key={name} className="grid grid-cols-[3rem_1fr_1.75rem] items-center gap-2 text-xs">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      <span className="block h-full rounded-full bg-brand" style={{ width: `${value || 0}%` }} /></span>
                    <span className="text-right tabular-nums">{value == null ? "–" : Math.round(value)}</span>
                  </li>;
                })}
              </ul>
              <div className="mt-auto pt-3"><Button asChild variant="outline" size="sm" className="w-full">
                <Link to={`/?${sales}`}>View this block’s sales</Link></Button></div>
            </article>
          </Card>
        </li>;
      })}
    </ol>
  </section>;
}

function SaleCard({ sale, returnTo, onOpen, scored }) {
  const { ids } = useSelection();
  const selected = ids.includes(sale.resale_id);
  const detailParams = new URLSearchParams({ from: returnTo });
  const detailPath = `/sales/${sale.resale_id}?${detailParams}`;
  const lease = leaseLeft(sale.remaining_lease_months);
  const storeys = sale.storey_lower != null && sale.storey_upper != null;
  return (
    <li className="flex">
      <Card className={cn("sale-card lift w-full gap-0 p-5", selected && "border-brand ring-1 ring-brand")}>
        <article aria-label={`Past sale ${sale.resale_id}`} className="flex h-full flex-col">
          <p className={cn("text-sm font-medium", selected && "text-brand-foreground")}>
            {saleMonth(sale.registration_month)}</p>
          <h3 className="card-title mt-4 text-2xl">
            <Link to={detailPath} onClick={onOpen}
              className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
              {address(sale)}
            </Link>
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">{sale.town || "Town not recorded"}</p>
          <strong className="price mt-4 block text-2xl">{money(sale.resale_price)}</strong>
          <p className="text-sm text-muted-foreground"><span>{money(sale.price_per_sqm)}</span> per m²</p>
          {scored && <div className="mt-3"><MatchScore sale={sale} /></div>}
          <Separator className="my-4 data-[orientation=horizontal]:h-0.5" />
          <dl className="grid grid-cols-3 gap-2 text-base">
            <div><dt className="text-xs text-muted-foreground">Flat type</dt>
              <dd className="mt-1 font-medium">{sale.flat_type || "Not recorded"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Floor area</dt>
              <dd className="mt-1 font-medium">{recorded(sale.floor_area_sqm, " m²")}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Lease left</dt>
              <dd className="mt-1 font-medium">{lease || "Not recorded"}</dd></div>
          </dl>
          {sale.property_information_available === false && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-warning">
              <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Block property details are not recorded.</span>
            </p>
          )}
          <div className="mt-auto space-y-3 pt-5">
            {(sale.flat_model || storeys) && (
              <div className="flex flex-wrap gap-1.5" aria-label="Sale attributes">
                {sale.flat_model && <Badge variant="secondary">{sale.flat_model}</Badge>}
                {storeys && <Badge variant="secondary">Storey {sale.storey_lower}–{sale.storey_upper}</Badge>}
              </div>
            )}
            <CompareToggle sale={sale} className="w-full" />
          </div>
        </article>
      </Card>
    </li>
  );
}

export function CompareToggle({ sale, className, size = "default" }) {
  const { ids, full, add, remove } = useSelection();
  const selected = ids.includes(sale.resale_id);
  const label = { address: address(sale), month: saleMonth(sale.registration_month) };
  return <Button type="button" variant={selected ? "secondary" : "outline"} size={size}
    className={className} aria-pressed={selected} disabled={!selected && full}
    aria-label={selected ? "Remove from comparison" : "Add to comparison"}
    title={!selected && full ? "Four sales are selected. Remove one to add another." : undefined}
    onClick={() => selected ? remove(sale.resale_id) : add(sale.resale_id, label)}>
    {selected ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
    {selected ? "Added to comparison" : "Add to comparison"}
  </Button>;
}

function SaleTable({ items, returnTo, onOpen, scored }) {
  const detailParams = new URLSearchParams({ from: returnTo });
  return <Card className="gap-0 overflow-hidden p-0"><Table>
    <TableHeader><TableRow>
      <TableHead scope="col" className="pl-4">Sale month</TableHead><TableHead scope="col">Address</TableHead>
      <TableHead scope="col">Flat type</TableHead><TableHead scope="col">Floor area</TableHead>
      <TableHead scope="col" className="text-right">Resale price</TableHead>
      <TableHead scope="col" className="text-right">Price per m²</TableHead>
      {scored && <TableHead scope="col">Match</TableHead>}
      <TableHead scope="col"><span className="sr-only">Comparison</span></TableHead>
    </TableRow></TableHeader>
    <TableBody>{items.map((sale) => <TableRow key={sale.resale_id}>
      <TableCell className="pl-4">{saleMonth(sale.registration_month)}</TableCell>
      <TableCell className="font-medium"><Link className="hover:underline"
        to={`/sales/${sale.resale_id}?${detailParams}`} onClick={onOpen}>{address(sale)}</Link>
        <small className="block text-xs font-normal text-muted-foreground">{sale.town || "Town not recorded"}</small></TableCell>
      <TableCell>{sale.flat_type || "Not recorded"}</TableCell>
      <TableCell>{recorded(sale.floor_area_sqm, " m²")}</TableCell>
      <TableCell className="text-right font-medium">{money(sale.resale_price)}</TableCell>
      <TableCell className="text-right">{money(sale.price_per_sqm)}</TableCell>
      {scored && <TableCell><MatchScore sale={sale} /></TableCell>}
      <TableCell className="pr-4 text-right"><CompareToggle sale={sale} size="sm" /></TableCell>
    </TableRow>)}</TableBody>
  </Table></Card>;
}

function MatchedPlace({ place, nearestFirst }) {
  return (
    <p className="results-place flex items-start gap-2 text-sm text-muted-foreground">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>Sales within {formatRadius(place.radius_metres)} of <strong className="font-medium text-foreground">
        {displayName(place.name)}</strong> ({place.kind})
        {place.kind === "MRT station" ? ", measured to its nearest exit" : ""}
        {nearestFirst ? ", nearest first" : ""}. Distances are geographical, not walking distances.</span>
    </p>
  );
}

// Page numbers to show: the first, the last and the pages around the current one.
function pageItems(page, pages) {
  const wanted = new Set([1, pages, page - 1, page, page + 1]);
  const items = [];
  for (const number of [...wanted].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)) {
    if (items.length && number - items.at(-1) > 1) items.push(null);
    items.push(number);
  }
  return items;
}

function Pagination({ data, onPage }) {
  const pages = Math.max(1, Math.ceil(data.total / data.page_size));
  const first = data.page <= 1;
  const last = data.page >= pages;

  return (
    <nav className="mt-6 flex flex-wrap items-center justify-center gap-1" aria-label="Results pages">
      <Button variant="ghost" type="button" aria-label="Previous page" disabled={first}
        onClick={() => onPage(data.page - 1)}><ChevronLeft aria-hidden="true" />Previous</Button>
      {pageItems(data.page, pages).map((number, index) => number === null
        ? <span key={`gap-${index}`} className="px-2 text-sm text-muted-foreground" aria-hidden="true">…</span>
        : <Button key={number} type="button" size="icon" className="hidden sm:inline-flex"
          variant={number === data.page ? "outline" : "ghost"}
          aria-label={`Page ${number}`} aria-current={number === data.page ? "page" : undefined}
          onClick={() => onPage(number)}>{numberFormat.format(number)}</Button>)}
      <span className="px-2 text-sm text-muted-foreground sm:hidden">
        Page {numberFormat.format(data.page)} of {numberFormat.format(pages)}</span>
      <Button variant="ghost" type="button" aria-label="Next page" disabled={last}
        onClick={() => onPage(data.page + 1)}>Next<ChevronRight aria-hidden="true" /></Button>
    </nav>
  );
}

export default function Explore() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const [params, setParams] = useSearchParams();
  const searchQuery = new URLSearchParams(params);
  for (const name of VIEW_PARAMS) searchQuery.delete(name);
  const apiQuery = searchQuery.toString();
  // The price chart shows every price band for the other filters.
  const bandQuery = new URLSearchParams(searchQuery);
  for (const name of ["price_min", "price_max", "page", "page_size", "sort"]) bandQuery.delete(name);
  const priceQuery = bandQuery.toString();
  const layout = params.get("layout") === "table" ? "table" : "cards";
  const sort = params.get("sort") || "";
  const priority = params.get("priority") || "";
  const pageSize = PAGE_SIZES.find((size) => String(size) === params.get("page_size")) || PAGE_SIZES[0];
  const mapFilters = new URLSearchParams();
  for (const name of FILTER_NAMES) {
    if (params.has(name)) mapFilters.set(name, params.get(name));
  }
  const view = params.get("view") === "map" ? "map" : "list";
  const mapScope = params.get("map_scope") === "all" ? "all" : "matching";
  const [options, setOptions] = useState({ kind: "loading" });
  const [results, setResults] = useState({ kind: "loading" });
  const [optionsRetry, setOptionsRetry] = useState(0);
  const [resultsRetry, setResultsRetry] = useState(0);
  const [places, setPlaces] = useState([]);
  const [priceBands, setPriceBands] = useState(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Kept between searches so the Best match option does not flicker while loading.
  const [bestMatchAvailable, setBestMatchAvailable] = useState(false);
  const resultsRef = useRef(null);
  const viewAreaRef = useRef(null);
  const resultsHeadingRef = useRef(null);
  const filterControlsRef = useRef(null);
  const isMobile = useIsMobile();
  const returnTo = location.pathname + location.search;
  const restorePosition = location.state?.restoreScroll === true || navigationType === "POP";

  useEffect(() => {
    document.title = "Explore Past HDB Sales · HDBMS";
  }, []);

  useEffect(() => {
    if (results.kind !== "ready" || !restorePosition) return;
    try {
      const saved = sessionStorage.getItem(`hdbms:explore-scroll:${returnTo}`);
      if (saved !== null) window.scrollTo(0, Number(saved));
    } catch {
      // The search URL still restores when session storage is unavailable.
    }
  }, [results.kind, restorePosition, returnTo]);

  function rememberPosition() {
    try {
      sessionStorage.setItem(`hdbms:explore-scroll:${returnTo}`, String(window.scrollY));
    } catch {
      // Browser history still preserves the search URL when storage is disabled.
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setOptions({ kind: "loading" });
    getJson("/api/filter-options", controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setOptions({ kind: "ready", data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setOptions({ kind: "error", error });
      });
    return () => controller.abort();
  }, [optionsRetry]);

  useEffect(() => {
    const controller = new AbortController();
    getJson("/api/insights/places", controller.signal)
      .then((data) => { if (!controller.signal.aborted) setPlaces(data.items); })
      .catch(() => { if (!controller.signal.aborted) setPlaces([]); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getJson(`/api/price-distribution?${priceQuery}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setPriceBands(data); })
      .catch(() => { if (!controller.signal.aborted) setPriceBands(null); });
    return () => controller.abort();
  }, [priceQuery]);

  useEffect(() => {
    const controller = new AbortController();
    setResults({ kind: "loading" });
    const apiParams = new URLSearchParams(apiQuery);
    apiParams.set("page_size", String(pageSize));
    getJson(`/api/transactions?${apiParams}`, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setResults({ kind: "ready", data });
        setBestMatchAvailable(data.best_match_available === true);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResults({ kind: "error", error });
      });
    return () => controller.abort();
  }, [apiQuery, pageSize, resultsRetry]);

  function focusResults() {
    resultsHeadingRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  // Keep the chosen view, sort and layout when the filters change.
  function keepSettings(next) {
    if (view === "map") next.set("view", "map");
    if (mapScope === "all") next.set("map_scope", "all");
    for (const name of ["sort", "priority", "layout", "page_size"]) if (params.has(name)) next.set(name, params.get(name));
  }

  function applyFilters(next) {
    keepSettings(next);
    setParams(next);
    setFiltersOpen(false);
    window.setTimeout(focusResults, 0);
  }

  function search(keywords) {
    setParams(withKeywords(params, keywords));
    window.setTimeout(focusResults, 0);
  }

  function clearFilters() {
    const next = new URLSearchParams();
    keepSettings(next);
    setParams(next);
    setFiltersOpen(false);
  }

  const closeFilters = useCallback(() => setFiltersOpen(false), []);

  function openFilters() {
    setFiltersOpen(true);
    window.setTimeout(() => {
      filterControlsRef.current?.querySelector("select")?.focus();
    }, 0);
  }

  function changePage(page) {
    const next = new URLSearchParams(params);
    if (page === 1) next.delete("page");
    else next.set("page", String(page));
    setParams(next);
    focusResults();
  }

  function setParam(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name === "sort" || name === "priority" || name === "page_size") next.delete("page");
    // Priorities only weight Best match.
    if (name === "sort" && value !== "best_match") next.delete("priority");
    setParams(next);
  }

  // The map comes in from the right as the results leave to the left, and back again.
  function changeView(nextView) {
    if (nextView === view) return;
    const apply = () => {
      const next = new URLSearchParams(params);
      if (nextView === "map") next.set("view", "map");
      else next.delete("view");
      if (nextView === "map") setFiltersOpen(false);
      setParams(next);
    };
    slideViews(viewAreaRef.current, nextView === "map", apply);
  }

  function changeMapScope(nextScope) {
    const next = new URLSearchParams(params);
    if (nextScope === "all") next.set("map_scope", "all");
    else next.delete("map_scope");
    next.delete("map_block");
    next.delete("map_place");
    setParams(next);
  }

  // The map's selection lives in the address, so it survives switching to
  // Results and back: a block by id, or a place as "kind:label".
  function selectMapLocation(location) {
    const next = new URLSearchParams(params);
    next.delete("map_block");
    next.delete("map_place");
    if (location?.block != null) next.set("map_block", String(location.block));
    if (location?.place) next.set("map_place", location.place);
    setParams(next, { replace: true });
  }

  const error = results.error;
  const invalid = error?.status === 400 || error?.status === 422;
  const activeFilters = FILTER_NAMES.filter((name) => params.has(name)).length;
  // Best match scores blocks only when the filters leave few enough of them.
  const wantsBestMatch = sort === "best_match";
  const scored = wantsBestMatch && results.kind === "ready" && results.data.best_match_available === true;
  const bestMatchBlocked = wantsBestMatch && results.kind === "ready" && !scored;
  const availableOptions = options.kind === "ready" ? options.data : undefined;
  const exampleTown = availableOptions?.town?.find((town) => town === "ANG MO KIO")
    || availableOptions?.town?.find(Boolean);
  const exampleFlat = availableOptions?.flat_type?.find((type) => type === "4 ROOM")
    || availableOptions?.flat_type?.find(Boolean);
  const validPlaces = places.filter((place) => typeof place?.name === "string" && place.name);
  const examplePlace = validPlaces.find((place) => place.kind === "MRT station") || validPlaces[0];
  const searchExamples = [
    exampleTown && { label: displayName(exampleTown), query: exampleTown },
    exampleFlat && { label: displayName(exampleFlat), query: exampleFlat },
    examplePlace && { label: displayName(examplePlace.name), query: examplePlace.name },
  ].filter(Boolean);

  const showing = results.kind === "ready" && view === "list" && results.data.items.length > 0;
  // Phones show List and Map beside the Filters button; wider screens beside the sort.
  const viewToggle = <SlidingGroup value={view} className="flex rounded-md bg-muted p-[3px]"
    pillClassName="bg-background shadow-sm" role="group" aria-label="Explore view">
    <Button type="button" size="sm" variant="ghost" aria-pressed={view === "list"}
      className={cn("h-8 md:h-7", view === "list" ? ON_PILL : "text-muted-foreground")}
      onClick={() => changeView("list")}><List aria-hidden="true" />Results</Button>
    <Button type="button" size="sm" variant="ghost" aria-pressed={view === "map"}
      className={cn("h-8 md:h-7", view === "map" ? ON_PILL : "text-muted-foreground")}
      onClick={() => changeView("map")}><MapIcon aria-hidden="true" />Map</Button>
  </SlidingGroup>;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 md:px-8 md:py-10">
      {/* On phones the map takes the page: the title and search box step aside. */}
      <h1 className={cn("page-title", view === "map" && "max-md:sr-only")}>Past HDB Sales</h1>
      <section className={cn("mt-6", view === "map" && "max-md:hidden")} aria-label="Search">
        <SaleSearch value={params.get("q") || ""} onSearch={search}
          options={availableOptions} places={places} examples={searchExamples} />
      </section>

      <section className={cn("mt-6", view === "map" && "max-md:mt-0")} aria-label="Search filters">
        {options.kind === "loading" && <p role="status" className="text-sm text-muted-foreground">Loading filter choices…</p>}
        {options.kind === "error" && (
          <Problem title="Filter choices are unavailable." actions={<>
            <Button type="button" variant="outline" onClick={() => setOptionsRetry((n) => n + 1)}>Retry</Button>
            <Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button>
          </>}>Try again to load the available towns and flat types.</Problem>
        )}
        {options.kind === "ready" && (
          <>
            <div className="flex gap-2 md:hidden">
              <FilterToggle open={filtersOpen} count={activeFilters} controls="explore-filters" className="flex-1"
                onToggle={filtersOpen ? () => setFiltersOpen(false) : openFilters} />
              {isMobile && viewToggle}
            </div>
            <FilterSheet id="explore-filters" open={filtersOpen} onClose={closeFilters} sheetRef={filterControlsRef}
              onClear={activeFilters > 0 ? clearFilters : undefined}>
              <TransactionFilters key={apiQuery} params={params} options={options.data} layout="bar"
                onApply={applyFilters} onClear={clearFilters} priceBands={priceBands} />
            </FilterSheet>
          </>
        )}
      </section>

      <section className="mt-8 scroll-mt-20" aria-label="Historical sale results" ref={resultsRef}>
        {/* Phones show the sorts first, each half the width, with the count under them. */}
        <div className="flex flex-col-reverse gap-3 md:flex-row md:flex-wrap md:items-end md:justify-between">
          <div>
            <h2 className="section-title outline-none max-md:sr-only" tabIndex={-1} ref={resultsHeadingRef}>
              {view === "map" ? "Map locations" : "Search results"}</h2>
            {results.kind === "ready" && (
              <p className="mt-1 text-sm text-muted-foreground max-md:mt-0" aria-live="polite">
                {showing && <>Showing {numberFormat.format((results.data.page - 1) * results.data.page_size + 1)}–
                  {numberFormat.format((results.data.page - 1) * results.data.page_size + results.data.items.length)} of </>}
                {numberFormat.format(results.data.total)} past sales
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 empty:hidden md:flex-wrap">
            {view === "list" && <>
              <label className="flex min-w-0 flex-1 items-center gap-2 md:flex-none">
                <span className="sr-only">Sort by</span>
                <NativeSelect value={sort} aria-label="Sort by" className="w-full md:w-auto" wrapperClassName="w-full md:w-fit"
                  onChange={(event) => setParam("sort", event.target.value)}>
                  {SORTS.map(([value, label]) => {
                    const unavailable = value === "best_match" && !bestMatchAvailable;
                    return <NativeSelectOption key={value} value={value} disabled={unavailable}>
                      Sort: {value === "" && params.get("q") ? "Search match, then newest" : label}
                      {unavailable ? " – narrow your filters" : ""}</NativeSelectOption>;
                  })}
                </NativeSelect>
              </label>
              {wantsBestMatch && <label className="flex min-w-0 flex-1 items-center gap-2 md:flex-none">
                <span className="sr-only">Priorities</span>
                <NativeSelect value={priority} aria-label="Priorities" className="w-full md:w-auto" wrapperClassName="w-full md:w-fit"
                  disabled={!bestMatchAvailable} onChange={(event) => setParam("priority", event.target.value)}>
                  {PRIORITIES.map(([value, label]) => <NativeSelectOption key={value} value={value}>
                    Priorities: {label}</NativeSelectOption>)}
                </NativeSelect>
              </label>}
              <label className="flex min-w-0 flex-1 items-center gap-2 md:flex-none">
                <span className="sr-only">Sales per page</span>
                <NativeSelect value={String(pageSize)} aria-label="Sales per page" className="w-full md:w-auto"
                  wrapperClassName="w-full md:w-fit"
                  onChange={(event) => setParam("page_size", event.target.value === String(PAGE_SIZES[0]) ? "" : event.target.value)}>
                  {PAGE_SIZES.map((size) => <NativeSelectOption key={size} value={String(size)}>
                    Show {size}</NativeSelectOption>)}
                </NativeSelect>
              </label>
              <SlidingGroup value={layout} className="hidden rounded-md bg-muted p-[3px] md:flex"
                pillClassName="bg-background shadow-sm" role="group" aria-label="Result layout">
                <Button type="button" size="icon-sm" variant="ghost"
                  className={cn("size-7", layout === "cards" ? ON_PILL : "text-muted-foreground")}
                  aria-pressed={layout === "cards"} aria-label="Cards" title="Cards"
                  onClick={() => setParam("layout", "")}><LayoutGrid aria-hidden="true" /></Button>
                <Button type="button" size="icon-sm" variant="ghost"
                  className={cn("size-7", layout === "table" ? ON_PILL : "text-muted-foreground")}
                  aria-pressed={layout === "table"} aria-label="Table" title="Table"
                  onClick={() => setParam("layout", "table")}><Rows3 aria-hidden="true" /></Button>
              </SlidingGroup>
            </>}
            {!isMobile && viewToggle}
          </div>
        </div>

        <div className="slide-view" ref={viewAreaRef}>
        {results.kind === "ready" && results.data.place && (
          <div className="mt-4"><MatchedPlace place={results.data.place} nearestFirst={view === "list"} /></div>
        )}

        {view === "list" && scored && (
          <p className="mt-4 flex items-center gap-1.5 text-sm text-muted-foreground">
            <Info className="size-4 shrink-0" aria-hidden="true" />Not a price prediction.</p>
        )}
        {view === "list" && scored && results.data.top_blocks?.length > 0 && <>
          <TopBlocks blocks={results.data.top_blocks} params={params} />
          <Separator className="mt-6" />
        </>}
        {view === "list" && bestMatchBlocked && (
          <p role="status" className="mt-4 flex items-start gap-1.5 text-sm text-muted-foreground">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Best match needs narrower filters, so these are newest first. Add a town, flat type, date or price filter.</p>
        )}

        <div className="mt-5">
          {view === "map" && <ExploreMap filters={mapFilters.toString()} scope={mapScope}
            setScope={changeMapScope} selectedBlockId={params.get("map_block")} selectedPlace={params.get("map_place")}
            onSelectLocation={selectMapLocation} returnTo={returnTo} onOpen={rememberPosition} />}

          {view === "list" && results.kind === "loading" && <Loading>Loading past sales…</Loading>}
          {view === "list" && results.kind === "error" && (
            <Problem title={invalid ? "Check your filters" : "Search is unavailable"}
              actions={<Button type="button" variant="outline" onClick={() => setResultsRetry((n) => n + 1)}>Retry search</Button>}>
              {invalid ? error.message : "We could not load past sales. Try again shortly."}
            </Problem>
          )}
          {view === "list" && results.kind === "ready" && results.data.items.length === 0 && (
            results.data.total === 0
              ? <Nothing title="No past sales found"
                actions={<Button type="button" variant="outline" onClick={clearFilters}>Clear filters</Button>}>
                Try a wider price range, different dates, or fewer filters.</Nothing>
              : <Nothing title="No sales on this page"
                actions={<Button type="button" variant="outline" onClick={() => changePage(1)}>Go to page 1</Button>}>
                This page is beyond the matching results.</Nothing>
          )}
          {showing && (
            <>
              {layout === "table"
                ? <SaleTable items={results.data.items} returnTo={returnTo} onOpen={rememberPosition} scored={scored} />
                : <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {results.data.items.map((sale) => <SaleCard key={sale.resale_id} scored={scored}
                    sale={sale} returnTo={returnTo} onOpen={rememberPosition} />)}
                </ol>}
              <Pagination data={results.data} onPage={changePage} />
            </>
          )}
        </div>
        </div>
      </section>
    </div>
  );
}
