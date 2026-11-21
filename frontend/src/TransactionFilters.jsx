import { useState } from "react";
import { RiArrowDownSLine } from "react-icons/ri";
import { parseMonth } from "./format";

export function FilterToggle({ open, count, controls, onToggle }) {
  return (
    <button className="mobile-filter-button" type="button"
      aria-controls={controls} aria-expanded={open} onClick={onToggle}>
      Edit filters
      <span>{count} applied<RiArrowDownSLine aria-hidden="true" /></span>
    </button>
  );
}

export const FILTER_NAMES = [
  "town", "flat_type", "month_from", "month_to", "price_min", "price_max",
  "street_name", "flat_model", "area_min", "area_max", "storey_min",
  "storey_max", "lease_min_months", "completed_from", "residential", "q",
];
export const INSIGHT_FILTER_NAMES = [
  "flat_type", "month_from", "month_to", "town", "flat_model",
  "area_min", "area_max", "storey_min", "storey_max",
  "lease_min_months", "completed_from",
];

function FilterSelect({ name, label, values, current, allLabel }) {
  return <label className="field"><span>{label}</span>
    <select name={name} defaultValue={current || ""}>
      <option value="">{allLabel}</option>
      {values.map((value) => <option key={value} value={value}>{value}</option>)}
    </select>
  </label>;
}

function FilterInput({ name, label, current, type = "number", step = "any" }) {
  return <label className="field"><span>{label}</span>
    <input name={name} type={type} min={type === "number" ? "0" : undefined}
      step={type === "number" ? step : undefined} defaultValue={current || ""} />
  </label>;
}

const MONTH_FIELDS = ["month_from", "month_to"];
const MONTH_HELP = "Enter a month such as Jan 2021, 01-21 or 2021-01.";

// A text box, because month pickers do not accept typed months like "Jan 21".
function MonthInput({ name, label, current, example, onInput }) {
  return <label className="field"><span className="visually-hidden">{label}</span>
    <input name={name} type="text" autoComplete="off" defaultValue={current || ""}
      placeholder={example}
      onInput={(event) => { event.currentTarget.setCustomValidity(""); onInput(); }} />
  </label>;
}

function monthsAgo(count) {
  const date = new Date();
  date.setMonth(date.getMonth() - count);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

// Quick sale periods; each fills the From and To months.
const PERIODS = [
  ["Last 12 months", () => [monthsAgo(11), ""]],
  ["Since 2020", () => ["2020-01", ""]],
  ["All", () => ["", ""]],
];

function periodOf(from, to) {
  const match = PERIODS.find(([, range]) => {
    const [start, end] = range();
    return start === (from || "") && end === (to || "");
  });
  return match ? match[0] : null;
}

function SalePeriod({ current }) {
  const [period, setPeriod] = useState(() => periodOf(current("month_from"), current("month_to")));

  function choose(event, label, range) {
    const form = event.currentTarget.form;
    const [from, to] = range();
    form.elements.namedItem("month_from").value = from;
    form.elements.namedItem("month_to").value = to;
    setPeriod(label);
  }

  return <fieldset className="sale-period">
    <legend>Sale period</legend>
    <div className="sale-period-range">
      <MonthInput name="month_from" label="From month" current={current("month_from")}
        example="Jan 2017" onInput={() => setPeriod(null)} />
      <span aria-hidden="true">–</span>
      <MonthInput name="month_to" label="To month" current={current("month_to")}
        example="Dec 2025" onInput={() => setPeriod(null)} />
    </div>
    <div className="sale-period-presets">
      {PERIODS.map(([label, range]) => <button type="button" key={label}
        aria-pressed={period === label} onClick={(event) => choose(event, label, range)}>{label}</button>)}
    </div>
  </fieldset>;
}

const compactMoney = new Intl.NumberFormat("en-SG", { notation: "compact", maximumSignificantDigits: 3 });

// Sales in each price band for the other filters; the chosen range is darker.
function PriceHistogram({ bands, low, high }) {
  if (!bands?.bands?.length) return null;
  const tallest = Math.max(...bands.bands.map((band) => band.count), 1);
  const first = bands.bands[0].min;
  const last = bands.bands.at(-1).max;
  return <div className="price-histogram">
    <p><span>Price (S$)</span><span>S${compactMoney.format(low ?? first)} – S${compactMoney.format(high ?? last)}</span></p>
    <div className="price-bars" role="img"
      aria-label={`Recorded sale prices range from S$${compactMoney.format(first)} to S$${compactMoney.format(last)}`}>
      {bands.bands.map((band) => {
        const inside = band.max >= (low ?? first) && band.min <= (high ?? last);
        return <span key={band.min} className={inside ? "inside" : undefined}
          style={{ height: `${Math.max(4, (band.count / tallest) * 100)}%` }} />;
      })}
    </div>
  </div>;
}

const PRICE_STEP = 10000;

// The slider spans the chart's bands, widened to whole S$10K steps.
function priceScale(bands) {
  if (!bands?.bands?.length) return null;
  const min = Math.floor(bands.bands[0].min / PRICE_STEP) * PRICE_STEP;
  const max = Math.ceil(bands.bands.at(-1).max / PRICE_STEP) * PRICE_STEP;
  return { min, max: Math.max(max, min + PRICE_STEP) };
}

const amount = (value) => (value !== "" && Number.isFinite(Number(value)) ? Number(value) : null);

// Price boxes and a two-handle slider that stay in step; a handle at either
// end means no limit on that side. The boxes send exactly what they hold.
function PriceFilter({ bands, current }) {
  const [low, setLow] = useState(current("price_min") || "");
  const [high, setHigh] = useState(current("price_max") || "");
  const scale = priceScale(bands);
  const clamp = (value) => Math.min(Math.max(value, scale.min), scale.max);
  const lowAt = scale && clamp(amount(low) ?? scale.min);
  const highAt = scale && clamp(amount(high) ?? scale.max);
  const percent = (value) => `${((value - scale.min) / (scale.max - scale.min)) * 100}%`;
  // When the handles meet near the top end, the minimum one sits on top so it can move back.
  const handle = (label, value, onMove, raised = false) => <input type="range" aria-label={label}
    className={raised ? "raised" : undefined}
    min={scale.min} max={scale.max} step={PRICE_STEP} value={value}
    aria-valuetext={`S$${compactMoney.format(value)}`}
    onChange={(event) => onMove(Number(event.target.value))} />;
  const box = (name, label, value, setValue) => <label className="field"><span>{label}</span>
    <input name={name} type="number" min="0" step="any" value={value}
      onChange={(event) => setValue(event.target.value)} />
  </label>;

  return <div className="price-filter">
    <PriceHistogram bands={bands} low={amount(low)} high={amount(high)} />
    {scale && <div className="price-slider" style={{ "--low": percent(lowAt), "--high": percent(highAt) }}>
      {handle("Minimum price", lowAt, (value) => {
        const next = Math.min(value, highAt);
        setLow(next <= scale.min ? "" : String(next));
      }, lowAt > (scale.min + scale.max) / 2)}
      {handle("Maximum price", highAt, (value) => {
        const next = Math.max(value, lowAt);
        setHigh(next >= scale.max ? "" : String(next));
      })}
    </div>}
    <div className="price-inputs">
      {box("price_min", "Minimum price (S$)", low, setLow)}
      {box("price_max", "Maximum price (S$)", high, setHigh)}
    </div>
  </div>;
}

export default function TransactionFilters({ params, options, onApply, onClear, variant = "search", priceBands = null }) {
  const insights = variant === "insights";
  const names = insights ? INSIGHT_FILTER_NAMES : FILTER_NAMES;
  const current = (name) => params.get(name);
  const choices = (name) => (options[name] || []).filter(
    (value) => typeof value === "string" && value.trim() !== "",
  );

  function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const name of names) {
      let value = data.get(name);
      if (typeof value !== "string" || value === "") continue;
      if (MONTH_FIELDS.includes(name)) {
        if (value.trim() === "") continue;
        value = parseMonth(value);
        if (!value) {
          const input = event.currentTarget.elements.namedItem(name);
          input.setCustomValidity(MONTH_HELP);
          input.reportValidity();
          return;
        }
      }
      next.set(name, value);
    }
    if (!insights && params.has("q")) next.set("q", params.get("q"));
    onApply(next);
  }

  return <form className="filter-form" onSubmit={submit}>
    <div className="panel-heading"><div>
      <p className="eyebrow">{insights ? "Compare similar sales" : "Refine your search"}</p>
      <h2>Filters</h2>
    </div>
      <button className="text-button" type="button" onClick={onClear}>Clear all</button>
    </div>
    {insights && <p className="section-help analysis-filter-help">
      Select the same flat type and sale period for a fairer comparison.
    </p>}
    <div className="filter-fields">
      {!insights && <FilterSelect name="town" label="Town" values={choices("town")}
        current={current("town")} allLabel="All towns" />}
      <FilterSelect name="flat_type" label="Flat type" values={choices("flat_type")}
        current={current("flat_type")} allLabel="All flat types" />
      <SalePeriod current={current} />
      {!insights && <PriceFilter bands={priceBands} current={current} />}
    </div>
    <details className="advanced-filters">
      <summary>More filters
        <span>{insights ? "Town, property, area, storey and lease" : "Property, area, storey and lease"}</span>
      </summary>
      <div className="filter-fields">
        {insights && <FilterSelect name="town" label="Town" values={choices("town")}
          current={current("town")} allLabel="All towns" />}
        {!insights && <FilterSelect name="street_name" label="Street" values={choices("street_name")}
          current={current("street_name")} allLabel="All streets" />}
        <FilterSelect name="flat_model" label="Flat model" values={choices("flat_model")}
          current={current("flat_model")} allLabel="All models" />
        <FilterInput name="area_min" label="Minimum floor area (m²)" current={current("area_min")} />
        <FilterInput name="area_max" label="Maximum floor area (m²)" current={current("area_max")} />
        <FilterInput name="storey_min" label="Minimum storey" step="1" current={current("storey_min")} />
        <FilterInput name="storey_max" label="Maximum storey" step="1" current={current("storey_max")} />
        <FilterInput name="lease_min_months" label="Minimum remaining lease (months)"
          step="1" current={current("lease_min_months")} />
        <FilterInput name="completed_from" label="Completed from year" step="1"
          current={current("completed_from")} />
        {!insights && <label className="field"><span>Residential property</span>
          <select name="residential" defaultValue={current("residential") || ""}>
            <option value="">Any</option><option value="true">Yes</option><option value="false">No</option>
          </select>
        </label>}
      </div>
    </details>
    <button className="primary-button apply-button" type="submit">
      {insights ? "Update analysis" : "Apply filters"}
    </button>
  </form>;
}
