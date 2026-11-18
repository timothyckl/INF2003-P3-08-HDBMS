import { useEffect, useState } from "react";
import { Link } from "react-router";
import { getJson } from "../api";
import { address, formatRadius, money, recorded, saleMonth } from "../format";
import { useSelection } from "../selection";

const FEATURES = [
  ["Residential", "residential"],
  ["Commercial", "commercial"],
  ["Market or hawker centre", "market_hawker"],
  ["Miscellaneous", "miscellaneous"],
  ["Multi-storey car park", "multistorey_carpark"],
  ["Precinct pavilion", "precinct_pavilion"],
];
const AMENITIES = [
  ["Schools", "schools"],
  ["MRT exits", "mrt_exits"],
  ["MRT stations", "mrt_stations"],
  ["Hawker centres", "hawker_centres"],
];
const SUMMARY_METRICS = [
  { label: "Resale price", value: (item) => item.sale.resale_price, format: money,
    delta: (value) => `${value >= 0 ? "+" : "−"}${money(Math.abs(value))}`, best: "min", badge: "Lowest" },
  { label: "Price per m²", value: (item) => item.sale.price_per_sqm, format: money,
    delta: (value) => `${value >= 0 ? "+" : "−"}${money(Math.abs(value))}`, best: "min", badge: "Lowest" },
  { label: "Floor area", value: (item) => item.sale.floor_area_sqm,
    format: (value) => `${recorded(value)} m²`, delta: (value) => `${value >= 0 ? "+" : "−"}${recorded(Math.abs(value))} m²`,
    best: "max", badge: "Largest" },
  { label: "Remaining lease", value: (item) => item.sale.remaining_lease_months,
    format: (value) => `${recorded(value)} months`, delta: (value) => `${value >= 0 ? "+" : "−"}${recorded(Math.abs(value))} months`,
    best: "max", badge: "Longest" },
  { label: "Nearest MRT recorded exit", value: (item) => item.proximity.summary.mrt_stations.nearest_distance_metres,
    format: (value) => `${recorded(Math.round(value))} m`, delta: (value) => `${value >= 0 ? "+" : "−"}${recorded(Math.abs(Math.round(value)))} m`,
    best: "min", badge: "Closest" },
];

function Fact({ label, value }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function flag(value) {
  return value === null || value === undefined ? "Not recorded" : value ? "Yes" : "No";
}

function proximityText(entry) {
  if (entry.status === "unavailable") return "Unavailable";
  if (entry.status === "partial") return `${recorded(entry.count)} recorded (partial data)`;
  return `${recorded(entry.count)} within radius`;
}

function CompareSummary({ items }) {
  return (
    <section className="compare-summary panel" aria-labelledby="compare-summary-heading">
      <div className="compare-summary-heading">
        <div>
          <p className="eyebrow">Quick comparison</p>
          <h2 id="compare-summary-heading">At a glance</h2>
        </div>
        <p>Differences use Sale 1 as the reference. Labels describe the records only.</p>
      </div>
      <div className="compare-summary-scroll" tabIndex={0} role="region" aria-label="Comparison summary">
        <table>
          <thead><tr><th scope="col">Measure</th>
            {items.map((item, index) => <th scope="col" key={item.sale.resale_id}>
              Sale {index + 1}<span>#{item.sale.resale_id}</span>
            </th>)}
          </tr></thead>
          <tbody>{SUMMARY_METRICS.map((metric) => {
            const values = items.map(metric.value);
            const recordedValues = values.filter((value) => value != null);
            const best = recordedValues.length > 0
              ? Math[metric.best](...recordedValues) : null;
            return <tr key={metric.label}><th scope="row">{metric.label}</th>
              {values.map((value, index) => <td key={items[index].sale.resale_id}>
                <strong>{value == null ? "Not recorded" : metric.format(value)}</strong>
                {value != null && value === best && <span className="compare-badge">{metric.badge}</span>}
                {index === 0 ? <small>Reference</small> : value != null && values[0] != null
                  ? <small>{metric.delta(value - values[0])} vs Sale 1</small> : null}
              </td>)}
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>
  );
}

function CompareCard({ item, position, remove }) {
  const { sale, block, property, proximity } = item;
  return (
    <article className="compare-card" aria-label={`Selected sale ${position}: ${sale.resale_id}`}>
      <header className="compare-card-header">
        <p className="eyebrow">Sale {position} · #{sale.resale_id}</p>
        <h2>
          <Link className="sale-card-link" to={`/sales/${sale.resale_id}?${new URLSearchParams({ from: "/compare" })}`}>
            {address(block)}
          </Link>
        </h2>
        <p>{block.town || "Town not recorded"} · {saleMonth(sale.registration_month)}</p>
        <strong className="compare-price">{money(sale.resale_price)}</strong>
        <div className="compare-card-actions">
          <button type="button" onClick={() => remove(sale.resale_id)}
            aria-label={`Remove sale #${sale.resale_id} from comparison`}>Remove</button>
        </div>
      </header>

      <section className="compare-card-section">
        <h3 className="compare-section-heading">Sale facts</h3>
        <dl className="compare-facts">
          <Fact label="Flat type" value={sale.flat_type || "Not recorded"} />
          <Fact label="Floor area" value={recorded(sale.floor_area_sqm, " m²")} />
          <Fact label="Price per m²" value={money(sale.price_per_sqm)} />
          <Fact label="Storey range" value={sale.storey_lower == null || sale.storey_upper == null
            ? "Not recorded" : `${sale.storey_lower}–${sale.storey_upper}`} />
          <Fact label="Flat model" value={sale.flat_model || "Not recorded"} />
          <Fact label="Remaining lease" value={recorded(sale.remaining_lease_months, " months")} />
        </dl>
      </section>

      <section className="compare-card-section">
        <h3 className="compare-section-heading">Block and property</h3>
        <dl className="compare-facts">
          <Fact label="Block ID" value={recorded(block.block_id)} />
          <Fact label="Year completed" value={property?.year_completed ?? "Not recorded"} />
          <Fact label="Maximum floor" value={recorded(property?.max_floor_lvl)} />
          <Fact label="Dwelling units" value={recorded(property?.total_dwelling_units)} />
        </dl>
        {property === null ? <p className="sale-notice">Property information is not recorded for this block.</p> : (
          <details className="compare-more">
            <summary>More property details</summary>
            <dl className="compare-facts">
              {FEATURES.map(([label, key]) => <Fact key={key} label={label} value={flag(property[key])} />)}
            </dl>
          </details>
        )}
      </section>

      <section className="compare-card-section">
        <h3 className="compare-section-heading">Nearby amenities</h3>
        {proximity.location === null && <p className="sale-notice">Block coordinates are unavailable.</p>}
        <dl className="compare-proximity">
          {AMENITIES.map(([label, key]) => {
            const entry = proximity.summary[key];
            return <div key={key}>
              <dt>{label}</dt>
              <dd><strong>{proximityText(entry)}</strong>
                {entry.status !== "unavailable" && <span>{key === "mrt_stations" ? "Nearest recorded exit" : "Nearest"}: {entry.nearest_distance_metres == null
                  ? "none within radius" : recorded(Math.round(entry.nearest_distance_metres), " m")}</span>}
              </dd>
            </div>;
          })}
        </dl>
        {proximity.school_coordinate_coverage?.unmapped > 0 && (
          <p className="section-help">School coordinates: {recorded(proximity.school_coordinate_coverage.mapped)} of {recorded(proximity.school_coordinate_coverage.total)} records available.</p>
        )}
        {proximity.notices?.filter((notice) =>
          proximity.location !== null || notice !== "Block coordinates are unavailable."
        ).map((notice) => <p className="sale-notice" key={notice}>{notice}</p>)}
      </section>
    </article>
  );
}

export default function Compare() {
  const { ids, remove, clear } = useSelection();
  const [radiusDraft, setRadiusDraft] = useState(1000);
  const [radius, setRadius] = useState(1000);
  const [result, setResult] = useState({ kind: "empty" });
  const [retry, setRetry] = useState(0);
  const idsKey = ids.join(",");

  useEffect(() => {
    document.title = "Compare past HDB sales · HDBMS";
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => setRadius(radiusDraft), 300);
    return () => window.clearTimeout(timeout);
  }, [radiusDraft]);

  useEffect(() => {
    if (!idsKey) {
      setResult({ kind: "empty" });
      return;
    }
    const controller = new AbortController();
    setResult({ kind: "loading" });
    getJson(`/api/compare?${new URLSearchParams({ ids: idsKey, radius_m: String(radius) })}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ kind: "ready", data }); })
      .catch(async (error) => {
        if (controller.signal.aborted) return;
        if (error.status !== 404) {
          setResult({ kind: "error", error });
          return;
        }
        const checks = await Promise.all(ids.map(async (id) => {
          try {
            await getJson(`/api/transactions/${id}`, controller.signal);
            return { id, missing: false };
          } catch (saleError) {
            return { id, missing: saleError.status === 404 };
          }
        }));
        if (!controller.signal.aborted) {
          const missing = checks.filter((check) => check.missing).map((check) => check.id);
          setResult(missing.length ? { kind: "missing", ids: missing } : { kind: "error", error });
        }
      });
    return () => controller.abort();
  }, [idsKey, radius, retry]);

  return (
    <div className="page-wrap compare-page">
      <header className="compare-intro">
        <div>
          <h1>Compare past HDB sales</h1>
          <p>See recorded prices, property details and nearby amenities side by side. These are historical transactions, not homes currently for sale.</p>
        </div>
        {ids.length > 0 && <button className="secondary-button" type="button" onClick={clear}>Clear selection</button>}
      </header>

      {ids.length === 0 ? (
        <div className="feedback compare-empty">
          <h2>No sales selected yet</h2>
          <p>Build a side-by-side comparison in three quick steps.</p>
          <ol>
            <li><strong>Search</strong><span>Find recorded sales on Explore.</span></li>
            <li><strong>Select</strong><span>Add up to four relevant sales.</span></li>
            <li><strong>Compare</strong><span>Review prices, property facts and nearby amenities.</span></li>
          </ol>
          <Link className="primary-button compare-explore-link" to="/">Explore past sales</Link>
        </div>
      ) : <>
        <div className="compare-toolbar panel">
          <div>
            <strong>{ids.length} of 4 past sales selected</strong>
            {ids.length === 1 && <p>Add another sale to compare prices and amenities.</p>}
          </div>
          <label className="compare-radius">
            <span>Nearby radius: {formatRadius(radiusDraft)}{radiusDraft !== radius ? " · Updating…" : ""}</span>
            <input type="range" min="100" max="5000" step="100" value={radiusDraft}
              aria-valuetext={formatRadius(radiusDraft)}
              onChange={(event) => setRadiusDraft(Number(event.target.value))} />
          </label>
        </div>
        <p className="section-help compare-distance">Nearest distances are geographical and limited to the selected radius. They do not describe walking routes or MRT station access.</p>

        {result.kind === "loading" && <div className="feedback" role="status">Loading comparison…</div>}
        {result.kind === "error" && <div className="feedback" role="alert">
          <h2>Comparison is unavailable</h2>
          <p>{result.error.status === 400 ? "The selected sale IDs or radius are invalid." : "We could not load the comparison. Your selection is still saved."}</p>
          <button type="button" onClick={() => setRetry((n) => n + 1)}>Try again</button>
        </div>}
        {result.kind === "missing" && <div className="feedback" role="alert">
          <h2>A selected sale is no longer available</h2>
          <p>Your selection is unchanged. Remove the unavailable sale to continue.</p>
          {result.ids.map((id) => <button className="missing-remove" type="button" key={id}
            onClick={() => remove(id)}>Remove sale #{id}</button>)}
        </div>}
        {result.kind === "ready" && <>
          {result.data.items.length > 1 && <CompareSummary items={result.data.items} />}
          {ids.length > 1 && <p className="compare-scroll-hint">Scroll sideways to see all selected sales on smaller screens.</p>}
          <div className="compare-scroll" role="region" aria-label="Selected sale comparison" tabIndex={0}>
            <div className="compare-grid" style={{ "--compare-count": result.data.items.length }}>
              {result.data.items.map((item, index) => <CompareCard key={item.sale.resale_id}
                item={item} position={index + 1} remove={remove} />)}
            </div>
          </div>
          {ids.length === 1 && <p className="compare-add"><Link to="/">Add another sale from Explore</Link></p>}
        </>}
      </>}
    </div>
  );
}
