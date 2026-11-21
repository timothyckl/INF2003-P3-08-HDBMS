import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  RiAddLine, RiArrowLeftLine, RiArrowRightLine, RiArrowRightSLine, RiCheckLine, RiCloseLine, RiShareLine,
} from "react-icons/ri";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { getJson } from "../api";
import { address, formatRadius, leaseLeft, money, recorded, saleMonth } from "../format";
import { MARKERS } from "../mapMarkers";
import { useSelection } from "../selection";

// The map library is large, so the mini map loads after the rest of the page.
const MiniMap = lazy(() => import("./MapCanvas").then((module) => ({ default: module.MiniMap })));

const MAX_ID = 9223372036854775807n;
const RELATED_PAGE_SIZE = 5;
const HISTORY_SIZE = 200;
const LEASE_YEARS = 99;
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
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function SectionError({ title, retry }) {
  return (
    <div className="feedback compact" role="alert">
      <strong>{title}</strong>
      <p>The sale details are still available.</p>
      <button type="button" onClick={retry}>Try again</button>
    </div>
  );
}

function MarkerIcon({ kind }) {
  const { color, Icon } = MARKERS[kind];
  return <span className="marker-icon" style={{ background: color }} aria-hidden="true"><Icon /></span>;
}

function remainingLease(months) {
  return months == null ? "Not recorded" : `${leaseLeft(months)} (${recorded(months)} months)`;
}

// Remaining lease at sale, out of the standard 99-year HDB lease.
function LeaseBar({ sale }) {
  const months = sale.remaining_lease_months;
  if (months == null) return null;
  const share = Math.min(100, Math.max(0, (months / (LEASE_YEARS * 12)) * 100));
  return <div className="lease-bar">
    <p><strong>Remaining lease at sale</strong><span>{leaseLeft(months)} of {LEASE_YEARS}</span></p>
    <div className="lease-track" role="img" aria-label={`${leaseLeft(months)} of a ${LEASE_YEARS}-year lease remained`}>
      <span style={{ width: `${share}%` }} />
    </div>
    {sale.lease_commence_year != null && <p className="lease-years">
      <span>Lease commenced {sale.lease_commence_year}</span>
      <span>Lease ends {sale.lease_commence_year + LEASE_YEARS}</span>
    </p>}
  </div>;
}

const DWELLING_NAMES = {
  "1room": "1-room", "2room": "2-room", "3room": "3-room", "4room": "4-room", "5room": "5-room",
  exec: "Executive", multigen: "Multi-generation", studio_apartment: "Studio apartment", other_room: "Other room",
};
const MIX_COLOURS = ["#3e5c80", "#a9bbd0", "#2b3a4e", "#7c92ac", "#d4dde8", "#5d7799", "#c2cedb"];

// The block's dwelling units by flat type and tenure, as one bar.
function UnitMix({ mix }) {
  if (!mix?.length) return null;
  const total = mix.reduce((sum, item) => sum + item.unit_count, 0);
  const label = (item) => `${DWELLING_NAMES[item.dwelling_type] || item.dwelling_type} ${item.tenure}`;
  return <div className="unit-mix">
    <p><strong>Unit mix · {recorded(total)} dwelling units</strong></p>
    <div className="unit-mix-bar" role="img"
      aria-label={mix.map((item) => `${label(item)}: ${recorded(item.unit_count)}`).join(", ")}>
      {mix.map((item, index) => <span key={label(item)} style={{
        width: `${(item.unit_count / total) * 100}%`, background: MIX_COLOURS[index % MIX_COLOURS.length],
      }} />)}
    </div>
    <ul>{mix.map((item, index) => <li key={label(item)}>
      <span style={{ background: MIX_COLOURS[index % MIX_COLOURS.length] }} aria-hidden="true" />
      {label(item)} · {recorded(item.unit_count)}
    </li>)}</ul>
  </div>;
}

function monthIndex(value) {
  const [year, month] = value.split("-").map(Number);
  return year * 12 + month;
}

// Every recorded sale at the block as a point; the viewed sale is highlighted.
function BlockPriceChart({ sales, currentId }) {
  const points = sales.filter((item) => item.registration_month && item.resale_price != null)
    .sort((a, b) => monthIndex(a.registration_month) - monthIndex(b.registration_month) || a.resale_id - b.resale_id);
  if (points.length < 2) return null;
  const width = 666;
  const height = 120;
  const pad = 14;
  const months = points.map((item) => monthIndex(item.registration_month));
  const prices = points.map((item) => Number(item.resale_price));
  const [firstMonth, lastMonth] = [Math.min(...months), Math.max(...months)];
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  const x = (month) => pad + ((month - firstMonth) / Math.max(1, lastMonth - firstMonth)) * (width - pad * 2);
  const y = (price) => height - pad - ((price - low) / Math.max(1, high - low)) * (height - pad * 2);
  const coordinates = points.map((item, index) => [x(months[index]), y(prices[index]), item]);
  return <figure className="block-chart">
    <svg viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label={`Recorded prices at this block from ${money(low)} to ${money(high)}`}>
      {[0.15, 0.5, 0.85].map((share) => <line key={share} className="block-chart-grid"
        x1={pad} x2={width - pad} y1={height * share} y2={height * share} />)}
      <polyline className="block-chart-line" points={coordinates.map(([px, py]) => `${px},${py}`).join(" ")} />
      {coordinates.map(([px, py, item]) => {
        const current = item.resale_id === currentId;
        return <circle key={item.resale_id} cx={px} cy={py} r={current ? 6 : 4}
          className={current ? "block-chart-point current" : "block-chart-point"}>
          <title>{saleMonth(item.registration_month)} · {money(item.resale_price)}</title>
        </circle>;
      })}
    </svg>
    <figcaption>
      <span>{saleMonth(points[0].registration_month)}</span>
      <span className="block-chart-key"><span aria-hidden="true">●</span> This sale</span>
      <span>Each point = one recorded sale (S$)</span>
      <span>{saleMonth(points.at(-1).registration_month)}</span>
    </figcaption>
  </figure>;
}

function AmenityCard({ type, data }) {
  const [key, title, kind, marker] = type;
  const summary = data.summary[key];
  const rows = kind === null ? data.stations : data.amenities.filter((item) => item.kind === kind);
  const available = summary.status !== "unavailable";
  return (
    <section className="amenity-card" aria-label={title}>
      <div className="amenity-card-head">
        <MarkerIcon kind={marker} />
        <div>
          <h3>{title}</h3>
          {available && <p className="section-help">{key === "mrt_stations" ? "Nearest recorded exit" : "Nearest"}: {summary.nearest_distance_metres === null
            ? "None within radius" : recorded(Math.round(summary.nearest_distance_metres), " m")}</p>}
        </div>
        <p className="amenity-count">{available ? `${recorded(summary.count)} within radius` : "Unavailable"}</p>
      </div>
      {summary.status === "partial" && <p className="sale-notice">Partial data. The count may be incomplete.</p>}
      {rows.length > 0 && available && (
        <ul className="nearby-list" aria-label={`Closest ${Math.min(rows.length, 3)} recorded places`}>
          {rows.slice(0, 3).map((item) => (
            <li key={item.identifier ?? item.name}>
              <span>{item.name}</span>
              <span>{recorded(Math.round(item.distance_metres), " m")}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Nearby({ data, radius, blockId }) {
  return (
    <>
      <p className="section-help">Within {formatRadius(data.radius_m)}. Distances are geographical, not walking distances.</p>
      {data.location === null && <p className="sale-notice">Block coordinates are unavailable. Nearby results cannot be calculated.</p>}
      {data.notices?.map((notice) => <p className="sale-notice" key={notice}>{notice}</p>)}
      {data.location && <div className="mini-map-frame">
        <Suspense fallback={<div className="mini-map" aria-hidden="true" />}>
          <MiniMap location={data.location} amenities={data.amenities} radius={radius}
            label={`Map of this block and the amenities within ${formatRadius(radius)}`} />
        </Suspense>
        <Link className="mini-map-open" to={`/?view=map&map_block=${blockId}`}>Open in map</Link>
      </div>}
      <div className="amenity-grid">
        {AMENITY_TYPES.map((type) => <AmenityCard key={type[0]} type={type} data={data} />)}
      </div>
    </>
  );
}

export default function SaleDetail() {
  const { saleId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { ids, full, add, remove } = useSelection();
  const [detail, setDetail] = useState({ kind: "loading" });
  const [nearby, setNearby] = useState({ kind: "loading" });
  const [related, setRelated] = useState({ kind: "loading" });
  const [history, setHistory] = useState({ kind: "loading" });
  const [radius, setRadius] = useState(1000);
  const [relatedPage, setRelatedPage] = useState(1);
  const [detailRetry, setDetailRetry] = useState(0);
  const [nearbyRetry, setNearbyRetry] = useState(0);
  const [relatedRetry, setRelatedRetry] = useState(0);
  const [shared, setShared] = useState("");
  const headingRef = useRef(null);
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
      ? `${address(detail.data.block)} · Past sale · HDBMS`
      : "Past sale details · HDBMS";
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

  async function shareLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShared("Link copied.");
    } catch {
      setShared("Copy the address from your browser to share this sale.");
    }
  }

  const selected = ids.includes(Number(saleId));
  const relatedPages = related.kind === "ready" ? Math.ceil(related.data.total / RELATED_PAGE_SIZE) : 1;

  return (
    <div className="page-wrap detail-page">
      <Link className="back-link" to={from} onClick={backToResults}>
        <RiArrowLeftLine aria-hidden="true" />{from === "/compare" ? "Back to comparison" : "Back to results"}
      </Link>
      {!valid && <div className="feedback" role="alert"><h1>Invalid sale ID</h1><p>Use a valid past sale link.</p></div>}
      {valid && (detail.kind === "loading" || (detail.kind === "ready" && !detailReady)) && <div className="feedback" role="status">Loading past sale…</div>}
      {valid && detail.kind === "error" && (
        <div className="feedback" role="alert">
          <h1>{detail.error.status === 404 ? "Past sale not found" : "Sale details are unavailable"}</h1>
          <p>{detail.error.status === 404 ? "This historical transaction was not found." : "Try again shortly."}</p>
          {detail.error.status !== 404 && <button type="button" onClick={() => setDetailRetry((n) => n + 1)}>Try again</button>}
        </div>
      )}
      {valid && detailReady && <>
        <header className="detail-overview panel">
          <div>
            <p className="eyebrow">Historical resale transaction · Sale #{saleId}</p>
            <h1 tabIndex={-1} ref={headingRef}>{address(detail.data.block)}</h1>
            <p className="detail-subtitle">{detail.data.block.town || "Town not recorded"} · {saleMonth(detail.data.sale.registration_month)}</p>
          </div>
          <div className="detail-price-block">
            <p className="detail-price"><span>Resale price</span><strong>{money(detail.data.sale.resale_price)}</strong>
              <small>{money(detail.data.sale.price_per_sqm)} per m²</small></p>
            <div className="detail-actions">
              <button className="text-action" type="button" onClick={shareLink}>
                <RiShareLine aria-hidden="true" />Share link
              </button>
              <button className="outline-button" type="button" aria-pressed={selected} disabled={!selected && full}
                title={!selected && full ? "Four sales are selected. Remove one to add another." : undefined}
                onClick={() => selected ? remove(Number(saleId)) : add(Number(saleId), {
                  address: address(detail.data.block), month: saleMonth(detail.data.sale.registration_month),
                })}>
                {selected ? <RiCheckLine aria-hidden="true" /> : <RiAddLine aria-hidden="true" />}
                {selected ? "Remove from comparison" : "Add to comparison"}
              </button>
            </div>
            <p className="visually-hidden" role="status">{shared}</p>
          </div>
        </header>

        <div className="detail-columns">
          <div className="detail-main">
            <section className="detail-section panel" aria-labelledby="sale-facts-heading">
              <h2 id="sale-facts-heading">Sale and block details</h2>
              <dl className="detail-facts">
                <Fact label="Sale month" value={saleMonth(detail.data.sale.registration_month)} />
                <Fact label="Flat type" value={detail.data.sale.flat_type || "Not recorded"} />
                <Fact label="Floor area" value={recorded(detail.data.sale.floor_area_sqm, " m²")} />
                <Fact label="Storey range" value={detail.data.sale.storey_lower == null || detail.data.sale.storey_upper == null
                  ? "Not recorded" : `${recorded(detail.data.sale.storey_lower)}–${recorded(detail.data.sale.storey_upper)}`} />
                <Fact label="Price per m²" value={money(detail.data.sale.price_per_sqm)} />
                <Fact label="Flat model" value={detail.data.sale.flat_model || "Not recorded"} />
                <Fact label="Remaining lease" value={remainingLease(detail.data.sale.remaining_lease_months)} />
                <Fact label="Lease commenced" value={detail.data.sale.lease_commence_year ?? "Not recorded"} />
                <Fact label="Block number" value={detail.data.block.blk_no || "Not recorded"} />
                <Fact label="Street" value={detail.data.block.street_name || "Not recorded"} />
                <Fact label="Town" value={detail.data.block.town || "Not recorded"} />
                <Fact label="Block ID" value={recorded(detail.data.block.block_id)} />
              </dl>
              <LeaseBar sale={detail.data.sale} />
            </section>

            <section className="detail-section panel" aria-labelledby="property-heading">
              <h2 id="property-heading">Property information</h2>
              {detail.data.property === null ? <p>Property information is not recorded for this block.</p> : <>
                <dl className="detail-facts">
                  <Fact label="Year completed" value={detail.data.property.year_completed ?? "Not recorded"} />
                  <Fact label="Maximum floor" value={recorded(detail.data.property.max_floor_lvl)} />
                  <Fact label="Total dwelling units" value={recorded(detail.data.property.total_dwelling_units)} />
                </dl>
                <ul className="property-chips" aria-label="Block uses">
                  {PROPERTY_FLAGS.map(([label, key]) => {
                    const value = detail.data.property[key];
                    const text = value == null ? "Not recorded" : value ? "Yes" : "No";
                    return <li key={key} className={value ? "yes" : undefined}>
                      {value ? <RiCheckLine aria-hidden="true" /> : <RiCloseLine aria-hidden="true" />}
                      {label}: {text}
                    </li>;
                  })}
                </ul>
                <UnitMix mix={detail.data.property.dwelling_mix} />
              </>}
            </section>

            <section className="detail-section panel" aria-labelledby="related-heading">
              <div className="section-heading">
                <h2 id="related-heading">Recorded sales at this block</h2>
                {related.kind === "ready" && related.data.total > 0 && (
                  <p className="section-help">{recorded(related.data.total)} recorded past sales, including this one.</p>
                )}
              </div>
              {blockId == null ? <p>Block information is unavailable.</p> : related.kind === "loading"
                ? <p role="status">Loading other past sales…</p>
                : related.kind === "error" ? <SectionError title="Other sales are unavailable" retry={() => setRelatedRetry((n) => n + 1)} />
                  : <>
                    {related.data.total === 0 ? <p>No recorded sales at this block.</p> : <>
                      {history.kind === "ready" && <BlockPriceChart sales={history.data.items} currentId={Number(saleId)} />}
                      <ul className="related-list">{related.data.items.map((item) => (
                        <li key={item.resale_id}>{item.resale_id === Number(saleId) ? (
                          <span className="related-current">
                            <strong>This sale · {saleMonth(item.registration_month)} · {money(item.resale_price)}</strong>
                            <span className="viewing-chip">Viewing</span>
                          </span>
                        ) : <Link to={`/sales/${item.resale_id}?${new URLSearchParams({ from })}`}>
                          <span>{saleMonth(item.registration_month)} · {item.flat_type || "Flat type not recorded"} · {money(item.resale_price)}</span>
                          <RiArrowRightSLine aria-hidden="true" />
                        </Link>}</li>
                      ))}</ul>
                      <div className="related-pagination">
                        <button type="button" disabled={relatedPage <= 1} onClick={() => setRelatedPage(relatedPage - 1)}>Previous</button>
                        <span>Page {relatedPage} of {relatedPages}</span>
                        <button type="button" disabled={relatedPage >= relatedPages}
                          onClick={() => setRelatedPage(relatedPage + 1)}>Next<RiArrowRightLine aria-hidden="true" /></button>
                      </div>
                    </>}
                  </>}
            </section>
          </div>

          <section className="detail-section detail-nearby panel" aria-labelledby="nearby-heading">
            <h2 id="nearby-heading">Nearby amenities</h2>
            <div className="radius-segments" role="group" aria-label="Nearby radius">
              {RADII.map((value) => <button type="button" key={value} aria-pressed={radius === value}
                onClick={() => setRadius(value)}>{formatRadius(value)}</button>)}
            </div>
            {blockId == null ? <p>Block information is unavailable.</p> : nearby.kind === "loading"
              ? <p role="status">Loading nearby amenities…</p>
              : nearby.kind === "error" ? <SectionError title="Nearby amenities are unavailable" retry={() => setNearbyRetry((n) => n + 1)} />
                : <Nearby data={nearby.data} radius={radius} blockId={blockId} />}
          </section>
        </div>
      </>}
    </div>
  );
}
