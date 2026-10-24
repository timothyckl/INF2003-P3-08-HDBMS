import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigationType, useSearchParams } from "react-router";
import { getJson } from "../api";
import { address, money, recorded, saleMonth } from "../format";
import { useSelection } from "../selection";
import ExploreMap from "./ExploreMap";

const FILTER_NAMES = [
  "town", "flat_type", "month_from", "month_to", "price_min", "price_max",
  "street_name", "flat_model", "area_min", "area_max", "storey_min",
  "storey_max", "lease_min_months", "completed_from", "residential",
];
const PAGE_SIZE = 20;

const numberFormat = new Intl.NumberFormat("en-SG", { maximumFractionDigits: 2 });

function FilterSelect({ name, label, values, current, allLabel }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select name={name} defaultValue={current || ""}>
        <option value="">{allLabel}</option>
        {values.map((value) => (
          <option key={value} value={value}>{value}</option>
        ))}
      </select>
    </label>
  );
}

function FilterInput({ name, label, current, type = "number", step = "any" }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        name={name}
        type={type}
        min={type === "number" ? "0" : undefined}
        step={type === "number" ? step : undefined}
        defaultValue={current || ""}
      />
    </label>
  );
}

function Filters({ params, options, onApply, onClear }) {
  const current = (name) => params.get(name);
  const choices = (name) => (options[name] || []).filter(
    (value) => typeof value === "string" && value.trim() !== "",
  );

  function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const name of FILTER_NAMES) {
      const value = data.get(name);
      if (typeof value === "string" && value !== "") next.set(name, value);
    }
    onApply(next);
  }

  return (
    <form className="filter-form" onSubmit={submit}>
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Refine your search</p>
          <h2>Filters</h2>
        </div>
        <button className="text-button" type="button" onClick={onClear}>Clear all</button>
      </div>
      <div className="filter-fields">
        <FilterSelect name="town" label="Town" values={choices("town")}
          current={current("town")} allLabel="All towns" />
        <FilterSelect name="flat_type" label="Flat type" values={choices("flat_type")}
          current={current("flat_type")} allLabel="All flat types" />
        <FilterInput name="month_from" label="From month" type="month" current={current("month_from")} />
        <FilterInput name="month_to" label="To month" type="month" current={current("month_to")} />
        <FilterInput name="price_min" label="Minimum price (S$)" current={current("price_min")} />
        <FilterInput name="price_max" label="Maximum price (S$)" current={current("price_max")} />
      </div>
      <details className="advanced-filters">
        <summary>More filters <span>Property, area, storey and lease</span></summary>
        <div className="filter-fields">
          <FilterSelect name="street_name" label="Street" values={choices("street_name")}
            current={current("street_name")} allLabel="All streets" />
          <FilterSelect name="flat_model" label="Flat model" values={choices("flat_model")}
            current={current("flat_model")} allLabel="All models" />
          <FilterInput name="area_min" label="Minimum floor area (m²)" current={current("area_min")} />
          <FilterInput name="area_max" label="Maximum floor area (m²)" current={current("area_max")} />
          <FilterInput name="storey_min" label="Minimum storey" step="1" current={current("storey_min")} />
          <FilterInput name="storey_max" label="Maximum storey" step="1" current={current("storey_max")} />
          <FilterInput name="lease_min_months" label="Minimum remaining lease (months)"
            step="1" current={current("lease_min_months")} />
          <FilterInput name="completed_from" label="Completed from year" step="1"
            current={current("completed_from")} />
          <label className="field">
            <span>Residential property</span>
            <select name="residential" defaultValue={current("residential") || ""}>
              <option value="">Any</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </select>
          </label>
        </div>
      </details>
      <button className="primary-button apply-button" type="submit">Apply filters</button>
    </form>
  );
}

function SaleCard({ sale, returnTo, onOpen }) {
  const { ids, add, remove } = useSelection();
  const selected = ids.includes(sale.resale_id);
  const detailParams = new URLSearchParams({ from: returnTo });
  return (
    <li className="sale-card">
      <article aria-label={`Past sale ${sale.resale_id}`}>
        <div className="sale-card-top">
          <span className="sale-month">{saleMonth(sale.registration_month)}</span>
          <span className="sale-id">Sale #{sale.resale_id}</span>
        </div>
        <div className="sale-card-main">
          <h3>{address(sale)}</h3>
          <p><span>{sale.town || "Town not recorded"}</span>
            <span>{sale.block_id == null ? "Block ID not recorded" : `Block #${recorded(sale.block_id)}`}</span>
          </p>
        </div>
        <div className="sale-price">
          <span>Resale price</span>
          <strong>{money(sale.resale_price)}</strong>
        </div>
        <dl className="sale-facts">
          <div><dt>Flat type</dt><dd>{sale.flat_type || "Not recorded"}</dd></div>
          <div><dt>Floor area</dt><dd>{recorded(sale.floor_area_sqm, " m²")}</dd></div>
          <div><dt>Price per m²</dt><dd>{money(sale.price_per_sqm)}</dd></div>
        </dl>
        {sale.property_information_available === false && (
          <p className="sale-notice">Block property details are not recorded.</p>
        )}
        <div className="sale-actions">
          <Link to={`/sales/${sale.resale_id}?${detailParams}`} onClick={onOpen}>
            View sale details
          </Link>
          <button type="button" aria-pressed={selected}
            onClick={() => selected ? remove(sale.resale_id) : add(sale.resale_id)}>
            {selected ? "Remove from comparison" : "Add to comparison"}
          </button>
        </div>
      </article>
    </li>
  );
}

function Pagination({ data, onPage }) {
  const pages = Math.max(1, Math.ceil(data.total / data.page_size));

  function jump(event) {
    event.preventDefault();
    const next = Number(new FormData(event.currentTarget).get("page"));
    if (Number.isInteger(next) && next >= 1 && next <= pages) onPage(next);
  }

  return (
    <nav className="pagination" aria-label="Results pages">
      <button type="button" onClick={() => onPage(data.page - 1)} disabled={data.page <= 1}>
        Previous
      </button>
      <form onSubmit={jump}>
        <label htmlFor="page-jump">Page</label>
        <input id="page-jump" name="page" type="number" min="1" max={pages}
          defaultValue={data.page} key={data.page} />
        <span>of {numberFormat.format(pages)}</span>
        <button type="submit">Go</button>
      </form>
      <button type="button" onClick={() => onPage(data.page + 1)} disabled={data.page >= pages}>
        Next
      </button>
    </nav>
  );
}

export default function Explore() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const [params, setParams] = useSearchParams();
  const searchQuery = new URLSearchParams(params);
  searchQuery.delete("view");
  searchQuery.delete("map_scope");
  searchQuery.delete("map_block");
  const apiQuery = searchQuery.toString();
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
  const [filtersOpen, setFiltersOpen] = useState(
    () => params.get("view") !== "map" && !FILTER_NAMES.some((name) => params.has(name)),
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

  function applyFilters(next) {
    if (view === "map") next.set("view", "map");
    if (mapScope === "all") next.set("map_scope", "all");
    setParams(next);
    setFiltersOpen(false);
    window.setTimeout(focusResults, 0);
  }

  function clearFilters() {
    const next = new URLSearchParams();
    if (view === "map") next.set("view", "map");
    if (mapScope === "all") next.set("map_scope", "all");
    setParams(next);
    setFiltersOpen(true);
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

  const error = results.error;
  const invalid = error?.status === 400 || error?.status === 422;
  const activeFilters = FILTER_NAMES.filter((name) => params.has(name)).length;

  return (
    <div className="page-wrap">
      <section className="page-intro">
        <div>
          <p className="eyebrow">Explore the resale market</p>
          <h1>Past HDB sales, clearly presented.</h1>
          <p>Search recorded resale transactions by place, price, time and property details.</p>
        </div>
        <div className="historical-note">
          <span aria-hidden="true">↗</span>
          <p>These are historical transactions, not homes currently for sale.</p>
        </div>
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
              {!filtersOpen && (
                <button className="mobile-filter-button" type="button"
                  aria-controls="explore-filters" aria-expanded="false"
                  onClick={openFilters}>
                  Edit filters <span>{activeFilters} applied</span>
                </button>
              )}
              <div id="explore-filters" ref={filterControlsRef}
                className={filtersOpen ? "" : "mobile-filters-collapsed"}>
                <Filters key={apiQuery} params={params} options={options.data}
                  onApply={applyFilters} onClear={clearFilters} />
              </div>
            </>
          )}
        </aside>

        <section className="results-panel" aria-label="Historical sale results" ref={resultsRef}>
          <div className="results-header">
            <div>
              <p className="eyebrow">Transaction records</p>
              <h2 tabIndex={-1} ref={resultsHeadingRef}>{view === "map" ? "Map locations" : "Search results"}</h2>
            </div>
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
            <button type="button" aria-pressed={view === "list"} onClick={() => changeView("list")}>Results</button>
            <button type="button" aria-pressed={view === "map"} onClick={() => changeView("map")}>Map</button>
          </div>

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
              <ol className="sale-list">
                {results.data.items.map((sale) => <SaleCard key={sale.resale_id}
                  sale={sale} returnTo={returnTo} onOpen={rememberPosition} />)}
              </ol>
              <Pagination data={results.data} onPage={changePage} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
