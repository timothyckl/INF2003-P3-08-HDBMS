import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { RiCloseLine, RiMenuLine } from "react-icons/ri";
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import Explore from "./pages/Explore";
import SaleDetail from "./pages/SaleDetail";
import Compare from "./pages/Compare";
import { SelectionBar, SelectionProvider } from "./selection";

const Trends = lazy(() => import("./pages/Trends"));
const Insights = lazy(() => import("./pages/Insights"));
const Admin = lazy(() => import("./pages/Admin"));

const phoneWidth = window.matchMedia?.("(max-width: 560px)");

function subscribeToPhoneWidth(onChange) {
  phoneWidth?.addEventListener("change", onChange);
  return () => phoneWidth?.removeEventListener("change", onChange);
}

function HeaderSearch() {
  const narrow = useSyncExternalStore(subscribeToPhoneWidth, () => phoneWidth?.matches ?? false);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const onExplore = pathname === "/";
  const current = onExplore ? new URLSearchParams(search).get("q") || "" : "";
  const [text, setText] = useState(current);

  useEffect(() => setText(current), [current]);

  function submit(event) {
    event.preventDefault();
    const next = new URLSearchParams(onExplore ? search : "");
    const keywords = text.trim();
    if (keywords) next.set("q", keywords);
    else next.delete("q");
    next.delete("page");
    next.delete("map_block");
    const query = next.toString();
    navigate(query ? `/?${query}` : "/");
  }

  return (
    <form className="header-search" role="search" onSubmit={submit}>
      <input type="search" name="q" value={text} maxLength={100}
        onChange={(event) => setText(event.target.value)}
        aria-label="Search past sales" placeholder={narrow ? "Search" : "Search address, flat type or floor area"} />
      <button type="submit" aria-label="Search">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      </button>
    </form>
  );
}

function AppContent() {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    closeButtonRef.current?.focus();
    function closeOnEscape(event) {
      if (event.key === "Escape") closeMenu();
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  function closeMenu() {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/" aria-label="HDBMS home">
            <span className="brand-mark" aria-hidden="true">H</span>
            <span>HDBMS</span>
          </Link>
          <button className="menu-button" type="button" ref={menuButtonRef}
            aria-label="Open menu" aria-controls="main-navigation" aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}>
            <RiMenuLine aria-hidden="true" />
          </button>
          <div className={menuOpen ? "nav-backdrop open" : "nav-backdrop"}
            aria-hidden="true" onClick={closeMenu} />
          <nav id="main-navigation" className={menuOpen ? "open" : ""} aria-label="Main navigation">
            <button className="menu-close" type="button" ref={closeButtonRef}
              aria-label="Close menu" onClick={closeMenu}>
              <RiCloseLine aria-hidden="true" />
            </button>
            <NavLink to="/" end className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Explore
            </NavLink>
            <NavLink to="/compare" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Compare
            </NavLink>
            <NavLink to="/trends" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Trends
            </NavLink>
            <NavLink to="/insights" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Insights
            </NavLink>
            <NavLink to="/admin" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Admin
            </NavLink>
          </nav>
          <HeaderSearch />
        </div>
      </header>
      {pathname !== "/admin" && <SelectionBar />}
      <main id="main-content">
        <Routes>
          <Route path="/" element={<Explore />} />
          <Route path="/sales/:saleId" element={<SaleDetail />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/trends" element={<Suspense fallback={<div className="feedback" role="status">Opening trends…</div>}><Trends /></Suspense>} />
          <Route path="/insights" element={<Suspense fallback={<div className="feedback" role="status">Opening insights…</div>}><Insights /></Suspense>} />
          <Route path="/admin" element={<Suspense fallback={<div className="feedback" role="status">Opening administration…</div>}><Admin /></Suspense>} />
          <Route path="*" element={
            <div className="not-found panel">
              <h1>Page not found</h1>
              <p>This page is not available.</p>
              <Link to="/">Return to Explore</Link>
            </div>
          } />
        </Routes>
      </main>
      <footer className="site-footer">
        HDBMS · Historical HDB resale records for research and comparison
      </footer>
    </div>
  );
}

export default function App() {
  return <SelectionProvider><AppContent /></SelectionProvider>;
}
