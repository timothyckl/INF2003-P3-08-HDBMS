import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { getJson } from "../api";
import { displayName, formatRadius, money, recorded, saleMonth } from "../format";
import { MARKERS } from "../mapMarkers";
import { INSIGHT_FILTER_NAMES } from "../TransactionFilters";

const MapCanvas = lazy(() => import("./MapCanvas"));
const LAYERS = [
  ["hdb_blocks", "HDB blocks"],
  ["schools", "Schools"],
  ["mrt_exits", "MRT exits"],
  ["hawker_centres", "Hawker centres"],
];
const AMENITIES = [
  ["schools", "school", "schools"],
  ["mrt_exits", "MRT exit", "MRT exits"],
  ["hawker_centres", "hawker centre", "hawker centres"],
];
const RADII = [
  100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500,
  10000, 15000, 20000, 30000, 50000,
];
// Without a search, every amenity is shown; a search narrows them to 2 km.
const defaultRadius = (searched) => (searched ? RADII.indexOf(2000) : RADII.length - 1);
const METRES_PER_DEGREE = 111320;
const INSIGHT_FILTERS = new Set(INSIGHT_FILTER_NAMES);

function distance([lng1, lat1], [lng2, lat2]) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lng2 - lng1) * rad / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

// Blocks are sorted by latitude so each amenity only checks blocks in its band.
function nearbyFeatures(features, blocks, radius) {
  const centres = blocks.map((block) => block.geometry.coordinates).sort((a, b) => a[1] - b[1]);
  const band = radius / METRES_PER_DEGREE;
  return features.filter(({ geometry: { coordinates } }) => {
    let low = 0;
    let high = centres.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (centres[middle][1] < coordinates[1] - band) low = middle + 1;
      else high = middle;
    }
    for (let index = low; index < centres.length && centres[index][1] <= coordinates[1] + band; index += 1) {
      if (distance(coordinates, centres[index]) <= radius) return true;
    }
    return false;
  });
}

function RadiusControl({ index, setIndex, layers, blockCount }) {
  const radius = formatRadius(RADII[index]);
  const counts = AMENITIES.filter(([key]) => layers[key].status !== "unavailable").map(([key, one, many]) => {
    const count = layers[key].geojson.features.length;
    return `${recorded(count)} ${count === 1 ? one : many}`;
  });
  return <div className="map-radius">
    <label htmlFor="map-radius">Show amenities within <strong>{radius}</strong> of the shown HDB blocks</label>
    <input id="map-radius" type="range" min="0" max={RADII.length - 1} step="1" value={index}
      aria-valuetext={radius} onChange={(event) => setIndex(Number(event.target.value))} />
    <div className="map-radius-scale" aria-hidden="true">
      <span>{formatRadius(RADII[0])}</span><span>{formatRadius(RADII.at(-1))}</span>
    </div>
    <p>{blockCount === 0 ? "No HDB blocks are shown, so no amenities are nearby." : counts.join(" · ")}</p>
  </div>;
}

function MapKey({ name }) {
  const { color, Icon } = MARKERS[name];
  return <span className="map-key" style={{ background: color }} aria-hidden="true"><Icon /></span>;
}

function LayerControls({ layers, visible, setVisible }) {
  return <fieldset className="map-layers">
    <legend>Map layers</legend>
    {LAYERS.map(([key, label]) => {
      const unavailable = layers[key].status === "unavailable";
      return <label key={key}>
        <input type="checkbox" checked={visible[key] && !unavailable} disabled={unavailable}
          onChange={(event) => setVisible((previous) => ({ ...previous, [key]: event.target.checked }))} />
        <MapKey name={key} />
        {label}{unavailable && <span className="map-layer-note">unavailable</span>}
      </label>;
    })}
  </fieldset>;
}

const NEARBY_RADIUS = 1000;
const NEARBY_LIMIT = 3;
const NEARBY_TITLES = { schools: "Schools", mrt_exits: "MRT stations", hawker_centres: "Hawker centres" };

function featureId(properties) {
  return properties.school_id ?? properties.source_id;
}

function formatDistance(metres) {
  if (metres < 10) return "Same site";
  return metres < 1000 ? `${Math.round(metres / 10) * 10} m away` : `${(metres / 1000).toFixed(1)} km away`;
}

// The nearest few of each amenity type, with MRT exits grouped by station.
function nearbyAmenities(kind, feature, layers) {
  const origin = feature.geometry.coordinates;
  return AMENITIES.map(([key]) => {
    if (layers[key].status === "unavailable") return [key, null];
    const stations = new Set();
    const items = layers[key].geojson.features
      .filter((other) => key !== kind || featureId(other.properties) !== featureId(feature.properties))
      .map((other) => ({ feature: other, metres: distance(origin, other.geometry.coordinates) }))
      .filter(({ metres }) => metres <= NEARBY_RADIUS)
      .sort((a, b) => a.metres - b.metres)
      .filter(({ feature: other }) => {
        if (key !== "mrt_exits") return true;
        if (stations.has(other.properties.station_name)) return false;
        stations.add(other.properties.station_name);
        return true;
      })
      .slice(0, NEARBY_LIMIT);
    return [key, items];
  });
}

function amenityName(kind, properties) {
  return kind === "mrt_exits"
    ? `${displayName(properties.station_name)} · ${properties.exit_code}`
    : displayName(properties.label);
}

function AmenitySelection({ selected, layers, onSelect, filters }) {
  const { kind } = selected;
  // Map clicks return MapLibre's copy of a feature; use the original record.
  const feature = layers[kind].geojson.features.find((item) =>
    featureId(item.properties) === featureId(selected.feature.properties)) || selected.feature;
  const labels = { schools: "School", mrt_exits: "MRT exit", hawker_centres: "Hawker centre" };
  const place = kind === "mrt_exits" ? feature.properties.station_name : feature.properties.label;
  const placeKind = { schools: "school", mrt_exits: "MRT station", hawker_centres: "hawker centre" }[kind];
  const insightParams = new URLSearchParams({ place, kind: placeKind });
  for (const [name, value] of new URLSearchParams(filters)) {
    if (INSIGHT_FILTERS.has(name)) insightParams.set(name, value);
  }
  return <section className="map-detail panel" aria-label="Selected map location">
    <p className="eyebrow">{labels[kind]}</p>
    <h3>{kind === "mrt_exits" ? displayName(feature.properties.station_name) : displayName(feature.properties.label)}</h3>
    {kind === "mrt_exits" && <p>{feature.properties.exit_code}</p>}
    <Link className="map-insight-link" to={`/insights?${insightParams}`}>
      Analyse resale prices near this place
    </Link>
    <div className="map-detail-group map-detail-group-plain">
      <h4>Nearby amenities</h4>
      {nearbyAmenities(kind, feature, layers).map(([key, items]) => <div className="map-nearby-list" key={key}>
        <h5><MapKey name={key} />{NEARBY_TITLES[key]}</h5>
        {items === null ? <p>Unavailable</p> : items.length === 0 ? <p>None within 1 km</p> : <ul>
          {items.map(({ feature: other, metres }) => <li key={featureId(other.properties)}>
            <button type="button" onClick={() => onSelect({ kind: key, feature: other })}>
              {amenityName(key, other.properties)}
            </button>
            <span>{formatDistance(metres)}</span>
          </li>)}
        </ul>}
      </div>)}
    </div>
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

function BlockSelection({ selected, scope, filters, returnTo, onOpen, radius, setRadius }) {
  const block = selected.feature.properties;
  const blockId = block.block_id;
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
          {[100, 500, 1000, 2000, 5000].map((value) => <option value={value} key={value}>{formatRadius(value)}</option>)}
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
  const [visible, setVisible] = useState({ hdb_blocks: true, schools: true, mrt_exits: true, hawker_centres: true });
  const [selected, setSelected] = useState(null);
  const [blockRadius, setBlockRadius] = useState(1000);
  const searched = filters !== "";
  const [radiusIndex, setRadiusIndex] = useState(() => defaultRadius(searched));
  const [radiusSearched, setRadiusSearched] = useState(searched);
  if (radiusSearched !== searched) {
    setRadiusSearched(searched);
    setRadiusIndex(defaultRadius(searched));
  }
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
  const layers = useMemo(() => {
    if (request.kind !== "ready") return null;
    const shown = { ...request.data.layers };
    for (const [key] of AMENITIES) {
      const layer = shown[key];
      shown[key] = { ...layer, geojson: { ...layer.geojson,
        features: nearbyFeatures(layer.geojson.features, blocks, RADII[radiusIndex]) } };
    }
    return shown;
  }, [request, blocks, radiusIndex]);
  useEffect(() => {
    if (request.kind !== "ready" || !selectedBlockId) return;
    const feature = blocks.find((item) => String(item.properties.block_id) === selectedBlockId);
    if (feature) setSelected({ kind: "hdb_blocks", feature });
    else onSelectBlock(null);
  }, [request.kind, blocks, selectedBlockId]);

  function chooseLocation(value) {
    setSelected(value);
    onSelectBlock(value.kind === "hdb_blocks" ? value.feature.properties.block_id : null);
    window.setTimeout(() => detailRef.current?.focus({ preventScroll: true }), 0);
  }

  const ready = request.kind === "ready";
  const blockRing = selected?.kind === "hdb_blocks" ? blockRadius : null;
  return <div className="explore-map">
    {ready && request.data.notices.length > 0 && <div className="map-notices" role="status">
      {request.data.notices.map((notice) => <p key={notice}>{notice}</p>)}
    </div>}
    <div className={`map-stage${selected ? " has-selection" : ""}`}>
      <aside className="map-controls panel" aria-label="Map options">
        <div className="map-scope" role="group" aria-label="Map scope">
          <div><strong>Show on map</strong><p>Choose which HDB blocks to explore.</p></div>
          <div className="map-scope-options">
            <button type="button" aria-pressed={scope === "matching"} onClick={() => setScope("matching")}>Matching past sales</button>
            <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>All HDB blocks</button>
          </div>
        </div>
        {scope === "all" && <p className="section-help">Showing every available HDB block, including blocks with no recorded sales. Transaction filters do not apply in this view.</p>}
        {ready && <>
          <LayerControls layers={request.data.layers} visible={visible} setVisible={setVisible} />
          <RadiusControl index={radiusIndex} setIndex={setRadiusIndex} layers={layers} blockCount={blocks.length} />
        </>}
      </aside>
      <div className="map-main">
        {request.kind === "loading" && <div className="feedback" role="status">Loading map locations…</div>}
        {request.kind === "error" && <div className="feedback" role="alert">
          <h3>{request.error.status === 400 ? "Check your filters" : "Map locations are unavailable"}</h3>
          <p>{request.error.status === 400 ? request.error.message : "The map could not load. Your search results remain available."}</p>
          <button type="button" onClick={() => setRetry((n) => n + 1)}>Try again</button>
        </div>}
        {ready && blocks.length === 0 && <p className="map-empty">No HDB blocks with mapped coordinates are available in this scope.</p>}
        {ready && <Suspense fallback={<div className="feedback" role="status">Starting map…</div>}>
          <MapCanvas layers={layers} visible={visible} selected={selected} onSelect={chooseLocation}
            ringRadius={blockRing} />
        </Suspense>}
      </div>
      {ready && selected && <div className="map-selection" ref={detailRef} tabIndex={-1}>
        {selected.kind === "hdb_blocks" ? <BlockSelection key={selected.feature.properties.block_id}
          selected={selected} scope={scope} filters={filters} returnTo={returnTo} onOpen={onOpen}
          radius={blockRadius} setRadius={setBlockRadius} />
          : <AmenitySelection key={`${selected.kind}-${featureId(selected.feature.properties)}`}
            selected={selected} layers={request.data.layers} onSelect={chooseLocation}
            filters={effectiveFilters} />}
      </div>}
    </div>
  </div>;
}
