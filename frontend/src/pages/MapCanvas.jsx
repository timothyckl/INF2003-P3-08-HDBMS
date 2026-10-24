import { useEffect, useRef, useState } from "react";
import { Map, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";

setWorkerUrl(workerUrl);

const STYLE = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
const COLORS = {
  hdb_blocks: "#146758",
  schools: "#2479a7",
  mrt_exits: "#8a55ae",
  hawker_centres: "#c27b2d",
};
const LAYERS = {
  hdb_blocks: ["hdb-clusters", "hdb-cluster-count", "hdb-points"],
  schools: ["schools-points"],
  mrt_exits: ["mrt-exits-points"],
  hawker_centres: ["hawker-centres-points"],
};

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
      paint: { "circle-color": COLORS[name], "circle-radius": ["step", ["get", "point_count"], 17, 50, 21, 300, 26], "circle-opacity": 0.85 },
    });
    map.addLayer({
      id: "hdb-cluster-count", type: "symbol", source: name,
      filter: ["has", "point_count"],
      layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12 },
      paint: { "text-color": "#ffffff" },
    });
  }
  const id = name === "hdb_blocks" ? "hdb-points" : `${name.replaceAll("_", "-")}-points`;
  map.addLayer({
    id, type: "circle", source: name,
    ...(name === "hdb_blocks" ? { filter: ["!", ["has", "point_count"]] } : {}),
    paint: {
      "circle-color": COLORS[name], "circle-radius": name === "hdb_blocks" ? 7 : 5,
      "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.5,
    },
  });
}

export default function MapCanvas({ layers, visible, selected, onSelect }) {
  const container = useRef(null);
  const mapRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!container.current) return;
    let map;
    try {
      map = new Map({
        container: container.current, style: STYLE,
        center: [103.8198, 1.3521], zoom: 10.5,
      });
      mapRef.current = map;
      map.addControl(new NavigationControl({ showCompass: false }), "top-right");
      map.on("load", () => setReady(true));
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
    for (const name of Object.keys(LAYERS)) {
      const source = map.getSource(name);
      if (source) source.setData(layers[name].geojson);
      else addPoints(map, name, layers[name].geojson);
    }
    if (!map.__hdbmsHandlers) {
      map.__hdbmsHandlers = true;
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
  }, [ready, layers, visible]);

  useEffect(() => {
    const coordinates = selected?.feature?.geometry?.coordinates;
    if (ready && coordinates) mapRef.current?.flyTo({ center: coordinates, zoom: 14, essential: true });
  }, [ready, selected]);

  return <div className="map-canvas-wrap">
    <div className="map-canvas" ref={container} aria-label="Map of HDB blocks and nearby amenities" />
    {failed && <p className="map-canvas-error" role="alert">The interactive map could not start. Use block search to inspect available locations.</p>}
  </div>;
}
