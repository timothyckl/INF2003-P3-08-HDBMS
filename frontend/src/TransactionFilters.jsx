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
function MonthInput({ name, label, current, example }) {
  return <label className="field"><span>{label}</span>
    <input name={name} type="text" autoComplete="off" defaultValue={current || ""}
      placeholder={`e.g. ${example}`}
      onInput={(event) => event.currentTarget.setCustomValidity("")} />
  </label>;
}

export default function TransactionFilters({ params, options, onApply, onClear, variant = "search" }) {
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
      <h2>{insights ? "Analysis controls" : "Filters"}</h2>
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
      <MonthInput name="month_from" label="From month" current={current("month_from")}
        example="Jan 2017 or 2017-01" />
      <MonthInput name="month_to" label="To month" current={current("month_to")}
        example="Dec 2025 or 2025-12" />
      {!insights && <>
        <FilterInput name="price_min" label="Minimum price (S$)" current={current("price_min")} />
        <FilterInput name="price_max" label="Maximum price (S$)" current={current("price_max")} />
      </>}
    </div>
    <details className="advanced-filters">
      <summary>{insights ? "More analysis controls" : "More filters"}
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
