import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { getJson } from "../api";
import { money, recorded, saleMonth } from "../format";

const MapCanvas = lazy(() => import("./MapCanvas"));
const LAYERS = [
  ["hdb_blocks", "HDB blocks"],
  ["schools", "Schools"],
  ["mrt_exits", "MRT exits"],
  ["hawker_centres", "Hawker centres"],
];

function LayerControls({ layers, visible, setVisible }) {
  return <fieldset className="map-layers">
    <legend>Map layers</legend>
    {LAYERS.map(([key, label]) => {
      const unavailable = layers[key].status === "unavailable";
      return <label key={key}>
        <input type="checkbox" checked={visible[key] && !unavailable} disabled={unavailable}
          onChange={(event) => setVisible((previous) => ({ ...previous, [key]: event.target.checked }))} />
        <span className={`map-key map-key-${key}`} aria-hidden="true" />
        {label}{unavailable && <span className="map-layer-note">unavailable</span>}
      </label>;
    })}
  </fieldset>;
}

function AmenitySelection({ selected }) {
  const { kind, feature } = selected;
  const labels = { schools: "School", mrt_exits: "MRT exit", hawker_centres: "Hawker centre" };
  return <section className="map-detail panel" aria-label="Selected map location">
    <p className="eyebrow">{labels[kind]}</p>
    <h3>{feature.properties.label}</h3>
    {kind === "mrt_exits" && <p>{feature.properties.station_name} · Exit {feature.properties.exit_code}</p>}
    <p className="section-help">This marker represents a source record, not a resale listing.</p>
  </section>;
}

function NearbySummary({ data }) {
  const names = [
    ["schools", "Schools"], ["mrt_exits", "MRT exits"],
    ["mrt_stations", "Distinct MRT stations"], ["hawker_centres", "Hawker centres"],
  ];
  return <div className="map-nearby">
    {data.location === null && <p className="sale-notice">Block coordinates are unavailable.</p>}
    {names.map(([key, label]) => {
      const item = data.summary[key];
      return <div key={key}>
        <strong>{label}</strong>
        <span>{item.status === "unavailable" ? "Unavailable" :
          `${recorded(item.count)} recorded${item.status === "partial" ? " · partial data" : ""}`}</span>
        {item.status !== "unavailable" && <small>{key === "mrt_stations" ? "Nearest recorded exit" : "Nearest"}: {item.nearest_distance_metres == null
          ? "none within radius" : recorded(Math.round(item.nearest_distance_metres), " m")}</small>}
      </div>;
    })}
    {data.school_coordinate_coverage?.unmapped > 0 &&
      <p className="section-help">School coordinates available for {recorded(data.school_coordinate_coverage.mapped)} of {recorded(data.school_coordinate_coverage.total)} records.</p>}
    {data.notices?.map((notice) => <p className="sale-notice" key={notice}>{notice}</p>)}
    <p className="section-help">Distances are geographical, not walking distances or travel times.</p>
  </div>;
}

function BlockSelection({ selected, scope, filters, returnTo, onOpen }) {
  const block = selected.feature.properties;
  const blockId = block.block_id;
  const [radius, setRadius] = useState(1000);
  const [page, setPage] = useState(1);
  const [sales, setSales] = useState({ kind: "loading" });
  const [nearby, setNearby] = useState({ kind: "loading" });
  const [salesRetry, setSalesRetry] = useState(0);
  const [nearbyRetry, setNearbyRetry] = useState(0);
  const effectiveFilters = scope === "matching" ? filters : "";

  useEffect(() => { setPage(1); }, [blockId, scope, effectiveFilters]);

  useEffect(() => {
    const controller = new AbortController();
    setSales({ kind: "loading" });
    const query = new URLSearchParams(effectiveFilters);
    query.set("scope", scope);
    query.set("page", String(page));
    query.set("page_size", "5");
    getJson(`/api/blocks/${blockId}/sales?${query}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setSales({ kind: "ready", data }); })
      .catch(() => { if (!controller.signal.aborted) setSales({ kind: "error" }); });
    return () => controller.abort();
  }, [blockId, scope, effectiveFilters, page, salesRetry]);

  useEffect(() => {
    const controller = new AbortController();
    setNearby({ kind: "loading" });
    getJson(`/api/blocks/${blockId}/nearby?radius_m=${radius}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setNearby({ kind: "ready", data }); })
      .catch(() => { if (!controller.signal.aborted) setNearby({ kind: "error" }); });
    return () => controller.abort();
  }, [blockId, radius, nearbyRetry]);

  return <section className="map-detail panel" aria-label="Selected HDB block">
    <p className="eyebrow">HDB block · #{blockId}</p>
    <h3>{block.label}</h3>
    <p>{block.town || "Town not recorded"}</p>
    <p className="map-block-count">{recorded(block.transactions_in_scope)} recorded {scope === "matching" ? "matching " : ""}past sales</p>
    <div className="map-detail-group">
      <h4>Past sales at this block</h4>
      {sales.kind === "loading" && <p role="status">Loading past sales…</p>}
      {sales.kind === "error" && <p role="alert">Past sales are unavailable. <button type="button" onClick={() => setSalesRetry((n) => n + 1)}>Try again</button></p>}
      {sales.kind === "ready" && (sales.data.total === 0
        ? <p>No recorded {scope === "matching" ? "matching " : ""}resale sales at this block.</p>
        : <>
          <ul className="map-sales">{sales.data.items.map((sale) => <li key={sale.resale_id}>
            <Link to={`/sales/${sale.resale_id}?${new URLSearchParams({ from: returnTo })}`} onClick={onOpen}>
              {saleMonth(sale.registration_month)} · {sale.flat_type || "Flat type not recorded"} · {money(sale.resale_price)}
            </Link>
          </li>)}</ul>
          {sales.data.total > 5 && <div className="map-sales-pages">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {Math.ceil(sales.data.total / 5)}</span>
            <button type="button" disabled={page >= Math.ceil(sales.data.total / 5)} onClick={() => setPage(page + 1)}>Next</button>
          </div>}
        </>)}
    </div>
    <div className="map-detail-group">
      <div className="section-heading"><h4>Nearby amenities</h4>
        <label>Radius <select value={radius} onChange={(event) => setRadius(Number(event.target.value))}>
          {[100, 500, 1000, 2000, 5000].map((value) => <option value={value} key={value}>{recorded(value, " m")}</option>)}
        </select></label>
      </div>
      {nearby.kind === "loading" && <p role="status">Loading nearby amenities…</p>}
      {nearby.kind === "error" && <p role="alert">Nearby data is unavailable. <button type="button" onClick={() => setNearbyRetry((n) => n + 1)}>Try again</button></p>}
      {nearby.kind === "ready" && <NearbySummary data={nearby.data} />}
    </div>
  </section>;
}

export default function ExploreMap({ filters, scope, setScope, selectedBlockId, onSelectBlock, returnTo, onOpen }) {
  const [request, setRequest] = useState({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [visible, setVisible] = useState({ hdb_blocks: true, schools: false, mrt_exits: false, hawker_centres: false });
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const detailRef = useRef(null);
  const effectiveFilters = scope === "matching" ? filters : "";

  useEffect(() => {
    const controller = new AbortController();
    setRequest({ kind: "loading" });
    setSelected(null);
    const query = new URLSearchParams(effectiveFilters);
    query.set("scope", scope);
    getJson(`/api/map/points?${query}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setRequest({ kind: "ready", data }); })
      .catch((error) => { if (!controller.signal.aborted) setRequest({ kind: "error", error }); });
    return () => controller.abort();
  }, [effectiveFilters, scope, retry]);

  const blocks = request.kind === "ready" ? request.data.layers.hdb_blocks.geojson.features : [];
  useEffect(() => {
    if (request.kind !== "ready" || !selectedBlockId) return;
    const feature = blocks.find((item) => String(item.properties.block_id) === selectedBlockId);
    if (feature) setSelected({ kind: "hdb_blocks", feature });
    else onSelectBlock(null);
  }, [request.kind, blocks, selectedBlockId]);

  function chooseLocation(value) {
    setSelected(value);
    onSelectBlock(value.kind === "hdb_blocks" ? value.feature.properties.block_id : null);
    window.setTimeout(() => {
      if (window.innerWidth <= 860) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      detailRef.current?.focus({ preventScroll: true });
    }, 0);
  }
  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (term.length < 2) return [];
    return blocks.filter((feature) =>
      `${feature.properties.label} ${feature.properties.town || ""}`.toLowerCase().includes(term)
    ).slice(0, 8);
  }, [blocks, search]);

  return <div className="explore-map">
    <div className="map-scope panel" role="group" aria-label="Map scope">
      <div><strong>Show on map</strong><p>Choose which HDB blocks to explore.</p></div>
      <div className="map-scope-options">
        <button type="button" aria-pressed={scope === "matching"} onClick={() => setScope("matching")}>Matching past sales</button>
        <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>All HDB blocks</button>
      </div>
    </div>
    {scope === "all" && <p className="section-help">Showing every available HDB block, including blocks with no recorded sales. Transaction filters do not apply in this view.</p>}
    {request.kind === "loading" && <div className="feedback" role="status">Loading map locations…</div>}
    {request.kind === "error" && <div className="feedback" role="alert">
      <h3>{request.error.status === 400 ? "Check your filters" : "Map locations are unavailable"}</h3>
      <p>{request.error.status === 400 ? request.error.message : "The map could not load. Your search results remain available."}</p>
      <button type="button" onClick={() => setRetry((n) => n + 1)}>Try again</button>
    </div>}
    {request.kind === "ready" && <>
      <p className="map-coverage">
        {recorded(request.data.coverage.hdb_blocks.mapped)} of {recorded(request.data.coverage.hdb_blocks.total)} HDB blocks mapped
        {scope === "matching" && <> · {recorded(request.data.coverage.transactions.mapped)} of {recorded(request.data.coverage.transactions.total)} matching past sales mapped</>}
      </p>
      {request.data.notices.length > 0 && <div className="map-notices" role="status">
        {request.data.notices.map((notice) => <p key={notice}>{notice}</p>)}
      </div>}
      <LayerControls layers={request.data.layers} visible={visible} setVisible={setVisible} />
      <div className="map-search">
        <label htmlFor="map-block-search">Find a mapped block by address or town</label>
        <input id="map-block-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="For example, Yishun Ave 4" />
        {search.trim().length >= 2 && <div className="map-search-results">
          {matches.length === 0 ? <p>No mapped blocks found in this view.</p> : <ul>{matches.map((feature) => <li key={feature.properties.block_id}>
            <button type="button" onClick={() => { chooseLocation({ kind: "hdb_blocks", feature }); setSearch(""); }}>
              {feature.properties.label} · {feature.properties.town || "Town not recorded"}
            </button>
          </li>)}</ul>}
        </div>}
      </div>
      {blocks.length === 0 && <p className="map-empty">No HDB blocks with mapped coordinates are available in this scope.</p>}
      <div className={`map-stage${selected ? " has-selection" : ""}`}>
        <Suspense fallback={<div className="feedback" role="status">Starting map…</div>}>
          <MapCanvas layers={request.data.layers} visible={visible} selected={selected} onSelect={chooseLocation} />
        </Suspense>
        {selected && <div className="map-selection" ref={detailRef} tabIndex={-1}>
          {selected.kind === "hdb_blocks" ? <BlockSelection key={selected.feature.properties.block_id}
            selected={selected} scope={scope} filters={filters} returnTo={returnTo} onOpen={onOpen} />
            : <AmenitySelection selected={selected} />}
        </div>}
      </div>
    </>}
  </div>;
}
