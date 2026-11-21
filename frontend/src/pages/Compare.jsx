import { useEffect, useState } from "react";
import { RiAddLine, RiCloseLine, RiInformationLine, RiShareLine } from "react-icons/ri";
import { Link, useNavigate, useSearchParams } from "react-router";
import { getJson } from "../api";
import { address, formatRadius, leaseLeft, money, recorded, saleMonth } from "../format";
import { MARKERS } from "../mapMarkers";
import { useSelection } from "../selection";

const LIMIT = 4;
const FEATURES = [
  ["Residential", "residential"],
  ["Commercial", "commercial"],
  ["Market or hawker centre", "market_hawker"],
  ["Miscellaneous", "miscellaneous"],
  ["Multi-storey car park", "multistorey_carpark"],
  ["Precinct pavilion", "precinct_pavilion"],
];
const AMENITIES = [
  ["Schools", "schools", "schools"],
  ["MRT exits", "mrt_exits", "mrt_exits"],
  ["MRT stations", "mrt_stations", "mrt_exits"],
  ["Hawker centres", "hawker_centres", "hawker_centres"],
];
const signed = (value, text) => `${value >= 0 ? "+" : "−"}${text(Math.abs(value))}`;
const SUMMARY_METRICS = [
  { label: "Resale price", value: (item) => item.sale.resale_price, format: money,
    delta: (value) => signed(value, money), best: "min", badge: "Lowest" },
  { label: "Price per m²", value: (item) => item.sale.price_per_sqm, format: money,
    delta: (value) => signed(value, money), best: "min", badge: "Lowest" },
  { label: "Floor area", value: (item) => item.sale.floor_area_sqm,
    format: (value) => `${recorded(value)} m²`, delta: (value) => signed(value, (v) => `${recorded(v)} m²`),
    best: "max", badge: "Largest" },
  { label: "Remaining lease", value: (item) => item.sale.remaining_lease_months,
    format: (value) => `${recorded(value)} months`, detail: (value) => leaseLeft(value),
    delta: (value) => signed(value, (v) => `${recorded(v)} months`), best: "max", badge: "Longest" },
  { label: "Nearest MRT recorded exit", help: "Straight-line, to the nearest exit",
    value: (item) => item.proximity.summary.mrt_stations.nearest_distance_metres,
    format: (value) => `${recorded(Math.round(value))} m`,
    delta: (value) => signed(value, (v) => `${recorded(Math.round(v))} m`), best: "min", badge: "Closest", bar: false },
];

function flag(value) {
  return value === null || value === undefined ? "Not recorded" : value ? "Yes" : "No";
}

function proximityText(entry) {
  if (entry.status === "unavailable") return "Unavailable";
  if (entry.status === "partial") return `${recorded(entry.count)} recorded (partial data)`;
  return `${recorded(entry.count)} within radius`;
}

function nearestText(key, entry) {
  if (entry.status === "unavailable") return null;
  const label = key === "mrt_stations" ? "Nearest recorded exit" : "Nearest";
  return `${label}: ${entry.nearest_distance_metres == null
    ? "none within radius" : recorded(Math.round(entry.nearest_distance_metres), " m")}`;
}

// One table row; `cells` holds each sale's text, used to find differences.
// When highlighting, rows that match are hidden and cells unlike Sale 1's are tinted.
function Row({ label, help, cells, render, highlight, extraColumns }) {
  const keys = cells.map((cell) => JSON.stringify(cell));
  if (highlight && new Set(keys).size === 1) return null;
  return <tr>
    <th scope="row">{label}{help && <small>{help}</small>}</th>
    {cells.map((cell, index) => <td key={index}
      className={highlight && index > 0 && keys[index] !== keys[0] ? "differs" : undefined}>
      {render ? render(cell, index) : cell}</td>)}
    {extraColumns > 0 && <td colSpan={extraColumns} />}
  </tr>;
}

function SectionRow({ title, note, columns }) {
  return <tr className="compare-section-row">
    <th scope="rowgroup" colSpan={columns}>{title}{note && <span>{note}</span>}</th>
  </tr>;
}

function SaleHeader({ item, position, remove }) {
  const { sale, block } = item;
  return <th scope="col" className={position === 1 ? "reference" : undefined}>
    <div className="compare-head-top">
      <span className="eyebrow">Sale {position} · #{sale.resale_id}</span>
      <button type="button" className="compare-remove" onClick={() => remove(sale.resale_id)}
        aria-label={`Remove sale #${sale.resale_id} from comparison`}><RiCloseLine aria-hidden="true" />Remove</button>
    </div>
    <Link className="sale-card-link" to={`/sales/${sale.resale_id}?${new URLSearchParams({ from: "/compare" })}`}>
      {address(block)}
    </Link>
    <span className="compare-head-meta">{block.town || "Town not recorded"} · {saleMonth(sale.registration_month)}</span>
    <strong className="compare-price">{money(sale.resale_price)}</strong>
    {position === 1 && <span className="reference-chip">Reference</span>}
  </th>;
}

function CompareTable({ items, remove, radius, highlight }) {
  const empty = LIMIT - items.length;
  const columns = items.length + 1 + (empty > 0 ? 1 : 0);
  const rowProps = { highlight, extraColumns: empty > 0 ? 1 : 0 };
  const [moreOpen, setMoreOpen] = useState(false);
  const facts = (read) => items.map(read);
  const coverage = items.map((item) => item.proximity.school_coordinate_coverage).find((value) => value?.unmapped > 0);
  const notices = items.flatMap((item, index) => (item.proximity.location === null
    ? [`Sale ${index + 1}: block coordinates are unavailable.`]
    : (item.proximity.notices || []).map((notice) => `Sale ${index + 1}: ${notice}`)));
  return <div className="compare-table-wrap panel" role="region" aria-label="Selected sale comparison" tabIndex={0}>
    <table className="compare-table">
      <thead><tr>
        <th scope="col" className="compare-corner">
          <span className="eyebrow">Selected sales</span>
          <small>Sale 1 is the reference for differences. Selection order sets Sale 1–4.</small>
        </th>
        {items.map((item, index) => <SaleHeader key={item.sale.resale_id} item={item} position={index + 1} remove={remove} />)}
        {empty > 0 && <th scope="col" className="compare-add-column">
          <Link to="/"><RiAddLine aria-hidden="true" /><strong>Add a sale</strong><span>from Explore</span></Link>
        </th>}
      </tr></thead>
      <tbody>
        {SUMMARY_METRICS.map((metric) => {
          const values = items.map(metric.value).map((value) => (value == null ? null : Number(value)));
          const recordedValues = values.filter((value) => value != null);
          const best = items.length > 1 && recordedValues.length > 0 ? Math[metric.best](...recordedValues) : null;
          const largest = Math.max(...recordedValues, 0);
          return <Row key={metric.label} label={metric.label} help={metric.help} cells={values} {...rowProps}
            render={(value, index) => value == null ? <strong>Not recorded</strong> : <>
              <strong>{metric.format(value)}</strong>
              {value === best && <span className="compare-badge">{metric.badge}</span>}
              {index === 0 ? <small className="reference-note">Reference</small> : values[0] != null
                ? <small>{metric.delta(value - values[0])} vs Sale 1</small> : null}
              {metric.detail && <small>{metric.detail(value)}</small>}
              {metric.bar !== false && largest > 0 && <span className="compare-bar" aria-hidden="true">
                <span style={{ width: `${(value / largest) * 100}%` }} />
              </span>}
            </>} />;
        })}

        <SectionRow title="Sale facts" columns={columns} />
        <Row label="Flat type" cells={facts((item) => item.sale.flat_type || "Not recorded")} {...rowProps} />
        <Row label="Storey range" cells={facts(({ sale }) => (sale.storey_lower == null || sale.storey_upper == null
          ? "Not recorded" : `${sale.storey_lower}–${sale.storey_upper}`))} {...rowProps} />
        <Row label="Flat model" cells={facts((item) => item.sale.flat_model || "Not recorded")} {...rowProps} />

        <SectionRow title="Block and property" columns={columns} />
        <Row label="Block ID" cells={facts((item) => `#${recorded(item.block.block_id)}`)} {...rowProps} />
        <Row label="Year completed" cells={facts((item) => item.property?.year_completed ?? "Not recorded")} {...rowProps} />
        <Row label="Maximum floor" cells={facts((item) => recorded(item.property?.max_floor_lvl))} {...rowProps} />
        <Row label="Dwelling units" cells={facts((item) => recorded(item.property?.total_dwelling_units))} {...rowProps} />
        {items.some((item) => item.property === null) && (
          <Row label="Property information" cells={facts((item) => (item.property === null
            ? "Property information is not recorded for this block." : "Recorded"))} {...rowProps} />
        )}
        <tr className="compare-more-row"><td colSpan={columns}>
          <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
            More property details <span>{FEATURES.map(([label]) => label).join(" · ")}</span>
          </button>
        </td></tr>
        {moreOpen && FEATURES.map(([label, key]) => <Row key={key} label={label}
          cells={facts((item) => (item.property === null ? "Not recorded" : flag(item.property[key])))} {...rowProps} />)}

        <SectionRow title={`Nearby amenities · within ${formatRadius(radius)}`} columns={columns}
          note="Counts exits and stations separately" />
        {AMENITIES.map(([label, key, marker]) => {
          const { color, Icon } = MARKERS[marker];
          return <Row key={key} label={<span className="compare-amenity-label">
            <span className="marker-icon" style={{ background: color }} aria-hidden="true"><Icon /></span>{label}
          </span>} cells={facts((item) => [proximityText(item.proximity.summary[key]), nearestText(key, item.proximity.summary[key])])}
            {...rowProps} render={([count, nearest]) => <><strong>{count}</strong>{nearest && <small>{nearest}</small>}</>} />;
        })}
      </tbody>
    </table>
    {(coverage || notices.length > 0) && <div className="compare-notes">
      {coverage && <p><RiInformationLine aria-hidden="true" />School coordinates: {recorded(coverage.mapped)} of {recorded(coverage.total)} records available.</p>}
      {notices.map((notice) => <p key={notice}><RiInformationLine aria-hidden="true" />{notice}</p>)}
    </div>}
  </div>;
}

export default function Compare() {
  const { ids, remove, clear, replace } = useSelection();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [radiusDraft, setRadiusDraft] = useState(1000);
  const [radius, setRadius] = useState(1000);
  const [highlight, setHighlight] = useState(false);
  const [result, setResult] = useState({ kind: "empty" });
  const [retry, setRetry] = useState(0);
  const [copied, setCopied] = useState("");
  const idsKey = ids.join(",");

  useEffect(() => {
    document.title = "Compare past HDB sales · HDBMS";
  }, []);

  // A shared link (/compare?ids=4,1,2) replaces the current selection once.
  useEffect(() => {
    const shared = params.get("ids");
    if (shared === null) return;
    replace(shared.split(",").map(Number));
    navigate("/compare", { replace: true });
  }, [params]);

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

  async function copyLink() {
    const link = `${window.location.origin}/compare?ids=${idsKey}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied("Comparison link copied.");
    } catch {
      setCopied(`Copy this link to share the comparison: ${link}`);
    }
  }

  return (
    <div className="page-wrap compare-page">
      <header className="page-intro">
        <div>
          <h1>Compare past HDB sales</h1>
        </div>
        {ids.length > 0 && <div className="page-actions">
          <button className="text-action" type="button" onClick={copyLink}><RiShareLine aria-hidden="true" />Copy comparison link</button>
          <button className="outline-button" type="button" onClick={clear}>Clear selection</button>
        </div>}
        <p className="visually-hidden" role="status">{copied}</p>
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
            <span className="compare-radius-scale" aria-hidden="true"><span>100 m</span><span>5 km · step 100 m</span></span>
          </label>
          <label className="switch-field">
            <input type="checkbox" role="switch" checked={highlight} onChange={(event) => setHighlight(event.target.checked)} />
            Highlight differences only
          </label>
          <p className="compare-distance"><RiInformationLine aria-hidden="true" />Nearest distances are geographical and limited to the selected radius. They do not describe walking routes or MRT station access.</p>
        </div>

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
          {ids.length > 1 && <p className="compare-scroll-hint">Scroll sideways to see all selected sales on smaller screens.</p>}
          <CompareTable items={result.data.items} remove={remove} radius={radius} highlight={highlight} />
          {ids.length === 1 && <p className="compare-add"><Link to="/">Add another sale from Explore</Link></p>}
        </>}
      </>}
    </div>
  );
}
