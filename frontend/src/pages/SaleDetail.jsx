import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { getJson } from "../api";
import { address, formatRadius, money, recorded, saleMonth } from "../format";
import { useSelection } from "../selection";

const MAX_ID = 9223372036854775807n;
const RELATED_PAGE_SIZE = 5;
const AMENITY_TYPES = [
  ["schools", "Schools", "School"],
  ["mrt_exits", "MRT exits", "MRT exit"],
  ["mrt_stations", "MRT stations", null],
  ["hawker_centres", "Hawker centres", "Hawker centre"],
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

function Nearby({ data }) {
  return (
    <>
      <p className="section-help">Within {formatRadius(data.radius_m)}. Distances are geographical, not walking distances.</p>
      {data.location === null && <p className="sale-notice">Block coordinates are unavailable. Nearby results cannot be calculated.</p>}
      {data.notices?.map((notice) => <p className="sale-notice" key={notice}>{notice}</p>)}
      <div className="amenity-grid">
        {AMENITY_TYPES.map(([key, title, kind]) => {
          const summary = data.summary[key];
          const rows = kind === null ? data.stations : data.amenities.filter((item) => item.kind === kind);
          return (
            <section className="amenity-card" key={key} aria-label={title}>
              <h3>{title}</h3>
              <p className="amenity-count">{summary.status === "unavailable"
                ? "Unavailable" : `${recorded(summary.count)} within radius`}</p>
              {summary.status === "partial" && <p className="sale-notice">Partial data. The count may be incomplete.</p>}
              {summary.status !== "unavailable" && (
                <p className="section-help">{key === "mrt_stations" ? "Nearest recorded exit" : "Nearest"}: {summary.nearest_distance_metres === null
                  ? "None within radius" : recorded(Math.round(summary.nearest_distance_metres), " m")}</p>
              )}
              {rows.length > 0 && summary.status !== "unavailable" && (
                <p className="section-help">Showing the closest {Math.min(rows.length, 3)} recorded places.</p>
              )}
              {rows.length > 0 && summary.status !== "unavailable" && (
                <ul className="nearby-list">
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
        })}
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
  const [radius, setRadius] = useState(1000);
  const [relatedPage, setRelatedPage] = useState(1);
  const [detailRetry, setDetailRetry] = useState(0);
  const [nearbyRetry, setNearbyRetry] = useState(0);
  const [relatedRetry, setRelatedRetry] = useState(0);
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

  function backToResults(event) {
    event.preventDefault();
    navigate(from, { state: from === "/compare" ? null : { restoreScroll: true } });
  }

  const selected = ids.includes(Number(saleId));

  return (
    <div className="page-wrap detail-page">
      <Link className="back-link" to={from} onClick={backToResults}>
        ← {from === "/compare" ? "Back to comparison" : "Back to results"}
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
          <p className="eyebrow">Historical resale transaction · Sale #{saleId}</p>
          <h1 tabIndex={-1} ref={headingRef}>{address(detail.data.block)}</h1>
          <p className="detail-subtitle">{detail.data.block.town || "Town not recorded"} · {saleMonth(detail.data.sale.registration_month)}</p>
          <p className="detail-price"><span>Resale price</span><strong>{money(detail.data.sale.resale_price)}</strong></p>
          <p className="section-help">This is a recorded past sale, not a home currently for sale.</p>
          <button className="secondary-button" type="button" aria-pressed={selected} disabled={!selected && full}
            title={!selected && full ? "Four sales are selected. Remove one to add another." : undefined}
            onClick={() => selected ? remove(Number(saleId)) : add(Number(saleId), {
              address: address(detail.data.block), month: saleMonth(detail.data.sale.registration_month),
            })}>
            {selected ? "Remove from comparison" : "Add to comparison"}
          </button>
        </header>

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
            <Fact label="Remaining lease" value={recorded(detail.data.sale.remaining_lease_months, " months")} />
            <Fact label="Lease commenced" value={detail.data.sale.lease_commence_year ?? "Not recorded"} />
            <Fact label="Block number" value={detail.data.block.blk_no || "Not recorded"} />
            <Fact label="Street" value={detail.data.block.street_name || "Not recorded"} />
            <Fact label="Town" value={detail.data.block.town || "Not recorded"} />
            <Fact label="Block ID" value={recorded(detail.data.block.block_id)} />
          </dl>
        </section>

        <section className="detail-section panel" aria-labelledby="property-heading">
          <h2 id="property-heading">Property information</h2>
          {detail.data.property === null ? <p>Property information is not recorded for this block.</p> : (
            <dl className="detail-facts">
              <Fact label="Year completed" value={detail.data.property.year_completed ?? "Not recorded"} />
              <Fact label="Maximum floor" value={recorded(detail.data.property.max_floor_lvl)} />
              <Fact label="Total dwelling units" value={recorded(detail.data.property.total_dwelling_units)} />
              {[["Residential", "residential"], ["Commercial", "commercial"],
                ["Market or hawker centre", "market_hawker"], ["Miscellaneous", "miscellaneous"],
                ["Multi-storey car park", "multistorey_carpark"], ["Precinct pavilion", "precinct_pavilion"]]
                .map(([label, key]) => <Fact key={key} label={label} value={detail.data.property[key] == null
                  ? "Not recorded" : detail.data.property[key] ? "Yes" : "No"} />)}
            </dl>
          )}
        </section>

        <section className="detail-section panel" aria-labelledby="nearby-heading">
          <div className="section-heading"><h2 id="nearby-heading">Nearby amenities</h2>
            <label>Radius <select value={radius} onChange={(event) => setRadius(Number(event.target.value))}>
              {[100, 500, 1000, 2000, 5000].map((value) => <option value={value} key={value}>{formatRadius(value)}</option>)}
            </select></label>
          </div>
          {blockId == null ? <p>Block information is unavailable.</p> : nearby.kind === "loading"
            ? <p role="status">Loading nearby amenities…</p>
            : nearby.kind === "error" ? <SectionError title="Nearby amenities are unavailable" retry={() => setNearbyRetry((n) => n + 1)} />
              : <Nearby data={nearby.data} />}
        </section>

        <section className="detail-section panel" aria-labelledby="related-heading">
          <h2 id="related-heading">Recorded sales at this block</h2>
          {blockId == null ? <p>Block information is unavailable.</p> : related.kind === "loading"
            ? <p role="status">Loading other past sales…</p>
            : related.kind === "error" ? <SectionError title="Other sales are unavailable" retry={() => setRelatedRetry((n) => n + 1)} />
              : <>
                {related.data.total === 0 ? <p>No recorded sales at this block.</p> : <>
                  <p className="section-help">{recorded(related.data.total)} recorded past sales, including this one.</p>
                  <ul className="related-list">{related.data.items.map((item) => (
                    <li key={item.resale_id}>{item.resale_id === Number(saleId) ? (
                      <span>This sale · {saleMonth(item.registration_month)} · {money(item.resale_price)}</span>
                    ) : <Link to={`/sales/${item.resale_id}?${new URLSearchParams({ from })}`}>
                      {saleMonth(item.registration_month)} · {item.flat_type || "Flat type not recorded"} · {money(item.resale_price)}
                    </Link>}</li>
                  ))}</ul>
                  <div className="related-pagination">
                    <button type="button" disabled={relatedPage <= 1} onClick={() => setRelatedPage(relatedPage - 1)}>Previous</button>
                    <span>Page {relatedPage} of {Math.ceil(related.data.total / RELATED_PAGE_SIZE)}</span>
                    <button type="button" disabled={relatedPage >= Math.ceil(related.data.total / RELATED_PAGE_SIZE)}
                      onClick={() => setRelatedPage(relatedPage + 1)}>Next</button>
                  </div>
                </>}
              </>}
        </section>
      </>}
    </div>
  );
}
