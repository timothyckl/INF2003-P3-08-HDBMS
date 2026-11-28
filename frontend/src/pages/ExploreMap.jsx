import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { Check, ChevronLeft, ChevronRight, CircleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Loading, Problem } from "@/components/states";
import { cn } from "@/lib/utils";
import { getJson } from "../api";
import { displayName, formatRadius, money, recorded, saleMonth } from "../format";
import { MAP_HEIGHT, MARKERS } from "../mapMarkers";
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

// Amenity layers show only places within the chosen distance of the shown blocks.
function RadiusControl({ index, setIndex }) {
  return <label className="grid gap-1.5">
    <span className="text-xs font-medium text-muted-foreground">Amenities within</span>
    <NativeSelect value={index} wrapperClassName="w-full" onChange={(event) => setIndex(Number(event.target.value))}>
      {RADII.map((radius, position) => <NativeSelectOption key={radius} value={position}>
        {formatRadius(radius)} of shown blocks</NativeSelectOption>)}
    </NativeSelect>
  </label>;
}

export function MapKey({ name, className }) {
  const { color } = MARKERS[name];
  return <span className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
    style={{ background: color }} aria-hidden="true" />;
}

// Each layer's checkbox is a circle in its map colour; the count is the places shown.
// Phones show the layers as a row of chips above the map.
function LayerControls({ layers, visible, setVisible }) {
  return <fieldset className="flex gap-2 overflow-x-auto [scrollbar-width:none] lg:grid lg:gap-1 lg:overflow-visible lg:pb-0">
    <legend className="mb-2 text-xs font-medium text-muted-foreground max-lg:sr-only">Map layers</legend>
    {LAYERS.map(([key, label]) => {
      const unavailable = layers[key].status === "unavailable";
      const checked = visible[key] && !unavailable;
      return <label key={key} className={cn("flex min-h-9 shrink-0 items-center gap-2 rounded-full border px-2.5 text-sm font-medium lg:gap-2.5 lg:rounded-md lg:border-0 lg:px-1",
        unavailable ? "text-muted-foreground" : "cursor-pointer hover:bg-accent")}>
        <span className="relative flex size-4.5 shrink-0 items-center justify-center rounded-full border-2 has-focus-visible:ring-2 has-focus-visible:ring-ring"
          style={{ borderColor: MARKERS[key].color, background: checked ? MARKERS[key].color : "transparent" }}>
          <input type="checkbox" checked={checked} disabled={unavailable}
            className="absolute inset-0 cursor-pointer appearance-none rounded-full outline-none"
            onChange={(event) => setVisible((previous) => ({ ...previous, [key]: event.target.checked }))} />
          {checked && <Check className="pointer-events-none size-3 text-white" strokeWidth={3} aria-hidden="true" />}
        </span>
        <span className="flex-1">{label}{unavailable && <span className="ml-1 text-xs font-normal"> unavailable</span>}</span>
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
  return <Card className="gap-0 p-4 text-sm" aria-label="Selected map location" role="region">
    <p className="eyebrow">{labels[kind]}</p>
    <h3 className="card-title mt-1">{kind === "mrt_exits" ? displayName(feature.properties.station_name) : displayName(feature.properties.label)}</h3>
    {kind === "mrt_exits" && <p className="text-muted-foreground">{feature.properties.exit_code}</p>}
    <Button asChild variant="outline" size="sm" className="mt-3 w-fit">
      <Link to={`/insights?${insightParams}`}>Analyse resale prices near this place</Link>
    </Button>
    <Separator className="my-4" />
    <h4 className="text-xs font-medium text-muted-foreground">Nearby amenities</h4>
    <div className="mt-2 grid gap-3">
      {nearbyAmenities(kind, feature, layers).map(([key, items]) => <div key={key}>
        <h5 className="flex items-center gap-2 text-xs font-medium"><MapKey name={key} />{NEARBY_TITLES[key]}</h5>
        {items === null ? <p className="ml-4.5 text-xs text-muted-foreground">Unavailable</p>
          : items.length === 0 ? <p className="ml-4.5 text-xs text-muted-foreground">None within 1 km</p>
            : <ul className="ml-4.5">
              {items.map(({ feature: other, metres }) => <li key={featureId(other.properties)}
                className="flex items-baseline justify-between gap-3 py-1">
                <button type="button" className="text-left font-medium hover:underline"
                  onClick={() => onSelect({ kind: key, feature: other })}>
                  {amenityName(key, other.properties)}
                </button>
                <span className="shrink-0 text-xs text-muted-foreground">{formatDistance(metres)}</span>
              </li>)}
            </ul>}
      </div>)}
    </div>
  </Card>;
}

function NearbySummary({ data }) {
  const names = [
    ["schools", "Schools"], ["mrt_exits", "MRT exits"],
    ["mrt_stations", "Distinct MRT stations"], ["hawker_centres", "Hawker centres"],
  ];
  return <div className="grid gap-2">
    {data.location === null && <p className="text-xs text-warning">Block coordinates are unavailable.</p>}
    {names.map(([key, label]) => {
      const item = data.summary[key];
      return <div key={key} className="flex items-baseline justify-between gap-3 border-t pt-2 first:border-t-0 first:pt-0">
        <div>
          <strong className="block text-xs font-normal text-muted-foreground">{label}</strong>
          <span className="font-medium">{item.status === "unavailable" ? "Unavailable" :
            `${recorded(item.count)} recorded${item.status === "partial" ? " · partial data" : ""}`}</span>
        </div>
        {item.status !== "unavailable" && <small className="text-right text-xs text-muted-foreground">{key === "mrt_stations" ? "Nearest recorded exit" : "Nearest"}: {item.nearest_distance_metres == null
          ? "none within radius" : recorded(Math.round(item.nearest_distance_metres), " m")}</small>}
      </div>;
    })}
    {data.school_coordinate_coverage?.unmapped > 0 &&
      <p className="text-xs text-muted-foreground">School coordinates available for {recorded(data.school_coordinate_coverage.mapped)} of {recorded(data.school_coordinate_coverage.total)} records.</p>}
    {data.notices?.map((notice) => <p className="text-xs text-warning" key={notice}>{notice}</p>)}
    <p className="text-xs text-muted-foreground">Distances are geographical, not walking distances or travel times.</p>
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

  const pages = sales.kind === "ready" ? Math.ceil(sales.data.total / 5) : 1;
  return <Card className="gap-0 p-4 text-sm" aria-label="Selected HDB block" role="region">
    <p className="eyebrow">HDB block · #{blockId}</p>
    <h3 className="card-title mt-1">{block.label}</h3>
    <p className="text-xs text-muted-foreground">{block.town || "Town not recorded"} · <span>{recorded(block.transactions_in_scope)} recorded {scope === "matching" ? "matching " : ""}past sales</span></p>
    <Separator className="my-3" />
    <h4 className="text-xs font-medium text-muted-foreground">Past sales at this block</h4>
    <div className="mt-2">
      {sales.kind === "loading" && <p role="status" className="text-muted-foreground">Loading past sales…</p>}
      {sales.kind === "error" && <p role="alert">Past sales are unavailable. <Button variant="link" size="sm" className="h-auto p-0" type="button" onClick={() => setSalesRetry((n) => n + 1)}>Try again</Button></p>}
      {sales.kind === "ready" && (sales.data.total === 0
        ? <p className="text-muted-foreground">No recorded {scope === "matching" ? "matching " : ""}resale sales at this block.</p>
        : <>
          <ul className="grid gap-1">{sales.data.items.map((sale) => <li key={sale.resale_id}>
            <Link className="text-brand-foreground underline underline-offset-3 hover:no-underline"
              to={`/sales/${sale.resale_id}?${new URLSearchParams({ from: returnTo })}`} onClick={onOpen}>
              {saleMonth(sale.registration_month)} · {sale.flat_type || "Flat type not recorded"} · {money(sale.resale_price)}
            </Link>
          </li>)}</ul>
          {sales.data.total > 5 && <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft aria-hidden="true" />Previous</Button>
            <span>Page {page} of {pages}</span>
            <Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next<ChevronRight aria-hidden="true" /></Button>
          </div>}
        </>)}
    </div>
    <Separator className="my-3" />
    <div className="mb-2 flex items-center justify-between gap-2">
      <h4 className="text-xs font-medium text-muted-foreground">Nearby amenities</h4>
      <label className="flex items-center gap-2 text-xs">Radius
        <NativeSelect size="sm" value={radius} onChange={(event) => setRadius(Number(event.target.value))}>
          {[100, 500, 1000, 2000, 5000].map((value) => <NativeSelectOption value={value} key={value}>{formatRadius(value)}</NativeSelectOption>)}
        </NativeSelect></label>
    </div>
    {nearby.kind === "loading" && <p role="status" className="text-muted-foreground">Loading nearby amenities…</p>}
    {nearby.kind === "error" && <p role="alert">Nearby data is unavailable. <Button variant="link" size="sm" className="h-auto p-0" type="button" onClick={() => setNearbyRetry((n) => n + 1)}>Try again</Button></p>}
    {nearby.kind === "ready" && <NearbySummary data={nearby.data} />}
  </Card>;
}

export default function ExploreMap({ filters, scope, setScope, selectedBlockId, selectedPlace, onSelectLocation, returnTo, onOpen }) {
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
    else onSelectLocation(null);
  }, [request.kind, blocks, selectedBlockId]);

  // A place in the address ("hawker_centres:Name") is selected, which shows
  // its details and moves the map to it. It comes from a click on the map (kept
  // when switching to Results and back) or from Insights' View on map. An MRT
  // exit matches its own label first, then any exit of a station by name.
  useEffect(() => {
    if (request.kind !== "ready" || !selectedPlace) return;
    const split = selectedPlace.indexOf(":");
    const kind = selectedPlace.slice(0, split);
    const name = selectedPlace.slice(split + 1).trim().toUpperCase();
    const features = request.data.layers[kind]?.geojson.features || [];
    const named = (field) => features.find((item) => String(item.properties[field] || "").trim().toUpperCase() === name);
    const feature = named("label") || (kind === "mrt_exits" ? named("station_name") : undefined);
    if (!feature) {
      onSelectLocation(null);
      return;
    }
    // Already showing it (it was just clicked): keep it as it is.
    setSelected((current) => current?.kind === kind && featureId(current.feature.properties) === featureId(feature.properties)
      ? current : { kind, feature });
  }, [request, selectedPlace]);

  function chooseLocation(value) {
    setSelected(value);
    onSelectLocation(value.kind === "hdb_blocks"
      ? { block: value.feature.properties.block_id }
      : { place: `${value.kind}:${value.feature.properties.label}` });
    window.setTimeout(() => detailRef.current?.focus({ preventScroll: true }), 0);
  }

  const ready = request.kind === "ready";
  const blockRing = selected?.kind === "hdb_blocks" ? blockRadius : null;
  return <div className="grid gap-4">
    {ready && request.data.notices.length > 0 && <div role="status"
      className="flex gap-2 rounded-lg border border-warning-border bg-warning-soft p-3 text-sm text-warning">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div>{request.data.notices.map((notice) => <p key={notice}>{notice}</p>)}</div>
    </div>}
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="grid content-start gap-5 max-lg:contents" aria-label="Map options">
        {ready && <div className="max-lg:order-1"><LayerControls layers={layers} visible={visible} setVisible={setVisible} /></div>}
        <Separator className={ready ? "max-lg:hidden" : "hidden"} />
        <div className="grid gap-1.5 max-lg:order-3">
          <label className="grid gap-1.5"><span className="text-xs font-medium text-muted-foreground">Show blocks</span>
            <NativeSelect value={scope} wrapperClassName="w-full" onChange={(event) => setScope(event.target.value)}>
              <NativeSelectOption value="matching">Matching past sales</NativeSelectOption>
              <NativeSelectOption value="all">All HDB blocks</NativeSelectOption>
            </NativeSelect></label>
          {scope === "all" && <p className="text-xs text-muted-foreground">Showing every available HDB block, including blocks with no recorded sales. Transaction filters do not apply in this view.</p>}
        </div>
        {ready && <div className="max-lg:order-3"><RadiusControl index={radiusIndex} setIndex={setRadiusIndex} /></div>}
        <p className="flex gap-1.5 text-xs text-muted-foreground max-lg:order-3"><CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          Distances are straight-line, not walking distances.</p>
      </aside>
      <div className="relative min-w-0 max-lg:order-2">
        {request.kind === "loading" && <Loading className={MAP_HEIGHT}>Loading map locations…</Loading>}
        {request.kind === "error" && <Problem
          title={request.error.status === 400 ? "Check your filters" : "Map locations are unavailable"}
          actions={<Button type="button" variant="outline" onClick={() => setRetry((n) => n + 1)}>Try again</Button>}>
          {request.error.status === 400 ? request.error.message : "The map could not load. Your search results remain available."}
        </Problem>}
        {ready && blocks.length === 0 && <p className="mb-3 rounded-md border bg-card p-3 text-sm text-muted-foreground">No HDB blocks with mapped coordinates are available in this scope.</p>}
        {ready && <Suspense fallback={<Loading className={MAP_HEIGHT}>Starting map…</Loading>}>
          <MapCanvas layers={layers} visible={visible} selected={selected} onSelect={chooseLocation}
            ringRadius={blockRing} />
        </Suspense>}
        {ready && selected && <div ref={detailRef} tabIndex={-1}
          className="outline-none max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[60svh] max-lg:overflow-y-auto max-lg:rounded-t-2xl max-lg:shadow-[0_-8px_24px_rgba(0,0,0,0.12)] lg:absolute lg:top-4 lg:right-4 lg:max-h-[calc(100%-2rem)] lg:w-80 lg:overflow-y-auto lg:rounded-xl lg:shadow-lg">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close details"
            className="absolute top-2 right-2 z-10" onClick={() => { setSelected(null); onSelectLocation(null); }}>
            <X aria-hidden="true" /></Button>
          {selected.kind === "hdb_blocks" ? <BlockSelection key={selected.feature.properties.block_id}
            selected={selected} scope={scope} filters={filters} returnTo={returnTo} onOpen={onOpen}
            radius={blockRadius} setRadius={setBlockRadius} />
            : <AmenitySelection key={`${selected.kind}-${featureId(selected.feature.properties)}`}
              selected={selected} layers={request.data.layers} onSelect={chooseLocation}
              filters={effectiveFilters} />}
        </div>}
      </div>
    </div>
  </div>;
}
