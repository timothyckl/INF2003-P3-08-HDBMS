import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  RiAddLine, RiArrowDownLine, RiArrowUpLine, RiDatabase2Line, RiDeleteBinLine, RiErrorWarningLine,
} from "react-icons/ri";
import { getJson, sendJson } from "../api";
import { money, recorded, saleMonth } from "../format";
import { formFields, pathOf, shownValue, storedValue, valueAt, withValue } from "../recordFields";
import TransactionFilters from "../TransactionFilters";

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

// The columns of the record list for each dataset.
function recordColumns(kind) {
  if (kind === "transactions") {
    return [
      ["Address", (row) => <strong>{row.blk_no} {row.street_name}</strong>],
      ["Month", (row) => saleMonth(row.registration_month)],
      ["Price", (row) => money(row.resale_price)],
    ];
  }
  if (kind === "properties") return [["Address", (row) => <strong>{row.blk_no} {row.street_name}</strong>]];
  return [["Name", (row) => <strong>{row.name || `Record #${row.id}`}</strong>]];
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

  return <section className="admin-login panel" aria-label="Administrator sign in">
    <p className="eyebrow">Administrator access</p><h2>Sign in to manage records</h2>
    <p className="section-help">Source record changes require the local administrator account.</p>
    <form onSubmit={submit}>
      <label className="field">Username<input name="username" autoComplete="username" required /></label>
      <label className="field">Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p className="sale-notice" role="alert">{error}</p>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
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
    return <label className="field"><span>{field.label}</span>
      <select ref={validity} value={value} required={field.required} onChange={update}>
        {blank && <option value="">{field.required ? "Choose…" : "Not recorded"}</option>}
        <option value="true">Yes</option><option value="false">No</option>
      </select></label>;
  }
  const number = field.type !== "text";
  const decimal = field.type === "decimal";
  return <label className="field"><span>{field.label}</span>
    <input ref={validity} type={number ? "number" : "text"} value={value} onChange={update}
      required={field.required} pattern={field.pattern} title={field.title}
      placeholder={field.placeholder} inputMode={field.inputMode}
      list={listed.length ? `${id}-choices` : undefined}
      min={decimal ? "0.01" : field.min} max={field.max}
      step={decimal ? "0.01" : field.type === "integer" ? "1" : number ? "any" : undefined} />
    {listed.length > 0 && <datalist id={`${id}-choices`}>
      {listed.map((choice) => <option key={choice} value={choice} />)}</datalist>}
    {message && <small className="field-error">{message}</small>}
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

  return <section className="admin-editor panel" aria-label="Source record editor">
    <div className="admin-editor-head"><div><p className="eyebrow">{creating ? "New record" : `Record #${editor.id}`}</p>
      <h2>{creating ? "Create source record" : editor.label}</h2></div>
      <button className="text-button" type="button" onClick={onClose}>Close editor</button>
    </div>
    <div className="admin-editor-views">
      <div className="explore-view-switch" role="group" aria-label="Editor view">
        <button type="button" aria-pressed={view === "form"} onClick={() => setView("form")}>Form</button>
        <button type="button" aria-pressed={view === "json"} onClick={() => setView("json")}>Source JSON</button>
      </div>
      <p className="section-help">Both views stay in sync as you type. Save sends the JSON, and the validation rules check it again.</p>
    </div>
    {creating && <p className="sale-notice">This is an example source record. Replace its identifying fields before creating a new record.
      {(kind === "mrt_exits" || kind === "hawker_centres") && " Use a unique Object ID for a new map record."}</p>}
    <form onSubmit={save}>
      <div className="record-fields" hidden={view !== "form"}>
        {fields.map((field) => <RecordField key={pathOf(field).join(".")} field={field}
          record={record} choices={choices} onChange={change} />)}
      </div>
      <label className="field admin-json-field" hidden={view !== "json"}><span>Source record (JSON)</span>
        <textarea className="admin-json" spellCheck="false" value={json}
          ref={(element) => element?.setCustomValidity(jsonError)}
          aria-invalid={jsonError ? "true" : undefined}
          onChange={(event) => editJson(event.target.value)} />
        {jsonError && <small className="field-error">{jsonError}</small>}
      </label>
      {error && <p className="admin-save-error" role="alert"><RiErrorWarningLine aria-hidden="true" />Not saved: {error}</p>}
      <div className="admin-editor-actions">
        {unsaved && <span className="unsaved-note">Unsaved changes</span>}
        <button className="text-action" type="button" onClick={discard} disabled={!unsaved || busy}>Discard</button>
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "Working…" : creating ? "Create record" : "Save changes"}
        </button>
      </div>
    </form>
    {!creating && <div className="admin-delete">
      <h3><RiDeleteBinLine aria-hidden="true" />Delete this record</h3>
      <p>Deletion also removes child records owned by this source record. Check the record before proceeding.</p>
      <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        I confirm deletion of this record and its owned child records.</label>
      <button type="button" disabled={!confirmed || busy} onClick={remove}>
        <RiDeleteBinLine aria-hidden="true" />Delete record
      </button>
    </div>}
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
  useEffect(() => setHeaderSlot(document.getElementById("header-actions")), []);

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

  // Sign out sits beside the title, and on phones in the header beside the menu.
  const signOut = <button className="outline-button" type="button" onClick={logout}>Sign out</button>;

  return <div className="page-wrap admin-page">
    <header className="page-intro"><div><h1>Administration</h1></div>
    {signedIn && <div className="page-actions">{signOut}</div>}
    </header>
    {signedIn && headerSlot && createPortal(signOut, headerSlot)}
    {session.kind === "loading" && <div className="feedback" role="status">Checking administrator session…</div>}
    {session.kind === "error" && <div className="feedback" role="alert">
      <h2>Administration is unavailable</h2><p>Could not check your session.</p>
      <button type="button" onClick={() => setSessionRetry((value) => value + 1)}>Try again</button>
    </div>}
    {session.kind === "ready" && !session.data.authenticated && <Login csrfToken={session.data.csrf_token}
      onLogin={(data) => setSession({ kind: "ready", data })} />}
    {session.kind === "ready" && session.data.authenticated && <>
      {notice && <p className="admin-success" role="status">{notice}</p>}
      <div className="admin-workspace">
      <nav className="admin-datasets panel" aria-label="Datasets">
        <fieldset>
          <legend className="eyebrow">Datasets</legend>
          {DATASETS.map(([key, label, storage]) => <label key={key} className={kind === key ? "active" : undefined}>
            <input type="radio" name="dataset" value={key} checked={kind === key}
              onChange={() => changeKind(key)} />
            <span className="dataset-name">{label}</span>
            {counts[key] != null && <span className="dataset-count">{recorded(counts[key])}</span>}
            <span className="dataset-storage"><RiDatabase2Line aria-hidden="true" />{storage}</span>
          </label>)}
        </fieldset>
        <button className="outline-button" type="button" onClick={() => openEditor("create")}>
          <RiAddLine aria-hidden="true" />Create record
        </button>
        <p className="section-help">Starts from an example template for the selected dataset.</p>
      </nav>
      <div className="admin-main">
      <div className="explore-view-switch admin-tabs" role="group" aria-label="Administration view" ref={tabs}>
        <button type="button" aria-pressed={tab === "records"} onClick={() => showTab("records")}>{datasetLabel}</button>
        <button type="button" aria-pressed={tab === "editor"} onClick={() => showTab("editor")}>Record editor</button>
      </div>
      <div className={`admin-layout showing-${tab}`}><section className="admin-browser panel" aria-label="Source records">
        <div><p className="eyebrow">Find a source record</p><h2>{datasetLabel}</h2></div>
        <form className="admin-search" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); setPage(1); }}>
          <label className="field">{searchLabel}
            <input type="search" value={searchInput} maxLength="100"
              onChange={(event) => setSearchInput(event.target.value)} placeholder={searchExample} />
          </label><button type="submit">Search</button>
        </form>
        {sales && <div className="admin-sale-tools">
          <details className="admin-filters">
            <summary>Filter sales <span>{activeFilters} applied</span></summary>
            {options.kind === "loading" && <p role="status">Loading filters…</p>}
            {options.kind === "error" && <div role="alert"><p>Filters are unavailable.</p>
              <button type="button" onClick={() => setOptionsRetry((value) => value + 1)}>Try again</button></div>}
            {options.kind === "ready" && <TransactionFilters key={filters} params={new URLSearchParams(filters)}
              options={options.data} onApply={applyFilters} onClear={() => applyFilters("")} />}
          </details>
          <div className="admin-sort"><label className="field">Sort by
            <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
              {SORTS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select></label>
            <button className="sort-order" type="button" aria-label="Descending order"
              aria-pressed={order === "desc"}
              title={order === "desc" ? "Descending; select for ascending" : "Ascending; select for descending"}
              onClick={() => { setOrder(order === "desc" ? "asc" : "desc"); setPage(1); }}>
              {order === "desc" ? <RiArrowDownLine aria-hidden="true" /> : <RiArrowUpLine aria-hidden="true" />}
            </button></div>
        </div>}
        {browse.kind === "loading" && <p role="status">Loading records…</p>}
        {browse.kind === "error" && (invalidQuery && activeFilters > 0
          ? <div className="feedback compact" role="alert"><h3>Check your filters</h3>
            <p>{browse.error.message}</p>
            <button type="button" onClick={() => applyFilters("")}>Clear filters</button></div>
          : <div className="feedback compact" role="alert">
            <p>{browse.error.status === 401 ? "Your session expired. Reload to sign in again."
              : invalidQuery ? browse.error.message : "Records are unavailable. Try again."}</p>
            <button type="button" onClick={() => setBrowseRetry((value) => value + 1)}>Retry</button></div>)}
        {browse.kind === "ready" && <>
          {browse.data.items.length === 0 ? <p>No records found. Try another search{sales && " or clear a filter"}.</p>
            : <div className="admin-records-wrap"><table className="admin-records">
              <thead><tr>
                <th scope="col">Record</th>
                {recordColumns(kind).map(([label]) => <th scope="col" key={label}>{label}</th>)}
              </tr></thead>
              {/* The whole row opens the record; the button keeps it reachable by keyboard. */}
              <tbody>{browse.data.items.map((row) => <tr key={row.id}
                className={editor?.id === row.id ? "selected" : undefined}
                onClick={() => openEditor("edit", row)}>
                <td><button type="button" aria-label="Open record">#{recorded(row.id)}</button></td>
                {recordColumns(kind).map(([label, read]) => <td key={label}>{read(row)}</td>)}
              </tr>)}</tbody>
            </table></div>}
          <div className="admin-pages"><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Showing {recorded((page - 1) * PAGE_SIZE + 1)}–{recorded((page - 1) * PAGE_SIZE + browse.data.items.length)} · Page {page}</span>
            <button type="button" disabled={!browse.data.has_more} onClick={() => setPage(page + 1)}>Next</button></div>
        </>}
      </section>
      <div className="admin-editor-slot">
        {editor?.kind === "loading" && <div className="feedback" role="status">Loading source record…</div>}
        {editor?.kind === "error" && <div className="feedback" role="alert">Could not load this record.
          <button type="button" onClick={closeEditor}>Close</button></div>}
        {editor && !editor.kind && <RecordEditor key={`${kind}-${editor.mode}-${editor.id}`}
          kind={kind} editor={editor} onClose={closeEditor} csrfToken={session.data.csrf_token}
          choices={options.kind === "ready" ? options.data : {}}
          onSaved={saved} onDeleted={deleted} onUnauthorized={unauthorized} />}
        {!editor && <div className="admin-placeholder panel"><h2>Select a record to inspect</h2>
          <p>Open a record from the list to review, update, or delete it. Choose Create record to start from an example.</p></div>}
      </div></div>
      </div></div>
    </>}
  </div>;
}
