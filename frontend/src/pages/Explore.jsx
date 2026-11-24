import { useEffect, useRef, useState } from "react";
import {
  RiAddLine, RiArrowLeftDoubleLine, RiArrowLeftSLine, RiArrowRightDoubleLine, RiArrowRightLine,
  RiArrowRightSLine, RiArrowUpDownLine, RiCheckLine, RiLayoutGridLine, RiListUnordered, RiMapLine,
} from "react-icons/ri";
import { Link, useLocation, useNavigationType, useSearchParams } from "react-router";
import { getJson } from "../api";
import { address, displayName, formatRadius, leaseLeft, money, recorded, saleMonth } from "../format";
import { useSelection } from "../selection";
import SaleSearch, { withKeywords } from "../SaleSearch";
import TransactionFilters, { FILTER_NAMES, FilterToggle } from "../TransactionFilters";
import ExploreMap from "./ExploreMap";

const PAGE_SIZE = 20;
const SORTS = [
  ["", "Newest first"],
  ["oldest", "Oldest first"],
  ["price_high", "Highest price first"],
  ["price_low", "Lowest price first"],
];
// URL settings that change the view but not which sales match.
const VIEW_PARAMS = ["view", "map_scope", "map_block", "layout"];

const numberFormat = new Intl.NumberFormat("en-SG", { maximumFractionDigits: 2 });

function SaleCard({ sale, returnTo, onOpen }) {
  const { ids } = useSelection();
  const selected = ids.includes(sale.resale_id);
  const detailParams = new URLSearchParams({ from: returnTo });
  const detailPath = `/sales/${sale.resale_id}?${detailParams}`;
  const lease = leaseLeft(sale.remaining_lease_months);
  return (
    <li className={selected ? "sale-card selected" : "sale-card"}>
      <article aria-label={`Past sale ${sale.resale_id}`}>
        <div className="sale-card-top">
          <span className="sale-month">{saleMonth(sale.registration_month)}</span>
          <span className="sale-id">Sale #{sale.resale_id}</span>
        </div>
        <div className="sale-card-main">
          <h3>
            <Link className="sale-card-link" to={detailPath} onClick={onOpen}>
              {address(sale)}
            </Link>
          </h3>
          <p><span>{sale.town || "Town not recorded"}</span>
            <span>{sale.block_id == null ? "Block ID not recorded" : `Block #${recorded(sale.block_id)}`}</span>
          </p>
          {(sale.flat_model || lease || (sale.storey_lower != null && sale.storey_upper != null)) && (
            <div className="sale-tags" aria-label="Sale attributes">
              {sale.flat_model && <span>{sale.flat_model}</span>}
              {sale.storey_lower != null && sale.storey_upper != null && (
                <span>Storey {sale.storey_lower}–{sale.storey_upper}</span>
              )}
              {lease && <span>{lease} lease left</span>}
            </div>
          )}
        </div>
        <div className="sale-price">
          <div><span>Resale price</span><strong>{money(sale.resale_price)}</strong></div>
          <div className="sale-price-per"><span>Price per m²</span><strong>{money(sale.price_per_sqm)}</strong></div>
        </div>
        <dl className="sale-facts">
          <div><dt>Flat type</dt><dd>{sale.flat_type || "Not recorded"}</dd></div>
          <div><dt>Floor area</dt><dd>{recorded(sale.floor_area_sqm, " m²")}</dd></div>
          <div><dt>Completed</dt><dd>{sale.year_completed ?? "Not recorded"}</dd></div>
        </dl>
        {sale.property_information_available === false && (
          <p className="sale-notice">Block property details are not recorded.</p>
        )}
        <div className="sale-actions">
          <CompareToggle sale={sale} />
          <Link className="sale-view-link" to={detailPath} onClick={onOpen} tabIndex={-1} aria-hidden="true">
            View sale <RiArrowRightLine />
          </Link>
        </div>
      </article>
    </li>
  );
}

function CompareToggle({ sale }) {
  const { ids, full, add, remove } = useSelection();
  const selected = ids.includes(sale.resale_id);
  const label = { address: address(sale), month: saleMonth(sale.registration_month) };
  return <button type="button" aria-pressed={selected} disabled={!selected && full}
    aria-label={selected ? "Remove from comparison" : "Add to comparison"}
    title={!selected && full ? "Four sales are selected. Remove one to add another." : undefined}
    onClick={() => selected ? remove(sale.resale_id) : add(sale.resale_id, label)}>
    {selected ? <RiCheckLine aria-hidden="true" /> : <RiAddLine aria-hidden="true" />}
    {selected ? "Selected" : "Add to comparison"}
  </button>;
}

function SaleTable({ items, returnTo, onOpen }) {
  const detailParams = new URLSearchParams({ from: returnTo });
  return <div className="sale-table-wrap panel"><table className="sale-table">
    <thead><tr>
      <th scope="col">Sale month</th><th scope="col">Address</th><th scope="col">Flat type</th>
      <th scope="col">Floor area</th><th scope="col">Resale price</th><th scope="col">Price per m²</th>
      <th scope="col"><span className="visually-hidden">Comparison</span></th>
    </tr></thead>
    <tbody>{items.map((sale) => <tr key={sale.resale_id}>
      <td>{saleMonth(sale.registration_month)}</td>
      <th scope="row"><Link className="sale-card-link" to={`/sales/${sale.resale_id}?${detailParams}`}
        onClick={onOpen}>{address(sale)}</Link><small>{sale.town || "Town not recorded"}</small></th>
      <td>{sale.flat_type || "Not recorded"}</td>
      <td>{recorded(sale.floor_area_sqm, " m²")}</td>
      <td><strong>{money(sale.resale_price)}</strong></td>
      <td>{money(sale.price_per_sqm)}</td>
      <td className="sale-actions"><CompareToggle sale={sale} /></td>
    </tr>)}</tbody>
  </table></div>;
}

function MatchedPlace({ place, nearestFirst }) {
  return (
    <p className="section-help results-place">
      Sales within {formatRadius(place.radius_metres)} of <strong>{displayName(place.name)}</strong> ({place.kind})
      {place.kind === "MRT station" ? ", measured to its nearest exit" : ""}
      {nearestFirst ? ", nearest first" : ""}. Distances are geographical, not walking distances.
    </p>
  );
}

function Pagination({ data, onPage }) {
  const pages = Math.max(1, Math.ceil(data.total / data.page_size));

  function jump(event) {
    event.preventDefault();
    const next = Number(new FormData(event.currentTarget).get("page"));
    if (Number.isInteger(next) && next >= 1 && next <= pages) onPage(next);
  }

  // An arrow button that goes to one page, named for screen readers and tooltips.
  const step = (label, Icon, page, disabled) => (
    <button className="page-step" type="button" aria-label={label} title={label}
      onClick={() => onPage(page)} disabled={disabled}>
      <Icon aria-hidden="true" />
    </button>
  );
  const first = data.page <= 1;
  const last = data.page >= pages;

  return (
    <nav className="pagination" aria-label="Results pages">
      {step("First page", RiArrowLeftDoubleLine, 1, first)}
      {step("Previous page", RiArrowLeftSLine, data.page - 1, first)}
      <form onSubmit={jump}>
        <label htmlFor="page-jump">Page</label>
        <input id="page-jump" name="page" type="number" min="1" max={pages}
          defaultValue={data.page} key={data.page} />
        <span>of {numberFormat.format(pages)}</span>
        <button type="submit">Go</button>
      </form>
      {step("Next page", RiArrowRightSLine, data.page + 1, last)}
      {step("Last page", RiArrowRightDoubleLine, pages, last)}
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
  for (const name of ["price_min", "price_max", "page", "sort"]) bandQuery.delete(name);
  const priceQuery = bandQuery.toString();
  const layout = params.get("layout") === "table" ? "table" : "cards";
  const sort = params.get("sort") || "";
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
  const [filtersOpen, setFiltersOpen] = useState(
    () => !(window.matchMedia?.("(max-width: 560px)").matches ?? false)
      && params.get("view") !== "map" && !FILTER_NAMES.some((name) => params.has(name)),
  );
  const resultsRef = useRef(null);
  const resultsHeadingRef = useRef(null);
  const filterControlsRef = useRef(null);
  const returnTo = location.pathname + location.search;
  const restorePosition = location.state?.restoreScroll === true || navigationType === "POP";

  useEffect(() => {
    document.title = "Explore past HDB sales · HDBMS";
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
    apiParams.set("page_size", String(PAGE_SIZE));
    getJson(`/api/transactions?${apiParams}`, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResults({ kind: "ready", data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResults({ kind: "error", error });
      });
    return () => controller.abort();
  }, [apiQuery, resultsRetry]);

  function focusResults() {
    resultsHeadingRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  // Keep the chosen view, sort and layout when the filters change.
  function keepSettings(next) {
    if (view === "map") next.set("view", "map");
    if (mapScope === "all") next.set("map_scope", "all");
    for (const name of ["sort", "layout"]) if (params.has(name)) next.set(name, params.get(name));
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
    setFiltersOpen(!(window.matchMedia?.("(max-width: 560px)").matches ?? false));
  }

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
    if (name === "sort") next.delete("page");
    setParams(next);
  }

  function changeView(nextView) {
    const next = new URLSearchParams(params);
    if (nextView === "map") next.set("view", "map");
    else next.delete("view");
    if (nextView === "map") setFiltersOpen(false);
    setParams(next);
  }

  function changeMapScope(nextScope) {
    const next = new URLSearchParams(params);
    if (nextScope === "all") next.set("map_scope", "all");
    else next.delete("map_scope");
    next.delete("map_block");
    setParams(next);
  }

  function selectMapBlock(blockId) {
    const next = new URLSearchParams(params);
    if (blockId == null) next.delete("map_block");
    else next.set("map_block", String(blockId));
    setParams(next, { replace: true });
  }

  function removeFilter(name) {
    const next = new URLSearchParams(params);
    next.delete(name);
    next.delete("page");
    next.delete("map_block");
    setParams(next);
  }

  const error = results.error;
  const invalid = error?.status === 400 || error?.status === 422;
  const activeFilters = FILTER_NAMES.filter((name) => params.has(name)).length;
  const shortlistPath = `/shortlist?${mapFilters}`;
  const filterLabels = {
    q: "Search", town: "Town", flat_type: "Flat type", month_from: "From",
    month_to: "To", price_min: "Minimum price", price_max: "Maximum price",
    street_name: "Street", flat_model: "Model", area_min: "Minimum area",
    area_max: "Maximum area", storey_min: "Minimum storey", storey_max: "Maximum storey",
    lease_min_months: "Minimum lease", completed_from: "Completed from", residential: "Residential",
  };
  const activeItems = FILTER_NAMES.filter((name) => params.has(name)).map((name) => ({
    name, label: `${filterLabels[name]}: ${params.get(name)}`,
  }));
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

  return (
    <div className="page-wrap">
      <header className="page-intro"><div><h1>Past HDB sales</h1></div></header>
      <section className="explore-hero panel">
        <SaleSearch value={params.get("q") || ""} onSearch={search}
          options={availableOptions} places={places} examples={searchExamples} />
      </section>

      <div className="explore-layout">
        <aside className="filter-panel panel" aria-label="Search filters">
          {options.kind === "loading" && <p role="status">Loading filter choices…</p>}
          {options.kind === "error" && (
            <div className="feedback compact" role="alert">
              <strong>Filter choices are unavailable.</strong>
              <p>Try again to load the available towns and flat types.</p>
              <button type="button" onClick={() => setOptionsRetry((n) => n + 1)}>Retry</button>
              <button type="button" onClick={clearFilters}>Clear filters</button>
            </div>
          )}
          {options.kind === "ready" && (
            <>
              <FilterToggle open={filtersOpen} count={activeFilters} controls="explore-filters"
                onToggle={filtersOpen ? () => setFiltersOpen(false) : openFilters} />
              <div id="explore-filters" ref={filterControlsRef}
                className={filtersOpen ? "" : "mobile-filters-collapsed"}>
                <TransactionFilters key={apiQuery} params={params} options={options.data}
                  onApply={applyFilters} onClear={clearFilters} priceBands={priceBands} />
              </div>
            </>
          )}
        </aside>

        <section className="results-panel" aria-label="Historical sale results" ref={resultsRef}>
          <div className="results-header">
            <div className="results-title">
              <h2 tabIndex={-1} ref={resultsHeadingRef}>{view === "map" ? "Map locations" : "Search results"}</h2>
              {results.kind === "ready" && (
                <p className="result-count" aria-live="polite">
                  {view === "list" && results.data.items.length > 0 && (
                    <>{numberFormat.format((results.data.page - 1) * results.data.page_size + 1)}–
                      {numberFormat.format((results.data.page - 1) * results.data.page_size + results.data.items.length)} of </>
                  )}
                  {numberFormat.format(results.data.total)} past sales
                </p>
              )}
            </div>
            <div className="explore-view-switch" role="group" aria-label="Explore view">
              <button type="button" aria-pressed={view === "list"} onClick={() => changeView("list")}>
                <RiLayoutGridLine aria-hidden="true" />Results
              </button>
              <button type="button" aria-pressed={view === "map"} onClick={() => changeView("map")}>
                <RiMapLine aria-hidden="true" />Map
              </button>
            </div>
          </div>

          {activeItems.length > 0 && <div className="active-filters" aria-label="Active filters">
            {activeItems.map(({ name, label }) => <button type="button" key={name}
              onClick={() => removeFilter(name)} aria-label={`Remove ${label}`}>
              {label}<span aria-hidden="true">×</span>
            </button>)}
            <button className="active-filters-clear" type="button"
              onClick={clearFilters}>Clear all</button>
          </div>}

          {view === "list" && <div className="results-toolbar">
            <label className="results-sort"><RiArrowUpDownLine aria-hidden="true" />Sort by
              <select value={sort} onChange={(event) => setParam("sort", event.target.value)}>
                {SORTS.map(([value, label]) => <option key={value} value={value}>
                  {value === "" && params.get("q") ? "Best match, then newest" : label}</option>)}
              </select>
            </label>
            <div className="results-density"><span>Density</span>
              <div className="explore-view-switch" role="group" aria-label="Result layout">
                <button type="button" aria-pressed={layout === "cards"} onClick={() => setParam("layout", "")}>
                  <RiLayoutGridLine aria-hidden="true" />Cards
                </button>
                <button type="button" aria-pressed={layout === "table"} onClick={() => setParam("layout", "table")}>
                  <RiListUnordered aria-hidden="true" />Table
                </button>
              </div>
            </div>
          </div>}

          {results.kind === "ready" && results.data.place && (
            <MatchedPlace place={results.data.place} nearestFirst={view === "list"} />
          )}

          {view === "list" && activeFilters > 0 && results.kind === "ready"
            && results.data.items.length > 0 && <section className="shortlist-prompt" aria-label="Location ranking">
              <div><strong>Want a smaller location shortlist?</strong>
                <p>Rank blocks from these filters by price, lease and nearby places.</p></div>
              <Link className="outline-button" to={shortlistPath}>Rank matching locations
                <RiArrowRightLine aria-hidden="true" /></Link>
            </section>}

          {view === "map" && <ExploreMap filters={mapFilters.toString()} scope={mapScope}
            setScope={changeMapScope} selectedBlockId={params.get("map_block")}
            onSelectBlock={selectMapBlock} returnTo={returnTo} onOpen={rememberPosition} />}

          {view === "list" && results.kind === "loading" && (
            <div className="feedback" role="status">Loading past sales…</div>
          )}
          {view === "list" && results.kind === "error" && (
            <div className="feedback" role="alert">
              <h3>{invalid ? "Check your filters" : "Search is unavailable"}</h3>
              <p>{invalid ? error.message : "We could not load past sales. Try again shortly."}</p>
              <button type="button" onClick={() => setResultsRetry((n) => n + 1)}>Retry search</button>
            </div>
          )}
          {view === "list" && results.kind === "ready" && results.data.items.length === 0 && (
            <div className="feedback empty-state">
              {results.data.total === 0 ? (
                <>
                  <h3>No past sales found</h3>
                  <p>Try a wider price range, different dates, or fewer filters.</p>
                  <button type="button" onClick={clearFilters}>Clear filters</button>
                </>
              ) : (
                <>
                  <h3>No sales on this page</h3>
                  <p>This page is beyond the matching results.</p>
                  <button type="button" onClick={() => changePage(1)}>Go to page 1</button>
                </>
              )}
            </div>
          )}
          {view === "list" && results.kind === "ready" && results.data.items.length > 0 && (
            <>
              {layout === "table"
                ? <SaleTable items={results.data.items} returnTo={returnTo} onOpen={rememberPosition} />
                : <ol className="sale-list">
                  {results.data.items.map((sale) => <SaleCard key={sale.resale_id}
                    sale={sale} returnTo={returnTo} onOpen={rememberPosition} />)}
                </ol>}
              <Pagination data={results.data} onPage={changePage} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
