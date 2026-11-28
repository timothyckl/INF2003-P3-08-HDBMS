import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown, ArrowUp, Check, ChevronRight, CircleAlert, Database, House, Plus, Search, SlidersHorizontal, X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Loading, Nothing, Problem } from "@/components/states";
import { Collapse } from "@/components/collapse";
import { ON_PILL, SlidingGroup } from "@/components/sliding-group";
import { cn } from "@/lib/utils";
import { getJson, sendJson } from "../api";
import { money, recorded, saleMonth } from "../format";
import { formFields, pathOf, shownValue, storedValue, valueAt, withValue } from "../recordFields";
import TransactionFilters from "../TransactionFilters";
import { useAdminSession, useBarePage } from "../shell";

const DATASETS = [
  ["transactions", "Resale transactions", "PostgreSQL"],
  ["properties", "HDB properties", "PostgreSQL"],
  ["schools", "Schools", "PostgreSQL"],
  ["mrt_exits", "MRT exits", "MongoDB"],
  ["hawker_centres", "Hawker centres", "MongoDB"],
];
const SORTS = [
  ["id", "Record number"],
  ["month", "Sale month"],
  ["price", "Price"],
];
const SEARCH_LABELS = {
  transactions: ["Address, price, month or sale number", "e.g. 406 Ang Mo Kio Ave 10, 300,000, Jan 2017 or #214086"],
  properties: ["Address", "e.g. 406 Ang Mo Kio Avenue 10"],
};

const PAGE_SIZE = 20;
const datasetName = (kind) => DATASETS.find(([key]) => key === kind)[1];

// The columns of the record list for each dataset.
function recordColumns(kind) {
  if (kind === "transactions") {
    return [
      ["Address", (row) => <strong className="font-medium">{row.blk_no} {row.street_name}</strong>],
      ["Month", (row) => saleMonth(row.registration_month)],
      ["Price", (row) => money(row.resale_price)],
    ];
  }
  if (kind === "properties") return [["Address", (row) => <strong className="font-medium">{row.blk_no} {row.street_name}</strong>]];
  return [["Name", (row) => <strong className="font-medium">{row.name || `Record #${row.id}`}</strong>]];
}

// A phone lists each record as a title over its other columns.
function recordTitle(kind, row) {
  if (kind === "transactions" || kind === "properties") return `${row.blk_no} ${row.street_name}`;
  return row.name || `Record #${row.id}`;
}

function recordDetails(kind, row) {
  const parts = kind === "transactions" ? [saleMonth(row.registration_month), money(row.resale_price)] : [];
  return [...parts, `Record #${recorded(row.id)}`].join(" · ");
}

function recordLabel(kind, row) {
  if (kind === "transactions") {
    return `${row.blk_no} ${row.street_name} · ${saleMonth(row.registration_month)} · ${money(row.resale_price)}`;
  }
  if (kind === "properties") return `${row.blk_no} ${row.street_name}`;
  return row.name || `Record #${row.id}`;
}

// The list row's fields, read from a full source record.
function rowFrom(kind, id, record) {
  const properties = record.properties || {};
  if (kind === "transactions") {
    return { id, blk_no: record.block, street_name: record.street_name,
      registration_month: record.month, resale_price: record.resale_price };
  }
  if (kind === "properties") return { id, blk_no: record.blk_no, street_name: record.street };
  if (kind === "schools") return { id, name: record.school_name };
  return { id, name: kind === "hawker_centres" ? properties.NAME : properties.STATION_NA };
}

function Login({ csrfToken, onLogin }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const data = new FormData(event.currentTarget);
    try {
      const response = await sendJson("/api/admin/login", "POST", {
        username: data.get("username"), password: data.get("password"),
      }, csrfToken);
      onLogin(response);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="flex justify-center px-4 pt-12 pb-20 sm:px-8 sm:pt-24 sm:pb-32" aria-label="Administrator sign in">
    <Card className="w-full max-w-[25rem] gap-5 p-7 shadow-[0_4px_16px_-4px_rgba(0,0,0,0.05)]">
      <div className="flex flex-col items-center gap-2.5">
        <span className="flex size-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <House className="size-5" aria-hidden="true" /></span>
        <h1 className="text-xl font-semibold tracking-[-0.01em]">Sign In as Admin</h1>
      </div>
      <form onSubmit={submit} className="grid gap-5">
        <label className="grid gap-1.5 text-xs font-medium">Username<Input name="username" autoComplete="username" required /></label>
        <label className="grid gap-1.5 text-xs font-medium">Password<Input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive" role="alert">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p>}
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
    </Card>
  </section>;
}

function RecordField({ field, record, choices, onChange }) {
  const stored = valueAt(record, pathOf(field));
  const value = shownValue(field, stored);
  const message = field.check ? field.check(stored, record) : "";
  const id = `record-${pathOf(field).join("-")}`;
  const listed = field.choices ? (choices[field.choices] || []).filter(Boolean) : [];
  const update = (event) => onChange(field, event.target.value);
  const validity = (element) => element?.setCustomValidity(message);
  if (field.type === "yesno") {
    // A required indicator offers only Yes and No; its blank choice appears
    // only while the value is missing, such as after a JSON edit.
    const blank = !field.required || value === "";
    return <label className="grid gap-1.5"><span className={cn("text-xs font-medium", field.required && "after:content-['_*']")}>{field.label}</span>
      <NativeSelect ref={validity} value={value} required={field.required} onChange={update} wrapperClassName="w-full">
        {blank && <NativeSelectOption value="">{field.required ? "Choose…" : "Not recorded"}</NativeSelectOption>}
        <NativeSelectOption value="true">Yes</NativeSelectOption><NativeSelectOption value="false">No</NativeSelectOption>
      </NativeSelect></label>;
  }
  const number = field.type !== "text";
  const decimal = field.type === "decimal";
  return <label className="grid content-start gap-1.5"><span className={cn("text-xs font-medium", field.required && "after:content-['_*']")}>{field.label}</span>
    <Input ref={validity} type={number ? "number" : "text"} value={value} onChange={update}
      aria-invalid={message ? "true" : undefined}
      required={field.required} pattern={field.pattern} title={field.title}
      placeholder={field.placeholder} inputMode={field.inputMode}
      list={listed.length ? `${id}-choices` : undefined}
      min={decimal ? "0.01" : field.min} max={field.max}
      step={decimal ? "0.01" : field.type === "integer" ? "1" : number ? "any" : undefined} />
    {listed.length > 0 && <datalist id={`${id}-choices`}>
      {listed.map((choice) => <option key={choice} value={choice} />)}</datalist>}
    {message && <small className="text-xs text-destructive">{message}</small>}
  </label>;
}

const asJson = (record) => JSON.stringify(record, null, 2);

function parseRecord(text) {
  try {
    const value = JSON.parse(text);
    if (value !== null && typeof value === "object" && !Array.isArray(value)) return { value };
    return { error: "The source record must be a JSON object." };
  } catch {
    return { error: "The JSON is not valid. Check its quotes, commas and brackets." };
  }
}

function RecordEditor({ kind, editor, onClose, csrfToken, choices, onSaved, onDeleted, onUnauthorized }) {
  const [record, setRecord] = useState(editor.record);
  const [json, setJson] = useState(() => asJson(editor.record));
  const [jsonError, setJsonError] = useState("");
  const [view, setView] = useState("form");
  const unsaved = json !== asJson(editor.record);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const creating = editor.mode === "create";
  const path = `/api/admin/records/${kind}`;
  const fields = formFields(kind, record);

  function change(field, input) {
    const next = withValue(record, pathOf(field), storedValue(field, input));
    setRecord(next);
    setJson(asJson(next));
    setJsonError("");
  }

  function editJson(text) {
    setJson(text);
    const parsed = parseRecord(text);
    setJsonError(parsed.error || "");
    if (parsed.value) setRecord(parsed.value);
  }

  function discard() {
    setRecord(editor.record);
    setJson(asJson(editor.record));
    setJsonError("");
    setError("");
  }

  async function save(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await sendJson(creating ? path : `${path}/${editor.id}`,
        creating ? "POST" : "PUT", record, csrfToken);
      onSaved(response.id, creating, response.warning);
    } catch (failure) {
      if (failure.status === 401) onUnauthorized();
      else setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirmed) return;
    setBusy(true);
    setError("");
    try {
      const response = await sendJson(`${path}/${editor.id}`, "DELETE", { confirmed: true }, csrfToken);
      onDeleted(response.warning);
    } catch (failure) {
      if (failure.status === 401) onUnauthorized();
      else setError(failure.message);
      setBusy(false);
    }
  }

  const viewButton = (value, label) => <Button type="button" size="sm" variant="ghost"
    aria-pressed={view === value} onClick={() => setView(value)}
    className={cn("h-7 px-3.5", view === value ? ON_PILL : "text-muted-foreground")}>
    {label}</Button>;
  return <section className="grid gap-5" aria-label="Source record editor">
    <Card className="gap-0 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-xs text-muted-foreground">{creating ? "New record"
          : <>Record #{editor.id}<span className="hidden md:inline"> · {datasetName(kind)}</span></>}</p>
          <h2 className="card-title mt-0.5">{creating ? "Create source record" : editor.label}</h2></div>
        <Button variant="ghost" size="sm" type="button" onClick={onClose} aria-label="Close editor">
          <X aria-hidden="true" /><span className="hidden md:inline">Close</span></Button>
      </div>
      <SlidingGroup value={view} className="mt-4 flex w-fit gap-0.5 rounded-md bg-muted p-[3px]"
        pillClassName="bg-background shadow-sm" role="group" aria-label="Editor view">
        {viewButton("form", "Form")}{viewButton("json", "JSON")}
      </SlidingGroup>
      {creating && <p className="mt-4 rounded-md border border-warning-border bg-warning-soft p-3 text-sm text-warning">
        This is an example source record. Replace its identifying fields before creating a new record.
        {(kind === "mrt_exits" || kind === "hawker_centres") && " Use a unique Object ID for a new map record."}</p>}
      <form onSubmit={save} className="mt-4">
        <div className="record-fields grid gap-4 md:grid-cols-2" hidden={view !== "form"}>
          {fields.map((field) => <RecordField key={pathOf(field).join(".")} field={field}
            record={record} choices={choices} onChange={change} />)}
        </div>
        <div className="record-json grid gap-1.5" hidden={view !== "json"}>
          <label htmlFor="record-json" className="text-xs font-medium">Source record (JSON)</label>
          <p id="record-json-help" className="text-xs text-muted-foreground">Both views stay in sync as you type. Save sends the JSON, and the validation rules check it again.</p>
          <Textarea id="record-json" aria-describedby="record-json-help"
            className="min-h-96 bg-muted/50 font-mono text-xs" spellCheck="false" value={json}
            ref={(element) => element?.setCustomValidity(jsonError)}
            aria-invalid={jsonError ? "true" : undefined}
            onChange={(event) => editJson(event.target.value)} />
          {jsonError && <small className="text-xs text-destructive">{jsonError}</small>}
        </div>
        {error && <p className="mt-4 flex gap-2 rounded-md border border-destructive/40 p-3 text-sm text-destructive" role="alert">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />Not saved: {error}</p>}
        <div className="mt-5 flex flex-col gap-2 border-t pt-4 md:flex-row md:items-center">
          <Button type="submit" disabled={busy}>
            {busy ? "Working…" : creating ? "Create record" : "Save changes"}
          </Button>
          <Button variant="ghost" type="button" onClick={discard} disabled={!unsaved || busy}>Discard changes</Button>
          {unsaved && <Badge variant="warning" className="md:ml-auto">Unsaved changes</Badge>}
        </div>
      </form>
    </Card>
    {!creating && <Card className="gap-0 border-destructive/30 p-5">
      <h3 className="card-title text-destructive">Delete this record</h3>
      <p className="mt-2 text-sm text-muted-foreground">Deletion also removes child records owned by this source record. Check the record before proceeding.</p>
      <label className="mt-2.5 flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed}
        className="mt-0.5 size-4 accent-primary" onChange={(event) => setConfirmed(event.target.checked)} />
        I confirm deletion of this record and its owned child records.</label>
      <Button variant="destructive" type="button" className="mt-3.5 w-full md:w-fit" disabled={!confirmed || busy} onClick={remove}>
        Delete record
      </Button>
    </Card>}
  </section>;
}

export default function Admin() {
  const [session, setSession] = useState({ kind: "loading" });
  const [sessionRetry, setSessionRetry] = useState(0);
  const [kind, setKind] = useState("transactions");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState("");
  const [sort, setSort] = useState("id");
  const [order, setOrder] = useState("asc");
  const [options, setOptions] = useState({ kind: "loading" });
  const [optionsRetry, setOptionsRetry] = useState(0);
  const [page, setPage] = useState(1);
  const [browse, setBrowse] = useState({ kind: "loading" });
  const [browseRetry, setBrowseRetry] = useState(0);
  const [editor, setEditor] = useState(null);
  const [counts, setCounts] = useState({});
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("records");
  const editorRequest = useRef(0);
  const tabs = useRef(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const listScroll = useRef(0);

  useEffect(() => {
    document.title = "Administration · HDBMS";
    return () => { document.title = "Explore past HDB sales · HDBMS"; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getJson("/api/admin/session", controller.signal)
      .then((data) => { if (!controller.signal.aborted) setSession({ kind: "ready", data }); })
      .catch(() => { if (!controller.signal.aborted) setSession({ kind: "error" }); });
    return () => controller.abort();
  }, [sessionRetry]);

  // Narrow screens show the records and the editor as two tabs; the tabs are
  // hidden on wider screens, where both panels sit side by side.
  useEffect(() => {
    if (!tabs.current?.offsetParent) return;
    if (tab === "editor") tabs.current.scrollIntoView({ block: "start" });
    else window.scrollTo(0, listScroll.current);
  }, [tab]);

  function showTab(next) {
    if (next === "editor" && tab === "records") listScroll.current = window.scrollY;
    setTab(next);
  }

  function closeEditor() {
    setEditor(null);
    showTab("records");
  }

  const signedIn = session.kind === "ready" && session.data.authenticated;
  const sales = kind === "transactions";
  const [headerSlot, setHeaderSlot] = useState(null);
  // The top bar returns after sign-in, so look for its slot again on each render.
  useEffect(() => {
    const slot = document.getElementById("header-actions");
    if (slot !== headerSlot) setHeaderSlot(slot);
  });
  useBarePage(session.kind === "ready" && !signedIn);
  const { setSignedIn } = useAdminSession();
  useEffect(() => {
    if (session.kind === "ready") setSignedIn(signedIn);
  }, [session.kind, signedIn, setSignedIn]);

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    getJson("/api/filter-options", controller.signal)
      .then((data) => { if (!controller.signal.aborted) setOptions({ kind: "ready", data }); })
      .catch(() => { if (!controller.signal.aborted) setOptions({ kind: "error" }); });
    return () => controller.abort();
  }, [signedIn, optionsRetry]);

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    setBrowse({ kind: "loading" });
    const query = new URLSearchParams(sales ? filters : "");
    if (search) query.set("q", search);
    if (sales && sort !== "id") query.set("sort", sort);
    if (sales && order === "desc") query.set("order", order);
    query.set("page", String(page));
    query.set("page_size", String(PAGE_SIZE));
    getJson(`/api/admin/records/${kind}?${query}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setBrowse({ kind: "ready", data }); })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401) {
          closeEditor();
          setSession({ kind: "loading" });
          setSessionRetry((value) => value + 1);
        } else setBrowse({ kind: "error", error });
      });
    return () => controller.abort();
  }, [signedIn, sales, kind, search, filters, sort, order, page, browseRetry]);

  // Record counts for the dataset list; they refresh after each save or delete.
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    getJson("/api/admin/counts", controller.signal)
      .then((data) => { if (!controller.signal.aborted) setCounts(data.counts); })
      .catch(() => { if (!controller.signal.aborted) setCounts({}); });
    return () => controller.abort();
  }, [signedIn, browseRetry]);

  function changeKind(next) {
    editorRequest.current += 1;
    setKind(next);
    closeEditor();
    setSearchInput("");
    setSearch("");
    setFilters("");
    setSort("id");
    setOrder("asc");
    setPage(1);
    setNotice("");
  }

  function applyFilters(next) {
    setFilters(next.toString());
    setPage(1);
  }
  const activeFilters = [...new URLSearchParams(filters).keys()].length;
  // The server rejected the search or filters themselves, not failed to load.
  const invalidQuery = browse.kind === "error" && [400, 422].includes(browse.error.status);
  const datasetLabel = DATASETS.find(([key]) => key === kind)[1];
  const [searchLabel, searchExample] = SEARCH_LABELS[kind] || ["Name", "Search records"];

  function unauthorized() {
    editorRequest.current += 1;
    closeEditor();
    setSession({ kind: "loading" });
    setSessionRetry((value) => value + 1);
  }

  async function openEditor(mode, row) {
    const current = ++editorRequest.current;
    setEditor({ mode, kind: "loading" });
    setNotice("");
    showTab("editor");
    const path = `/api/admin/records/${kind}/${mode === "create" ? "template" : row.id}`;
    try {
      const response = await getJson(path);
      if (current !== editorRequest.current) return;
      setEditor({ mode, id: row?.id,
        label: row ? recordLabel(kind, rowFrom(kind, row.id, response.record)) : "",
        record: response.record });
    } catch (error) {
      if (current === editorRequest.current) {
        if (error.status === 401) unauthorized();
        else setEditor({ mode, kind: "error", error });
      }
    }
  }

  // A warning means the change stood but something derived from it did not update.
  const withWarning = (message, warning) => (warning ? `${message} ${warning}` : message);

  function saved(id, created, warning) {
    // Reopening the editor clears the notice, so it is set afterwards.
    if (created) openEditor("edit", { id });
    setNotice(withWarning(created ? `Record #${id} created.` : `Record #${id} saved.`, warning));
    setBrowseRetry((value) => value + 1);
  }

  function deleted(warning) {
    setNotice(withWarning("Record deleted.", warning));
    closeEditor();
    setBrowseRetry((value) => value + 1);
  }

  async function logout() {
    try {
      const data = await sendJson("/api/admin/logout", "POST", {}, session.data.csrf_token);
      setSession({ kind: "ready", data });
      closeEditor();
    } catch {
      setNotice("Sign out failed. Try again.");
    }
  }

  // Sign out sits in the top bar, beside the phone menu button; the sidebar shows the account.
  const account = <Button variant="ghost" type="button" onClick={logout}
    className="md:border md:bg-background md:shadow-xs">Sign out</Button>;
  const tabButton = (value, label) => <Button type="button" size="sm" variant="ghost"
    aria-pressed={tab === value} onClick={() => showTab(value)}
    className={cn("h-8 flex-1", tab === value ? ON_PILL : "text-muted-foreground")}>
    {label}</Button>;
  const firstShown = (page - 1) * PAGE_SIZE + 1;

  if (session.kind === "ready" && !signedIn) return <Login csrfToken={session.data.csrf_token}
    onLogin={(data) => setSession({ kind: "ready", data })} />;

  return <div className="mx-auto w-full max-w-7xl px-4 pt-6 pb-12 md:px-8 md:pt-8">
    <h1 className="page-title">Administration</h1>
    {signedIn && (headerSlot ? createPortal(account, headerSlot) : account)}
    {session.kind === "loading" && <Loading className="mt-6">Checking administrator session…</Loading>}
    {session.kind === "error" && <Problem className="mt-6" headingLevel={2} title="Administration is unavailable"
      actions={<Button type="button" variant="outline" onClick={() => setSessionRetry((value) => value + 1)}>Try again</Button>}>
      Could not check your session.</Problem>}
    {session.kind === "ready" && session.data.authenticated && <>
      <nav className="mt-5 flex items-center justify-between gap-2" aria-label="Datasets">
        <SlidingGroup as="fieldset" value={kind} className="hidden max-w-full flex-wrap gap-0.5 rounded-md bg-muted p-[3px] md:flex"
          pillClassName="rounded-sm bg-background shadow-sm">
          <legend className="sr-only">Datasets</legend>
          {DATASETS.map(([key, label, storage]) => <label key={key} title={`Stored in ${storage}`}
            className={cn("flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-1.5 text-sm font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring",
              kind !== key && "text-muted-foreground hover:text-foreground")}>
            <input type="radio" name="dataset" value={key} checked={kind === key} className="sr-only"
              onChange={() => changeKind(key)} />
            <span>{label}</span>
            {counts[key] != null && <span className="text-xs font-normal text-muted-foreground">{recorded(counts[key])}</span>}
          </label>)}
        </SlidingGroup>
        <NativeSelect value={kind} aria-label="Dataset" wrapperClassName="min-w-0 flex-1 md:hidden"
          onChange={(event) => changeKind(event.target.value)}>
          {DATASETS.map(([key, label]) => <NativeSelectOption value={key} key={key}>{label}</NativeSelectOption>)}
        </NativeSelect>
        <Button type="button" aria-label="Create record" onClick={() => openEditor("create")}>
          <Plus aria-hidden="true" /><span className="md:hidden">Create</span><span className="hidden md:inline">Create record</span></Button>
      </nav>
      {notice && <p className={cn("mt-5 flex items-center gap-2 rounded-md border px-3.5 py-2.5 text-sm font-medium",
        notice.includes(" could not ") || notice.includes("failed")
          ? "border-warning-border bg-warning-soft text-warning" : "bg-muted/50")} role="status">
        <Check className="size-4 shrink-0" aria-hidden="true" />{notice}</p>}
      <SlidingGroup value={tab} className="mt-4 flex gap-0.5 rounded-md bg-muted p-[3px] lg:hidden"
        pillClassName="bg-background shadow-sm" role="group" aria-label="Administration view" ref={tabs}>
        {tabButton("records", "Records")}{tabButton("editor", "Record editor")}
      </SlidingGroup>
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,31.25rem)_minmax(0,1fr)]">
        <Card className={cn("gap-3.5 p-0 md:p-5", tab !== "records" && "hidden lg:flex",
          "max-md:border-0 max-md:bg-transparent max-md:shadow-none")} role="region" aria-label="Source records">
          <div className="hidden items-center justify-between gap-2 md:flex">
            <h2 className="card-title">{datasetLabel}</h2>
            <Badge variant="outline">{DATASETS.find(([key]) => key === kind)[2]}</Badge>
          </div>
          <h2 className="sr-only md:hidden">{datasetLabel}</h2>
          <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); setPage(1); }}>
            <label className="relative flex-1"><span className="sr-only">{searchLabel}</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" value={searchInput} maxLength="100" aria-label={searchLabel} className="pl-9"
                onChange={(event) => setSearchInput(event.target.value)} placeholder={searchExample} />
            </label><Button type="submit" variant="outline" className="md:w-24">Search</Button>
          </form>
          {sales && <div className="grid">
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" className="flex-1 md:flex-none" aria-expanded={filtersOpen}
                aria-controls="admin-sale-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
                <SlidersHorizontal aria-hidden="true" />Filters<span className="hidden md:inline"> · </span>
                <span className="hidden md:inline">{activeFilters} applied</span></Button>
              <NativeSelect value={sort} wrapperClassName="flex-1 md:ml-auto md:w-48 md:flex-none" aria-label="Sort by"
                onChange={(event) => { setSort(event.target.value); setPage(1); }}>
                {SORTS.map(([value, label]) => <NativeSelectOption value={value} key={value}>Sort: {label}</NativeSelectOption>)}
              </NativeSelect>
              <Button variant="outline" size="icon" type="button" aria-label="Descending order"
                aria-pressed={order === "desc"}
                title={order === "desc" ? "Descending; select for ascending" : "Ascending; select for descending"}
                onClick={() => { setOrder(order === "desc" ? "asc" : "desc"); setPage(1); }}>
                {order === "desc" ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
              </Button>
            </div>
            <Collapse id="admin-sale-filters" open={filtersOpen} spacing="pt-3.5" className="rounded-md border p-3">
              {options.kind === "loading" && <p role="status" className="text-sm text-muted-foreground">Loading filters…</p>}
              {options.kind === "error" && <div role="alert" className="flex items-center gap-2 text-sm"><p>Filters are unavailable.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => setOptionsRetry((value) => value + 1)}>Try again</Button></div>}
              {options.kind === "ready" && <TransactionFilters key={filters} params={new URLSearchParams(filters)}
                options={options.data} onApply={applyFilters} onClear={() => applyFilters("")} />}
            </Collapse>
          </div>}
          {browse.kind === "loading" && <p role="status" className="text-sm text-muted-foreground">Loading records…</p>}
          {browse.kind === "error" && (invalidQuery && activeFilters > 0
            ? <div className="rounded-lg border border-dashed p-4 text-sm" role="alert"><h3 className="font-medium">Check your filters</h3>
              <p className="text-muted-foreground">{browse.error.message}</p>
              <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => applyFilters("")}>Clear filters</Button></div>
            : <div className="rounded-lg border border-dashed p-4 text-sm" role="alert">
              <p>{browse.error.status === 401 ? "Your session expired. Reload to sign in again."
                : invalidQuery ? browse.error.message : "Records are unavailable. Try again."}</p>
              <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setBrowseRetry((value) => value + 1)}>Retry</Button></div>)}
          {browse.kind === "ready" && <>
            {browse.data.items.length === 0
              ? <p className="text-sm text-muted-foreground">No records found. Try another search{sales && " or clear a filter"}.</p>
              : <>
                <div className="hidden overflow-x-auto md:block"><Table>
                  <TableHeader className="bg-muted/50"><TableRow>
                    <TableHead scope="col" className="text-xs text-muted-foreground">Record</TableHead>
                    {recordColumns(kind).map(([label]) => <TableHead scope="col" key={label}
                      className={cn("text-xs text-muted-foreground", label === "Price" && "text-right")}>{label}</TableHead>)}
                  </TableRow></TableHeader>
                  {/* The whole row opens the record; the button keeps it reachable by keyboard. */}
                  <TableBody>{browse.data.items.map((row) => <TableRow key={row.id}
                    className={cn("cursor-pointer", editor?.id === row.id && "selected bg-brand-soft hover:bg-brand-soft")}
                    onClick={() => openEditor("edit", row)}>
                    <TableCell className="py-2.5"><button type="button" aria-label="Open record"
                      className="rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                      #{recorded(row.id)}</button></TableCell>
                    {recordColumns(kind).map(([label, read]) => <TableCell key={label}
                      className={cn("py-2.5", label === "Price" && "text-right")}>{read(row)}</TableCell>)}
                  </TableRow>)}</TableBody>
                </Table></div>
                {/* Phones list each record as a row that opens it in the editor. */}
                <ul className="divide-y rounded-lg border bg-card md:hidden">
                  {browse.data.items.map((row) => <li key={row.id}>
                    <button type="button" onClick={() => openEditor("edit", row)}
                      className={cn("flex w-full items-center gap-3 px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        editor?.id === row.id && "bg-brand-soft")}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{recordTitle(kind, row)}</span>
                        <span className="block text-xs text-muted-foreground">{recordDetails(kind, row)}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </button>
                  </li>)}
                </ul>
              </>}
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <Button type="button" variant="outline" className="md:hidden" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span className="md:hidden">Page {page}</span>
              <span className="hidden md:inline">Showing records {recorded(firstShown)}–{recorded(firstShown - 1 + browse.data.items.length)}</span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="hidden md:inline-flex" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button type="button" variant="outline" disabled={!browse.data.has_more} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            </div>
          </>}
        </Card>
        <div className={cn(tab !== "editor" && "hidden lg:block")}>
          {editor?.kind === "loading" && <Loading>Loading source record…</Loading>}
          {editor?.kind === "error" && <Problem actions={<Button type="button" variant="outline" onClick={closeEditor}>Close</Button>}>
            Could not load this record.</Problem>}
          {editor && !editor.kind && <RecordEditor key={`${kind}-${editor.mode}-${editor.id}`}
            kind={kind} editor={editor} onClose={closeEditor} csrfToken={session.data.csrf_token}
            choices={options.kind === "ready" ? options.data : {}}
            onSaved={saved} onDeleted={deleted} onUnauthorized={unauthorized} />}
          {!editor && <Nothing headingLevel={2} icon={Database} title="Select a record to inspect">
            Open a record from the list to review, update, or delete it. Choose Create record to start from an example.</Nothing>}
        </div>
      </div>
    </>}
  </div>;
}
