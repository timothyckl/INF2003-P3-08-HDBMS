import { useEffect, useRef, useState } from "react";
import { getJson, sendJson } from "../api";
import { money, recorded, saleMonth } from "../format";

const DATASETS = [
  ["transactions", "Resale transactions", "PostgreSQL"],
  ["properties", "HDB properties", "PostgreSQL"],
  ["schools", "Schools", "PostgreSQL"],
  ["mrt_exits", "MRT exits", "MongoDB"],
  ["hawker_centres", "Hawker centres", "MongoDB"],
];

function recordLabel(kind, row) {
  if (kind === "transactions") {
    return `${row.blk_no} ${row.street_name} · ${saleMonth(row.registration_month)} · ${money(row.resale_price)}`;
  }
  if (kind === "properties") return `${row.blk_no} ${row.street_name}`;
  return row.name || `Record #${row.id}`;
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

function RecordEditor({ kind, editor, setEditor, csrfToken, onSaved, onDeleted, onUnauthorized }) {
  const [content, setContent] = useState(editor.text);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const creating = editor.mode === "create";
  const path = `/api/admin/records/${kind}`;

  async function save(event) {
    event.preventDefault();
    setError("");
    let payload;
    try {
      payload = JSON.parse(content);
    } catch {
      setError("Enter valid JSON before saving.");
      return;
    }
    if (payload === null || Array.isArray(payload) || typeof payload !== "object") {
      setError("The source record must be a JSON object.");
      return;
    }
    setBusy(true);
    try {
      const response = await sendJson(creating ? path : `${path}/${editor.id}`,
        creating ? "POST" : "PUT", payload, csrfToken);
      onSaved(response.id, creating);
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
      await sendJson(`${path}/${editor.id}`, "DELETE", { confirmed: true }, csrfToken);
      onDeleted();
    } catch (failure) {
      if (failure.status === 401) onUnauthorized();
      else setError(failure.message);
      setBusy(false);
    }
  }

  return <section className="admin-editor panel" aria-label="Source record editor">
    <div className="admin-editor-head"><div><p className="eyebrow">{creating ? "New record" : `Record #${editor.id}`}</p>
      <h2>{creating ? "Create source record" : editor.label}</h2></div>
      <button className="text-button" type="button" onClick={() => setEditor(null)}>Close editor</button>
    </div>
    <p className="section-help">Edit the source fields as JSON. The existing validation rules check the record before saving.</p>
    {creating && <p className="sale-notice">This is an example source record. Replace its identifying fields before creating a new record.
      {(kind === "mrt_exits" || kind === "hawker_centres") && " Use a unique properties.OBJECTID for a new map record."}</p>}
    <form onSubmit={save}>
      <label className="field" htmlFor="admin-json">Source record (JSON)</label>
      <textarea id="admin-json" spellCheck="false" value={content} onChange={(event) => setContent(event.target.value)} />
      {error && <p className="sale-notice" role="alert">{error}</p>}
      <div className="admin-editor-actions"><button className="primary-button" type="submit" disabled={busy}>
        {busy ? "Working…" : creating ? "Create record" : "Save changes"}
      </button></div>
    </form>
    {!creating && <div className="admin-delete">
      <h3>Delete this record</h3>
      <p>Deletion also removes child records owned by this source record. Check the record before proceeding.</p>
      <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
        I confirm deletion of this record and its owned child records.</label>
      <button type="button" disabled={!confirmed || busy} onClick={remove}>Delete record</button>
    </div>}
  </section>;
}

export default function Admin() {
  const [session, setSession] = useState({ kind: "loading" });
  const [sessionRetry, setSessionRetry] = useState(0);
  const [kind, setKind] = useState("transactions");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [browse, setBrowse] = useState({ kind: "loading" });
  const [browseRetry, setBrowseRetry] = useState(0);
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState("");
  const editorRequest = useRef(0);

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

  useEffect(() => {
    if (session.kind !== "ready" || !session.data.authenticated) return;
    const controller = new AbortController();
    setBrowse({ kind: "loading" });
    const query = new URLSearchParams({ q: search, page: String(page), page_size: "20" });
    getJson(`/api/admin/records/${kind}?${query}`, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setBrowse({ kind: "ready", data }); })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error.status === 401) {
          setEditor(null);
          setSession({ kind: "loading" });
          setSessionRetry((value) => value + 1);
        } else setBrowse({ kind: "error", error });
      });
    return () => controller.abort();
  }, [session, kind, search, page, browseRetry]);

  function changeKind(next) {
    editorRequest.current += 1;
    setKind(next);
    setEditor(null);
    setSearchInput("");
    setSearch("");
    setPage(1);
    setNotice("");
  }

  function unauthorized() {
    editorRequest.current += 1;
    setEditor(null);
    setSession({ kind: "loading" });
    setSessionRetry((value) => value + 1);
  }

  async function openEditor(mode, row) {
    const current = ++editorRequest.current;
    setEditor({ mode, kind: "loading" });
    setNotice("");
    const path = `/api/admin/records/${kind}/${mode === "create" ? "template" : row.id}`;
    try {
      const response = await getJson(path);
      if (current !== editorRequest.current) return;
      setEditor({ mode, id: row?.id,
        label: row ? (row.blk_no || row.name ? recordLabel(kind, row) : `Record #${row.id}`) : "",
        text: JSON.stringify(response.record, null, 2) });
    } catch (error) {
      if (current === editorRequest.current) {
        if (error.status === 401) unauthorized();
        else setEditor({ mode, kind: "error", error });
      }
    }
  }

  function saved(id, created) {
    setNotice(created ? `Record #${id} created.` : `Record #${id} saved.`);
    setBrowseRetry((value) => value + 1);
    if (created) openEditor("edit", { id, name: `Record #${id}` });
  }

  function deleted() {
    setNotice("Record deleted.");
    setEditor(null);
    setBrowseRetry((value) => value + 1);
  }

  async function logout() {
    try {
      const data = await sendJson("/api/admin/logout", "POST", {}, session.data.csrf_token);
      setSession({ kind: "ready", data });
      setEditor(null);
    } catch {
      setNotice("Sign out failed. Try again.");
    }
  }

  return <div className="page-wrap admin-page">
    <header className="page-intro"><div><p className="eyebrow">Source data management</p>
      <h1>Administration</h1>
      <p>Review and maintain the five imported source datasets. Changes are validated before saving.</p>
    </div></header>
    {session.kind === "loading" && <div className="feedback" role="status">Checking administrator session…</div>}
    {session.kind === "error" && <div className="feedback" role="alert">
      <h2>Administration is unavailable</h2><p>Could not check your session.</p>
      <button type="button" onClick={() => setSessionRetry((value) => value + 1)}>Try again</button>
    </div>}
    {session.kind === "ready" && !session.data.authenticated && <Login csrfToken={session.data.csrf_token}
      onLogin={(data) => setSession({ kind: "ready", data })} />}
    {session.kind === "ready" && session.data.authenticated && <>
      <div className="admin-toolbar panel"><label className="field">Dataset
        <select value={kind} onChange={(event) => changeKind(event.target.value)}>
          {DATASETS.map(([key, label, storage]) => <option value={key} key={key}>{label} · {storage}</option>)}
        </select></label>
        <div className="admin-toolbar-actions"><button type="button" onClick={() => openEditor("create")}>Create record</button>
          <button className="text-button" type="button" onClick={logout}>Sign out</button></div>
      </div>
      {notice && <p className="admin-success" role="status">{notice}</p>}
      <div className="admin-layout"><section className="admin-browser panel" aria-label="Source records">
        <div><p className="eyebrow">Find a source record</p><h2>{DATASETS.find(([key]) => key === kind)[1]}</h2></div>
        <form className="admin-search" onSubmit={(event) => { event.preventDefault(); setSearch(searchInput.trim()); setPage(1); }}>
          <label className="field">Name or address
            <input type="search" value={searchInput} maxLength="100"
              onChange={(event) => setSearchInput(event.target.value)} placeholder="Search records" />
          </label><button type="submit">Search</button>
        </form>
        {browse.kind === "loading" && <p role="status">Loading records…</p>}
        {browse.kind === "error" && <div className="feedback compact" role="alert">
          <p>{browse.error.status === 401 ? "Your session expired. Reload to sign in again." : "Records are unavailable. Try again."}</p>
          <button type="button" onClick={() => setBrowseRetry((value) => value + 1)}>Retry</button></div>}
        {browse.kind === "ready" && <>
          {browse.data.items.length === 0 ? <p>No records found. Try another name or address.</p>
            : <ul className="admin-records">{browse.data.items.map((row) => <li key={row.id}>
              <div><strong>{recordLabel(kind, row)}</strong><span>Record #{recorded(row.id)}</span></div>
              <button type="button" onClick={() => openEditor("edit", row)}>Open record</button>
            </li>)}</ul>}
          <div className="admin-pages"><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" disabled={!browse.data.has_more} onClick={() => setPage(page + 1)}>Next</button></div>
        </>}
      </section>
      <div className="admin-editor-slot">
        {editor?.kind === "loading" && <div className="feedback" role="status">Loading source record…</div>}
        {editor?.kind === "error" && <div className="feedback" role="alert">Could not load this record.
          <button type="button" onClick={() => setEditor(null)}>Close</button></div>}
        {editor && !editor.kind && <RecordEditor key={`${kind}-${editor.mode}-${editor.id}`}
          kind={kind} editor={editor} setEditor={setEditor} csrfToken={session.data.csrf_token}
          onSaved={saved} onDeleted={deleted} onUnauthorized={unauthorized} />}
        {!editor && <div className="admin-placeholder panel"><h2>Select a record to inspect</h2>
          <p>Open a record from the list to review, update, or delete it. Choose Create record to start from an example.</p></div>}
      </div></div>
    </>}
  </div>;
}
