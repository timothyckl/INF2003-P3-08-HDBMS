import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { LngLatBounds, Map, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { cn } from "@/lib/utils";
import { MAP_HEIGHT, MARKERS } from "../mapMarkers";

setWorkerUrl(workerUrl);

const STYLE = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
const MARKER_SIZE = { hdb_blocks: 26, schools: 22, mrt_exits: 22, hawker_centres: 22 };
const PIXEL_RATIO = 2;
// Amenity icons appear from about town level and sit under the HDB clusters,
// so they never cover a cluster's count.
const AMENITY_MIN_ZOOM = 13;
const LAYERS = {
  hdb_blocks: ["hdb-clusters", "hdb-cluster-count", "hdb-points"],
  schools: ["schools-points"],
  mrt_exits: ["mrt-exits-points"],
  hawker_centres: ["hawker-centres-points"],
};
const POINT_LAYERS = Object.values(LAYERS).map((ids) => ids.at(-1));
const KIND_OF_LAYER = Object.fromEntries(Object.entries(LAYERS).map(([kind, ids]) => [ids.at(-1), kind]));
// Each marker's own id, so the hovered and selected ones can be found again.
const FEATURE_KEY = { hdb_blocks: "block_id", schools: "school_id", mrt_exits: "source_id", hawker_centres: "source_id" };
// A selected marker is a little bigger; hovering grows it a little more.
const SELECTED_SIZE = 1.06;
const HOVER_SIZE = 1.15;
const GROW_MS = 150;

// The base map's style and tiles come from the internet; the markers do not.
// A failed request leaves the base map blank, so say why instead.
const OFFLINE = "Map tiles are unavailable offline. Connect to the internet to see streets and place names.";

function svgMarkup(element) {
  const holder = document.createElement("div");
  const root = createRoot(holder);
  flushSync(() => root.render(element));
  const markup = holder.innerHTML;
  root.unmount();
  return markup;
}

// MapLibre draws images, not React components, so each marker becomes one SVG image.
function addMarkerImage(map, name) {
  const { color, Icon } = MARKERS[name];
  const size = MARKER_SIZE[name];
  const iconSize = Math.round(size * 0.6);
  const offset = (size - iconSize) / 2;
  const icon = svgMarkup(<Icon size={iconSize} color="#ffffff" strokeWidth={2.5} x={offset} y={offset} />);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size * PIXEL_RATIO}" height="${size * PIXEL_RATIO}" viewBox="0 0 ${size} ${size}">`
    + `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1}" fill="${color}" stroke="#ffffff" stroke-width="1.5"/>${icon}</svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return image.decode().then(() => map.addImage(`marker-${name}`, image, { pixelRatio: PIXEL_RATIO }));
}

function addPoints(map, name, collection) {
  map.addSource(name, {
    type: "geojson",
    data: collection,
    ...(name === "hdb_blocks" ? { cluster: true, clusterMaxZoom: 14, clusterRadius: 45 } : {}),
  });
  if (name === "hdb_blocks") {
    map.addLayer({
      id: "hdb-clusters", type: "circle", source: name,
      filter: ["has", "point_count"],
      paint: { "circle-color": MARKERS[name].color, "circle-radius": ["step", ["get", "point_count"], 17, 50, 21, 300, 26], "circle-opacity": 0.85 },
    });
    map.addLayer({
      id: "hdb-cluster-count", type: "symbol", source: name,
      filter: ["has", "point_count"],
      layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12 },
      paint: { "text-color": "#ffffff" },
    });
  }
  const blocks = name === "hdb_blocks";
  const id = blocks ? "hdb-points" : `${name.replaceAll("_", "-")}-points`;
  map.addLayer({
    id, type: "symbol", source: name,
    ...(blocks ? { filter: ["!", ["has", "point_count"]] } : { minzoom: AMENITY_MIN_ZOOM }),
    layout: { "icon-image": `marker-${name}`, "icon-allow-overlap": true, "icon-ignore-placement": true },
  }, !blocks && map.getLayer("hdb-clusters") ? "hdb-clusters" : undefined);
}

// The hovered and selected markers are drawn again, larger, on a small layer
// above the others. Redrawing two points each frame keeps the growth smooth.
function showFocus(map, focus, visible) {
  const features = [];
  const { hover, selected } = focus;
  const same = (a, b) => a && b && a.kind === b.kind && a.id === b.id;
  if (selected && visible[selected.kind] && !same(selected, hover)) {
    features.push({ type: "Feature", geometry: selected.geometry,
      properties: { image: `marker-${selected.kind}`, size: SELECTED_SIZE } });
  }
  if (hover && visible[hover.kind]) {
    features.push({ type: "Feature", geometry: hover.geometry,
      properties: { image: `marker-${hover.kind}`, size: hover.size } });
  }
  const data = { type: "FeatureCollection", features };
  if (map.getSource("focus")) {
    map.getSource("focus").setData(data);
    return;
  }
  map.addSource("focus", { type: "geojson", data });
  map.addLayer({
    id: "focus-points", type: "symbol", source: "focus",
    layout: { "icon-image": ["get", "image"], "icon-size": ["get", "size"],
      "icon-allow-overlap": true, "icon-ignore-placement": true },
  });
}

function fitToPoints(map, layers, visible) {
  const bounds = new LngLatBounds();
  for (const name of Object.keys(LAYERS)) {
    if (!visible[name]) continue;
    for (const feature of layers[name].geojson.features) bounds.extend(feature.geometry.coordinates);
  }
  if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 40, maxZoom: 16, duration: 0 });
}


// The dashed nearby radius around the selected block, below the markers.
function showRing(map, centre, radius) {
  const data = centre && radius
    ? { type: "Feature", geometry: { type: "Polygon", coordinates: [circleRing(centre, radius)] }, properties: {} }
    : { type: "FeatureCollection", features: [] };
  if (map.getSource("ring")) {
    map.getSource("ring").setData(data);
    return;
  }
  map.addSource("ring", { type: "geojson", data });
  const below = map.getLayer("hdb-clusters") ? "hdb-clusters" : undefined;
  map.addLayer({ id: "ring-fill", type: "fill", source: "ring", paint: { "fill-color": "#2563eb", "fill-opacity": 0.08 } }, below);
  map.addLayer({
    id: "ring-line", type: "line", source: "ring",
    paint: { "line-color": "#2563eb", "line-width": 1.5, "line-dasharray": [3, 2] },
  }, below);
}

export default function MapCanvas({ layers, visible, selected, onSelect, ringRadius = null }) {
  const container = useRef(null);
  const mapRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  const visibleRef = useRef(visible);
  const shownData = useRef({});
  // hover: { kind, id, geometry, feature, size, rest, target }; selected: { kind, id, geometry }.
  const focus = useRef({ hover: null, selected: null, frame: 0 });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [offline, setOffline] = useState(false);
  onSelectRef.current = onSelect;
  visibleRef.current = visible;

  useEffect(() => {
    if (!container.current) return;
    let map;
    try {
      map = new Map({
        container: container.current, style: STYLE,
        center: [103.8198, 1.3521], zoom: 10.5,
      });
      mapRef.current = map;
      map.on("error", () => setOffline(true));
      // Top left: the selected place's details panel covers the top right.
      map.addControl(new NavigationControl({ showCompass: false }), "top-left");
      map.on("load", () => {
        Promise.all(Object.keys(MARKERS).map((name) => addMarkerImage(map, name)))
          .then(() => setReady(true))
          .catch(() => { if (mapRef.current === map) setFailed(true); });
      });
    } catch {
      setFailed(true);
    }
    return () => {
      cancelAnimationFrame(focus.current.frame);
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    // New block data means a new search; amenity-only changes come from the radius slider.
    const newSearch = shownData.current.hdb_blocks !== layers.hdb_blocks.geojson;
    for (const name of Object.keys(LAYERS)) {
      const data = layers[name].geojson;
      if (shownData.current[name] === data) continue;
      shownData.current[name] = data;
      const source = map.getSource(name);
      if (source) source.setData(data);
      else addPoints(map, name, data);
    }
    if (newSearch) fitToPoints(map, layers, visibleRef.current);
    showFocus(map, focus.current, visibleRef.current);
    map.moveLayer("focus-points");
    if (!map.__hdbmsHandlers) {
      map.__hdbmsHandlers = true;
      const redraw = () => showFocus(map, focus.current, visibleRef.current);
      // Eases the hovered marker towards its target size, then forgets it once shrunk.
      const grow = () => {
        const hover = focus.current.hover;
        cancelAnimationFrame(focus.current.frame);
        if (!hover) return redraw();
        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        const from = hover.size;
        const start = performance.now();
        const step = (now) => {
          const t = reduced ? 1 : Math.min(1, (now - start) / GROW_MS);
          hover.size = from + (hover.target - from) * (1 - (1 - t) ** 2);
          if (t === 1 && hover.target === hover.rest && focus.current.hover === hover) focus.current.hover = null;
          redraw();
          if (t < 1) focus.current.frame = requestAnimationFrame(step);
        };
        focus.current.frame = requestAnimationFrame(step);
      };
      map.on("mousemove", (event) => {
        const ids = [...POINT_LAYERS, "focus-points"].filter((id) => map.getLayer(id));
        const hits = map.queryRenderedFeatures(event.point, { layers: ids });
        const current = focus.current.hover;
        // Over the enlarged copy: still hovering the same marker.
        if (hits[0]?.layer.id === "focus-points" && current && current.target === HOVER_SIZE) return;
        const hit = hits.find((item) => item.layer.id !== "focus-points");
        const kind = hit && KIND_OF_LAYER[hit.layer.id];
        const id = kind && hit.properties[FEATURE_KEY[kind]];
        if (current && kind === current.kind && id === current.id) {
          if (current.target !== HOVER_SIZE) { current.target = HOVER_SIZE; grow(); }
          return;
        }
        if (!hit) {
          if (current && current.target !== current.rest) { current.target = current.rest; grow(); }
          return;
        }
        const selected = focus.current.selected;
        const rest = selected && selected.kind === kind && selected.id === id ? SELECTED_SIZE : 1;
        focus.current.hover = { kind, id, geometry: hit.geometry, feature: hit, size: rest, rest, target: HOVER_SIZE };
        grow();
      });
      map.on("mouseout", () => {
        const current = focus.current.hover;
        if (current) { current.target = current.rest; grow(); }
      });
      // The enlarged copy can be clicked like the marker it covers.
      map.on("click", "focus-points", () => {
        const current = focus.current.hover;
        if (current) onSelectRef.current({ kind: current.kind, feature: current.feature });
      });
      map.on("mouseenter", "focus-points", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "focus-points", () => { map.getCanvas().style.cursor = ""; });
      map.on("click", "hdb-clusters", async (event) => {
        const feature = event.features?.[0];
        if (!feature) return;
        const zoom = await map.getSource("hdb_blocks").getClusterExpansionZoom(feature.properties.cluster_id);
        map.easeTo({ center: feature.geometry.coordinates, zoom });
      });
      for (const [name, ids] of Object.entries(LAYERS)) {
        const pointLayer = ids.at(-1);
        map.on("click", pointLayer, (event) => {
          const feature = event.features?.[0];
          if (feature) onSelectRef.current({ kind: name, feature });
        });
        map.on("mouseenter", pointLayer, () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", pointLayer, () => { map.getCanvas().style.cursor = ""; });
      }
      map.on("mouseenter", "hdb-clusters", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "hdb-clusters", () => { map.getCanvas().style.cursor = ""; });
    }
  }, [ready, layers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const [name, ids] of Object.entries(LAYERS)) {
      for (const id of ids) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible[name] ? "visible" : "none");
      }
    }
    showFocus(map, focus.current, visible);
  }, [ready, layers, visible]);

  useEffect(() => {
    const coordinates = selected?.feature?.geometry?.coordinates;
    if (ready && coordinates) mapRef.current?.flyTo({ center: coordinates, zoom: 14, essential: true });
    const chosen = selected?.feature
      ? { kind: selected.kind, id: selected.feature.properties[FEATURE_KEY[selected.kind]], geometry: selected.feature.geometry }
      : null;
    focus.current.selected = chosen;
    const hover = focus.current.hover;
    if (hover) hover.rest = chosen && chosen.kind === hover.kind && chosen.id === hover.id ? SELECTED_SIZE : 1;
    if (ready && mapRef.current) showFocus(mapRef.current, focus.current, visibleRef.current);
  }, [ready, selected]);

  useEffect(() => {
    const map = mapRef.current;
    if (ready && map) showRing(map, selected?.feature?.geometry?.coordinates, ringRadius);
  }, [ready, layers, selected, ringRadius]);

  return <div className={cn("relative min-w-0 overflow-hidden rounded-xl border bg-muted", MAP_HEIGHT)}>
    <div className="size-full" ref={container} aria-label="Map of HDB blocks and nearby amenities" />
    {failed
      ? <p className="absolute inset-x-3 bottom-3 z-[2] m-0 rounded-md border bg-background p-3 text-sm text-warning" role="alert">The interactive map could not start. Use block search to inspect available locations.</p>
      : offline && <p className="absolute inset-x-3 bottom-3 z-[2] m-0 rounded-md border bg-background p-3 text-sm text-warning" role="status">{OFFLINE} Block search still works.</p>}
  </div>;
}

const MINI_KINDS = { School: "schools", "MRT exit": "mrt_exits", "Hawker centre": "hawker_centres" };
const METRES_PER_DEGREE = 111320;

// A circle of the given radius as a closed ring of [longitude, latitude] points.
function circleRing([longitude, latitude], metres, steps = 72) {
  const north = metres / METRES_PER_DEGREE;
  const east = north / Math.cos((latitude * Math.PI) / 180);
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = (index / steps) * 2 * Math.PI;
    return [longitude + east * Math.cos(angle), latitude + north * Math.sin(angle)];
  });
}

function miniData(location, amenities, radius) {
  const centre = [location.longitude, location.latitude];
  const ring = circleRing(centre, radius);
  return {
    points: {
      type: "FeatureCollection",
      features: [
        ...amenities.filter((item) => MINI_KINDS[item.kind] && item.longitude != null).map((item) => ({
          type: "Feature", properties: { kind: MINI_KINDS[item.kind] },
          geometry: { type: "Point", coordinates: [item.longitude, item.latitude] },
        })),
        { type: "Feature", properties: { kind: "hdb_blocks" }, geometry: { type: "Point", coordinates: centre } },
      ],
    },
    bounds: ring.reduce((bounds, point) => bounds.extend(point), new LngLatBounds(centre, centre)),
  };
}

// A small, non-interactive map of one block, its radius and the amenities in it.
export function MiniMap({ location, amenities, radius, label }) {
  const container = useRef(null);
  const mapRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!container.current) return undefined;
    let map;
    try {
      map = new Map({
        container: container.current, style: STYLE, interactive: false,
        center: [location.longitude, location.latitude], zoom: 14, attributionControl: { compact: true },
      });
      mapRef.current = map;
      map.on("error", () => setOffline(true));
      map.on("load", () => {
        Promise.all(Object.keys(MARKERS).map((name) => addMarkerImage(map, name)))
          .then(() => setReady(true))
          .catch(() => { if (mapRef.current === map) setFailed(true); });
      });
    } catch {
      setFailed(true);
    }
    return () => {
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const data = miniData(location, amenities, radius);
    showRing(map, [location.longitude, location.latitude], radius);
    if (map.getSource("points")) {
      map.getSource("points").setData(data.points);
    } else {
      map.addSource("points", { type: "geojson", data: data.points });
      map.addLayer({
        id: "points", type: "symbol", source: "points",
        layout: {
          "icon-image": ["concat", "marker-", ["get", "kind"]],
          "icon-size": ["case", ["==", ["get", "kind"], "hdb_blocks"], 1.15, 0.8],
          "icon-allow-overlap": true, "icon-ignore-placement": true,
          "symbol-sort-key": ["case", ["==", ["get", "kind"], "hdb_blocks"], 1, 0],
        },
      });
    }
    map.fitBounds(data.bounds, { padding: 14, duration: 0 });
  }, [ready, location, amenities, radius]);

  return <div className="relative h-56 w-full overflow-hidden rounded-lg bg-muted" role="img" aria-label={label}>
    <div className="size-full" ref={container} />
    {failed
      ? <p className="absolute inset-x-3 bottom-3 z-[2] m-0 rounded-md border bg-background p-3 text-sm text-warning">The map could not start. The lists below still show every nearby place.</p>
      : offline && <p className="absolute inset-x-3 bottom-3 z-[2] m-0 rounded-md border bg-background p-3 text-sm text-warning" role="status">{OFFLINE} The lists below still show every nearby place.</p>}
  </div>;
}
