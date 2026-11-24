import { useEffect, useState } from "react";
import { RiArrowLeftLine, RiArrowRightLine } from "react-icons/ri";
import { Link, useSearchParams } from "react-router";
import { getJson } from "../api";
import { address, displayName, leaseLeft, money, recorded } from "../format";
import { FILTER_NAMES } from "../TransactionFilters";

const PROFILES = [
  ["balanced", "Balanced", "A broad mix of price, lease and nearby places."],
  ["affordability", "Lower historical prices", "Give recorded price per m² the most influence."],
  ["mrt", "MRT access", "Give distance to the nearest MRT exit the most influence."],
  ["amenities", "Schools and food", "Give nearby schools and hawker centres more influence."],
];
const PROFILE_WEIGHTS = {
  balanced: { price: 30, lease: 20, mrt: 20, school: 15, hawker: 15 },
  affordability: { price: 60, lease: 15, mrt: 10, school: 5, hawker: 10 },
  mrt: { price: 20, lease: 10, mrt: 50, school: 10, hawker: 10 },
  amenities: { price: 20, lease: 10, mrt: 20, school: 25, hawker: 25 },
};
const DEFAULT_WEIGHTS = PROFILE_WEIGHTS.balanced;
const WEIGHT_LABELS = {
  price: "Lower historical price per m²",
  lease: "More remaining lease at sale",
  mrt: "Nearer MRT exit",
  school: "Nearer school",
  hawker: "Nearer hawker centre",
};

function filterParameters(params) {
  const filters = new URLSearchParams();
  for (const name of FILTER_NAMES) {
    if (params.has(name)) filters.set(name, params.get(name));
  }
  return filters;
}

function readWeights(params, profile = "balanced") {
  const defaults = PROFILE_WEIGHTS[profile] || DEFAULT_WEIGHTS;
  return Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((name) => {
    const raw = params.get(`${name}_weight`);
    const value = Number(raw);
    return [name, raw !== null && Number.isInteger(value) && value >= 0 && value <= 100
      ? value : defaults[name]];
  }));
}

function metres(value) {
  if (value == null) return "Not available";
  return value < 1000 ? `${Math.round(value)} m` : `${(value / 1000).toFixed(1)} km`;
}

function ResultCard({ item, rank, filters }) {
  const block = { blk_no: item.blk_no, street_name: item.street_name };
  const sales = new URLSearchParams(filters);
  sales.set("q", address(block));
  const facts = [
    ["Median price per m²", `${money(item.median_price_per_sqm)}/m²`],
    ["Median resale price", money(item.median_price)],
    ["Remaining lease at sale", item.median_remaining_lease_months == null
      ? null : leaseLeft(Math.round(item.median_remaining_lease_months))],
    ["Nearest MRT exit", metres(item.distance_mrt_metres)],
    ["Nearest school", metres(item.distance_school_metres)],
    ["Nearest hawker centre", metres(item.distance_hawker_metres)],
  ];
  return <li className="shortlist-card panel">
    <article aria-label={`Rank ${rank}: ${address(block)}`}>
      <div className="shortlist-card-heading"><div>
        <p className="eyebrow">Rank {rank} · {displayName(item.town)}</p>
        <h2>{address(block)}</h2>
        <p>{recorded(item.transactions)} matching past sales</p>
      </div><div className="shortlist-score"><strong>{item.score.toFixed(1)}</strong>
        <span>relative match</span></div></div>
      <dl className="shortlist-facts">{facts.map(([label, value]) => <div key={label}>
        <dt>{label}</dt><dd>{value || "Not recorded"}</dd></div>)}</dl>
      <details className="shortlist-breakdown"><summary>Score breakdown</summary>
        <div className="shortlist-components" aria-label="Score breakdown">
          {Object.entries(WEIGHT_LABELS).map(([name, label]) => {
            const value = item.components[name];
            return <div key={name}><span>{label}</span><span className="shortlist-component-value">
              {value == null ? "No data" : `${value.toFixed(1)}/100`}</span>
              <span className="shortlist-bar" aria-hidden="true"><span
                style={{ width: `${value || 0}%` }} /></span></div>;
          })}
        </div>
        {item.missing.length > 0 && <p className="shortlist-missing">
          Missing inputs: {item.missing.map((name) => WEIGHT_LABELS[name]).join(", ")}.
        </p>}
      </details>
      <Link className="text-action" to={`/?${sales}`}>View this block’s past sales
        <RiArrowRightLine aria-hidden="true" /></Link>
    </article>
  </li>;
}

export default function Shortlist() {
  const [params, setParams] = useSearchParams();
  const parameterQuery = params.toString();
  const appliedProfile = params.get("profile") || "balanced";
  const filters = filterParameters(params);
  const filterQuery = filters.toString();
  const request = new URLSearchParams(filters);
  request.set("profile", appliedProfile);
  if (appliedProfile === "custom") {
    const appliedWeights = readWeights(params, appliedProfile);
    for (const [name, value] of Object.entries(appliedWeights)) {
      request.set(`${name}_weight`, String(value));
    }
  }
  const requestQuery = request.toString();
  const [profile, setProfile] = useState(appliedProfile);
  const [weights, setWeights] = useState(() => readWeights(params, appliedProfile));
  const [result, setResult] = useState({ kind: "loading" });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    document.title = "Rank matching locations · HDBMS";
    return () => { document.title = "Explore past HDB sales · HDBMS"; };
  }, []);
  useEffect(() => {
    setProfile(appliedProfile);
    setWeights(readWeights(params, appliedProfile));
  }, [appliedProfile, parameterQuery]);
  useEffect(() => {
    const controller = new AbortController();
    setResult({ kind: "loading" });
    getJson(`/api/shortlist?${requestQuery}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ kind: "ready", data }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ kind: "error", error }); });
    return () => controller.abort();
  }, [requestQuery, retry]);

  function submit(event) {
    event.preventDefault();
    const next = new URLSearchParams(filters);
    next.set("profile", profile);
    if (profile === "custom") {
      for (const [name, value] of Object.entries(weights)) next.set(`${name}_weight`, String(value));
    }
    setParams(next);
  }

  function changeWeight(name, value) {
    setProfile("custom");
    setWeights((current) => ({ ...current, [name]: Number(value) }));
  }

  function chooseProfile(value) {
    setProfile(value);
    setWeights({ ...PROFILE_WEIGHTS[value] });
  }

  const data = result.kind === "ready" ? result.data : null;
  const filterCount = FILTER_NAMES.filter((name) => filters.has(name)).length;
  const explorePath = filterQuery ? `/?${filterQuery}` : "/";
  return <div className="page-wrap shortlist-page">
    <header className="page-intro"><div>
      <Link className="text-action shortlist-back" to={explorePath}>
        <RiArrowLeftLine aria-hidden="true" />Back to Explore</Link>
      <h1>Rank matching locations</h1>
      <p>Compare blocks from your Explore filters. Scores are relative to this candidate set, not a prediction or an objective measure of neighbourhood quality.</p>
    </div></header>
    <div className="shortlist-layout">
      <aside className="shortlist-preferences panel" aria-label="Ranking priorities">
        <form onSubmit={submit}><fieldset><legend>What matters most?</legend>
          <p className="section-help">Choose one starting point. You can adjust it below.</p>
          <div className="shortlist-profiles">{PROFILES.map(([value, label, description]) =>
            <label key={value} className={profile === value ? "selected" : ""}>
              <input type="radio" name="profile" value={value} checked={profile === value}
                onChange={() => chooseProfile(value)} /><span><strong>{label}</strong>
                <small>{description}</small></span></label>)}</div>
        </fieldset>
        <details className="shortlist-custom"><summary>Customize priorities
          {profile === "custom" && <span>Custom</span>}</summary>
          <p className="section-help">The numbers show influence. They do not need to add up to 100.</p>
          {Object.entries(WEIGHT_LABELS).map(([name, label]) => <label key={name}>
            <span>{label}<output>{weights[name]}</output></span>
            <input type="range" min="0" max="100" step="5" value={weights[name]}
              aria-label={label}
              onChange={(event) => changeWeight(name, event.target.value)} /></label>)}
        </details>
        <button className="primary-button" type="submit">Update ranking</button>
        <p className="shortlist-filter-note">Using {recorded(filterCount)} active Explore {filterCount === 1 ? "filter" : "filters"}.</p>
        </form>
      </aside>
      <div className="shortlist-results">
        {result.kind === "loading" && <div className="feedback" role="status">Ranking matching blocks…</div>}
        {result.kind === "error" && <div className="feedback" role="alert">
          <h2>{result.error.status === 400 ? "Narrow the Explore results" : "Ranking is unavailable"}</h2>
          <p>{result.error.status === 400 ? result.error.message : "The ranking could not load. Try again shortly."}</p>
          {result.error.status === 400
            ? <Link className="outline-button" to={explorePath}>Change Explore filters</Link>
            : <button type="button" onClick={() => setRetry((value) => value + 1)}>Try again</button>}
        </div>}
        {data && <><section className="shortlist-summary panel" aria-label="Ranking summary">
          <div><p className="eyebrow">Candidate set</p><h2>{recorded(data.candidate_count)} eligible blocks</h2>
            <p>Each block has a confirmed location and at least {recorded(data.minimum_sales)} matching past sales.</p></div>
          <p>{data.items.length > 0
            ? `Showing the top ${recorded(data.items.length)}.`
            : "No ranked results."}</p></section>
          {data.items.length === 0 ? <div className="feedback empty-state"><h2>No eligible blocks</h2>
            <p>Widen your Explore filters. A block needs enough matching past sales and a confirmed map location.</p>
            <Link className="outline-button" to={explorePath}>Change Explore filters</Link></div>
            : <ol className="shortlist-list">{data.items.map((item, index) =>
              <ResultCard key={item.block_id} item={item} rank={index + 1} filters={filters} />)}</ol>}
          <details className="shortlist-method panel"><summary>How this ranking works</summary><div>
            <p>Each block is compared only with the other eligible blocks. A component score of 100 means it ranks at the top of this candidate set for that measure.</p>
            <p>Historical price and remaining lease use medians from the matching sales. Distances are straight-line distances to the nearest recorded MRT exit, school, or hawker centre.</p>
            <p>If one data source has no locations, its weight is left out and the missing input is shown. The score does not predict a future sale price or prove that one location is better.</p>
          </div></details></>}
      </div>
    </div>
  </div>;
}
