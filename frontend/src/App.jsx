import { lazy, Suspense } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router";
import Explore from "./pages/Explore";
import SaleDetail from "./pages/SaleDetail";
import Compare from "./pages/Compare";
import { SelectionBar, SelectionProvider, useSelection } from "./selection";

const Trends = lazy(() => import("./pages/Trends"));
const Admin = lazy(() => import("./pages/Admin"));

function AppContent() {
  const { ids } = useSelection();
  const { pathname } = useLocation();
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/" aria-label="HDBMS home">
            <span className="brand-mark" aria-hidden="true">H</span>
            <span>HDBMS</span>
          </Link>
          <nav aria-label="Main navigation">
            <NavLink to="/" end className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Explore
            </NavLink>
            <NavLink to="/compare" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Compare{ids.length > 0 ? ` (${ids.length})` : ""}
            </NavLink>
            <NavLink to="/trends" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Trends
            </NavLink>
            <NavLink to="/admin" className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
              Admin
            </NavLink>
          </nav>
          <span className="header-note">Resale data explorer</span>
        </div>
      </header>
      {pathname !== "/admin" && <SelectionBar />}
      <main id="main-content">
        <Routes>
          <Route path="/" element={<Explore />} />
          <Route path="/sales/:saleId" element={<SaleDetail />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/trends" element={<Suspense fallback={<div className="feedback" role="status">Opening trends…</div>}><Trends /></Suspense>} />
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
