import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { RiCloseLine, RiLock2Line, RiMenuLine } from "react-icons/ri";
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import Explore from "./pages/Explore";
import SaleDetail from "./pages/SaleDetail";
import Compare from "./pages/Compare";
import SaleSearch, { withKeywords } from "./SaleSearch";
import { SelectionBar, SelectionProvider, useSelection } from "./selection";

const Trends = lazy(() => import("./pages/Trends"));
const Insights = lazy(() => import("./pages/Insights"));
const Admin = lazy(() => import("./pages/Admin"));
const Shortlist = lazy(() => import("./pages/Shortlist"));

function HeaderSearch() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const onExplore = pathname === "/";
  const current = onExplore ? new URLSearchParams(search).get("q") || "" : "";

  if (pathname === "/admin") return null;
  // On Explore, a header search keeps the current filters; elsewhere it starts fresh.
  return <SaleSearch compact value={current} onSearch={(value) => {
    const next = withKeywords(onExplore ? search : "", value);
    navigate(next.size ? `/?${next}` : "/");
  }} />;
}

function AppContent() {
  const { pathname } = useLocation();
  const { ids } = useSelection();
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
            <span className="brand-mark" aria-hidden="true" />
            <span>HDBMS</span>
          </Link>
          {/* Pages can place an action here for phones, beside the menu button. */}
          <div className="header-actions" id="header-actions" />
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
            <NavLink to="/compare" aria-label="Compare"
              className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Compare{ids.length > 0 && <span className="nav-count" aria-hidden="true">{ids.length}</span>}
            </NavLink>
            <NavLink to="/trends" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Trends
            </NavLink>
            <NavLink to="/insights" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Insights
            </NavLink>
            <NavLink to="/admin"
              className={({ isActive }) => isActive ? "nav-link admin-link active" : "nav-link admin-link"}>
              <RiLock2Line aria-hidden="true" />Admin
            </NavLink>
          </nav>
          <HeaderSearch />
        </div>
      </header>
      <SelectionBar />
      <main id="main-content">
        <Routes>
          <Route path="/" element={<Explore />} />
          <Route path="/sales/:saleId" element={<SaleDetail />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/trends" element={<Suspense fallback={<div className="feedback" role="status">Opening trends…</div>}><Trends /></Suspense>} />
          <Route path="/insights" element={<Suspense fallback={<div className="feedback" role="status">Opening insights…</div>}><Insights /></Suspense>} />
          <Route path="/shortlist" element={<Suspense fallback={<div className="feedback" role="status">Opening location ranking…</div>}><Shortlist /></Suspense>} />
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
