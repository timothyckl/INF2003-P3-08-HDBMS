import { useEffect, useRef, useState } from "react";
import { ChevronDown, Info, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { Collapse } from "@/components/collapse";
import { money, parseMonth, saleMonth } from "./format";

// The phone button that shows or hides a page's filters.
export function FilterToggle({ open, count, controls, onToggle, className }) {
  return (
    <Button variant="outline" type="button" className={cn("md:hidden", className)}
      aria-label={`Edit filters ${count} applied`}
      aria-controls={controls} aria-expanded={open} onClick={onToggle}>
      <SlidersHorizontal aria-hidden="true" />Filters · {count}
      <ChevronDown aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />
    </Button>
  );
}

// On phones the filters open as a sheet from the bottom of the screen; from
// tablet width up they sit in the page. A closed sheet keeps its fields hidden.
// On phones, Clear all (onClear, given only while filters are applied) sits
// beside Close in the sheet's header.
export function FilterSheet({ id, open, onClose, onClear, sheetRef, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const escape = (event) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open, onClose]);
  return <>
    {open && <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm animate-in fade-in-0 duration-200 md:hidden motion-reduce:animate-none"
      aria-hidden="true" onClick={onClose} />}
    <div id={id} ref={sheetRef} className={cn(open
      ? "max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-50 max-md:max-h-[85svh] max-md:overflow-y-auto max-md:rounded-t-2xl max-md:border-t max-md:bg-background max-md:p-4 max-md:pb-6 max-md:shadow-lg max-md:animate-in max-md:slide-in-from-bottom max-md:duration-300 motion-reduce:animate-none"
      : "mobile-filters-collapsed hidden", "md:block")}>
      {open && <div className="mb-4 flex items-center justify-between md:hidden">
        <h2 className="text-lg font-semibold">Filters</h2>
        <div className="flex items-center gap-2">
          {onClear && <Button type="button" variant="outline" size="sm" onClick={onClear}>Clear all</Button>}
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>Close</Button>
        </div>
      </div>}
      {children}
    </div>
  </>;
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

// A labelled field; the Explore filter row hides labels, as the Figma row shows the choice alone.
export function Field({ label, hideLabel = false, className, children }) {
  return <label className={cn("grid gap-1.5", className)}>
    <span className={hideLabel ? "sr-only" : "text-xs font-medium text-muted-foreground"}>{label}</span>
    {children}
  </label>;
}

// Pass value to control the choice; otherwise it starts at current.
function FilterSelect({ name, label, values, current, allLabel, hideLabel, className, value, onChange }) {
  const choice = value === undefined ? { defaultValue: current || "" } : { value };
  return <Field label={label} hideLabel={hideLabel} className={className}>
    <NativeSelect name={name} {...choice} onChange={onChange} wrapperClassName="w-full">
      <NativeSelectOption value="">{allLabel}</NativeSelectOption>
      {values.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
    </NativeSelect>
  </Field>;
}

// The filter row shows "Town: All towns"; the select keeps the plain label for screen readers.
function BarSelect({ name, label, values, current, allLabel, onChange }) {
  return <div data-slot="bar-select" className="flex h-9 w-full items-center rounded-md border border-input bg-background pl-3 text-sm shadow-xs has-focus-visible:border-ring has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 sm:w-auto">
    <span aria-hidden="true" className="shrink-0">{label}:</span>
    <NativeSelect name={name} aria-label={label} defaultValue={current || ""} onChange={onChange}
      wrapperClassName="min-w-0 flex-1" className="h-8 border-0 bg-transparent py-0 pl-1.5 shadow-none focus-visible:ring-0 dark:bg-transparent dark:hover:bg-transparent">
      <NativeSelectOption value="">{allLabel}</NativeSelectOption>
      {values.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
    </NativeSelect>
  </div>;
}

// A button that opens a panel under it. The panel's fields stay in the form while it is closed.
function Dropdown({ id, label, open, onOpenChange, children, panelClassName }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => { if (!ref.current?.contains(event.target)) onOpenChange(false); };
    const escape = (event) => { if (event.key === "Escape") onOpenChange(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, onOpenChange]);
  return <div ref={ref} className="relative w-full sm:w-auto">
    <Button type="button" variant="outline" aria-expanded={open} aria-controls={id}
      className="w-full justify-between gap-3 font-normal" onClick={() => onOpenChange(!open)}>
      <span className="truncate">{label}</span>
      <ChevronDown aria-hidden="true" className={cn("opacity-60 transition-transform", open && "rotate-180")} />
    </Button>
    <Collapse id={id} open={open} floating spacing="pt-1"
      outerClassName={cn("z-30 sm:absolute sm:top-full sm:left-0", panelClassName)}
      className="rounded-lg border border-input bg-popover/95 p-4 text-popover-foreground shadow-lg backdrop-blur-md">
      {children}
    </Collapse>
  </div>;
}

function periodLabel(from, to) {
  if (from && to) return `${saleMonth(from)} – ${saleMonth(to)}`;
  if (from) return `From ${saleMonth(from)}`;
  if (to) return `Until ${saleMonth(to)}`;
  return "Sale period: Any";
}

function priceLabel(low, high) {
  if (low && high) return `Price: ${money(Number(low))} – ${money(Number(high))}`;
  if (low) return `Min price: ${money(Number(low))}`;
  return `Max price: ${high ? money(Number(high)) : "Any"}`;
}

function FilterInput({ name, label, current, type = "number", step = "any" }) {
  return <Field label={label}>
    <Input name={name} type={type} min={type === "number" ? "0" : undefined}
      step={type === "number" ? step : undefined} defaultValue={current || ""} />
  </Field>;
}

const MONTH_FIELDS = ["month_from", "month_to"];
const MONTH_HELP = "Enter a month such as Jan 2021, 01-21 or 2021-01.";

// A text box, because month pickers do not accept typed months like "Jan 21".
function MonthInput({ name, label, current, example, onInput }) {
  return <label className="min-w-0 flex-1"><span className="sr-only">{label}</span>
    <Input name={name} type="text" autoComplete="off" defaultValue={current || ""}
      placeholder={example} className="min-w-0"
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

function SalePeriod({ current, onPick = () => {} }) {
  const [period, setPeriod] = useState(() => periodOf(current("month_from"), current("month_to")));

  function choose(event, label, range) {
    const form = event.currentTarget.form;
    const [from, to] = range();
    form.elements.namedItem("month_from").value = from;
    form.elements.namedItem("month_to").value = to;
    setPeriod(label);
    onPick();
  }

  return <fieldset className="grid min-w-0 gap-1.5">
    <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Sale period</legend>
    <div className="flex items-center gap-2">
      <MonthInput name="month_from" label="From month" current={current("month_from")}
        example="Jan 2017" onInput={() => setPeriod(null)} />
      <span aria-hidden="true" className="text-muted-foreground">–</span>
      <MonthInput name="month_to" label="To month" current={current("month_to")}
        example="Dec 2025" onInput={() => setPeriod(null)} />
    </div>
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick sale periods">
      {PERIODS.map(([label, range]) => <Button type="button" key={label} size="xs"
        variant={period === label ? "secondary" : "outline"}
        aria-pressed={period === label} onClick={(event) => choose(event, label, range)}>{label}</Button>)}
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
  return <div>
    <p className="mb-1.5 flex justify-between gap-2 text-xs font-medium text-muted-foreground"><span>Price (S$)</span>
      <span className="font-normal">S${compactMoney.format(low ?? first)} – S${compactMoney.format(high ?? last)}</span></p>
    <div className="flex h-12 items-end gap-0.5 border-b pb-0.5" role="img"
      aria-label={`Recorded sale prices range from S$${compactMoney.format(first)} to S$${compactMoney.format(last)}`}>
      {bands.bands.map((band) => {
        const inside = band.max >= (low ?? first) && band.min <= (high ?? last);
        return <span key={band.min}
          className={cn("min-w-0.5 flex-1 rounded-t-sm", inside ? "bg-brand" : "bg-muted")}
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
  const box = (name, label, value, setValue) => <Field label={label}>
    <Input name={name} type="number" min="0" step="any" value={value}
      onChange={(event) => setValue(event.target.value)} />
  </Field>;

  return <div className="grid gap-3">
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
    <div className="grid grid-cols-2 gap-3">
      {box("price_min", "Minimum price (S$)", low, setLow)}
      {box("price_max", "Maximum price (S$)", high, setHigh)}
    </div>
  </div>;
}

// "bar" lays the main filters out in one row (Explore); "panel" stacks them in a side card.
export default function TransactionFilters({
  params, options, onApply, onClear, variant = "search", priceBands = null, layout = "panel",
}) {
  const insights = variant === "insights";
  const bar = layout === "bar";
  const names = insights ? INSIGHT_FILTER_NAMES : FILTER_NAMES;
  const current = (name) => params.get(name);
  const choices = (name) => (options[name] || []).filter(
    (value) => typeof value === "string" && value.trim() !== "",
  );
  const moreNames = insights
    ? ["town", "flat_model", "area_min", "area_max", "storey_min", "storey_max", "lease_min_months", "completed_from"]
    : ["street_name", "flat_model", "area_min", "area_max", "storey_min", "storey_max",
      "lease_min_months", "completed_from", "residential"];
  const moreCount = moreNames.filter((name) => params.has(name)).length;
  // Applied filters stay visible: the extra fields open when one of them is in use.
  const [moreOpen, setMoreOpen] = useState(moreCount > 0);
  const moreId = `${variant}-more-filters`;
  // The row offers Apply only while the form differs from the applied filters;
  // putting every field back hides it again. Applying remounts the form.
  const [changed, setChanged] = useState(false);
  const formRef = useRef(null);
  const [openPanel, setOpenPanel] = useState(null);
  const panel = (name) => ({
    open: openPanel === name,
    onOpenChange: (open) => setOpenPanel(open ? name : null),
  });
  const applied = names.some((name) => name !== "q" && params.has(name));
  // Street lists only the chosen town's streets, and follows Town before Apply.
  const streetsIn = (chosen) => (chosen && options.streets_by_town?.[chosen]) || choices("street_name");
  const [town, setTown] = useState(current("town") || "");
  const [street, setStreet] = useState(() => {
    const chosen = current("street_name") || "";
    return streetsIn(town).includes(chosen) ? chosen : "";
  });

  function chooseTown(event) {
    const next = event.target.value;
    setTown(next);
    if (!streetsIn(next).includes(street)) setStreet("");
  }

  // Any edit shows Apply at once; then the form is compared with the applied
  // filters, after linked fields (such as the price boxes that follow the
  // slider) have caught up, and Apply hides again if nothing differs.
  function checkChanged() {
    setChanged(true);
    window.setTimeout(() => {
      const form = formRef.current;
      if (!form) return;
      const data = new FormData(form);
      setChanged(names.some((name) => {
        if (name === "q") return false;
        let value = data.get(name);
        value = typeof value === "string" ? value.trim() : "";
        if (value && MONTH_FIELDS.includes(name)) value = parseMonth(value) || `unparsed:${value}`;
        return value !== (params.get(name) || "");
      }));
    }, 0);
  }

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
          if (bar) setOpenPanel("period");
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

  const more = <div className={cn("grid gap-3", bar && "sm:grid-cols-2 lg:grid-cols-3")}>
    {insights && <FilterSelect name="town" label="Town" values={choices("town")}
      current={current("town")} allLabel="All towns" />}
    {!insights && <FilterSelect name="street_name" label="Street" values={streetsIn(town)}
      value={street} onChange={(event) => setStreet(event.target.value)} allLabel="All streets" />}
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
    {!insights && <Field label="Residential property">
      <NativeSelect name="residential" defaultValue={current("residential") || ""} wrapperClassName="w-full">
        <NativeSelectOption value="">Any</NativeSelectOption>
        <NativeSelectOption value="true">Yes</NativeSelectOption>
        <NativeSelectOption value="false">No</NativeSelectOption>
      </NativeSelect>
    </Field>}
  </div>;

  const moreButton = <Button type="button" variant={moreOpen ? "secondary" : "outline"} aria-expanded={moreOpen}
    aria-controls={moreId} onClick={() => setMoreOpen((open) => !open)}
    className={bar ? "w-full sm:w-auto" : "w-full justify-between"}>
    <span className="flex items-center gap-2"><SlidersHorizontal aria-hidden="true" />More filters
      {moreCount > 0 && <span className="rounded-sm bg-secondary px-1.5 text-xs">{moreCount}</span>}</span>
    {!bar && <ChevronDown aria-hidden="true" className={cn("transition-transform", moreOpen && "rotate-180")} />}
  </Button>;

  if (bar) {
    return <form className="grid" ref={formRef} onSubmit={submit} onChange={checkChanged}>
      <div className="flex flex-wrap items-center gap-2">
        {!insights && <BarSelect name="town" label="Town" values={choices("town")}
          current={current("town")} allLabel="All towns" onChange={chooseTown} />}
        <BarSelect name="flat_type" label="Flat type" values={choices("flat_type")}
          current={current("flat_type")} allLabel="All flat types" />
        <Dropdown id={`${variant}-period`} label={periodLabel(current("month_from"), current("month_to"))}
          panelClassName="sm:w-80" {...panel("period")}>
          <SalePeriod current={current} onPick={checkChanged} />
        </Dropdown>
        {!insights && <Dropdown id={`${variant}-price`} label={priceLabel(current("price_min"), current("price_max"))}
          panelClassName="sm:w-96" {...panel("price")}>
          <PriceFilter bands={priceBands} current={current} />
        </Dropdown>}
        <Button type="button" variant={moreOpen ? "secondary" : "outline"} aria-expanded={moreOpen}
          aria-controls={moreId} onClick={() => setMoreOpen((open) => !open)} className="w-full sm:w-auto">
          <SlidersHorizontal aria-hidden="true" />More filters
          {moreCount > 0 && <span className="rounded-sm bg-secondary px-1.5 text-xs">{moreCount}</span>}
          <ChevronDown aria-hidden="true" className={cn("opacity-60 transition-transform", moreOpen && "rotate-180")} />
        </Button>
        {changed && <Button type="submit" className="w-full sm:w-auto">{insights ? "Update analysis" : "Apply filters"}</Button>}
        {applied && <Button type="button" variant="outline" className="max-md:hidden" onClick={onClear}>Clear all</Button>}
        {insights && <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info className="size-3.5 shrink-0" aria-hidden="true" />Use the same flat type and sale period for a fairer comparison.</p>}
      </div>
      <Collapse id={moreId} open={moreOpen} spacing="pt-3" className="rounded-xl border bg-card p-4">{more}</Collapse>
    </form>;
  }

  return <form className="grid gap-4" onSubmit={submit}>
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="eyebrow">{insights ? "Compare similar sales" : "Refine your search"}</p>
        <h2 className="card-title">Filters</h2>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onClear}>Clear all</Button>
    </div>
    {insights && <p className="text-sm text-muted-foreground">
      Select the same flat type and sale period for a fairer comparison.
    </p>}
    <div className="grid gap-3">
      {!insights && <FilterSelect name="town" label="Town" values={choices("town")}
        current={current("town")} allLabel="All towns" onChange={chooseTown} />}
      <FilterSelect name="flat_type" label="Flat type" values={choices("flat_type")}
        current={current("flat_type")} allLabel="All flat types" />
      <SalePeriod current={current} />
      {!insights && <PriceFilter bands={priceBands} current={current} />}
    </div>
    <div className="grid">
      {moreButton}
      <Collapse id={moreId} open={moreOpen} spacing="pt-4">{more}</Collapse>
    </div>
    <Button type="submit" className="w-full">
      {insights ? "Update analysis" : "Apply filters"}
    </Button>
  </form>;
}
