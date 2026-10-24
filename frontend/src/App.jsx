import { Link, NavLink, Route, Routes } from "react-router";
import Explore from "./pages/Explore";

export default function App() {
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
          </nav>
          <span className="header-note">Resale data explorer</span>
        </div>
      </header>
      <main id="main-content">
        <Routes>
          <Route path="/" element={<Explore />} />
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
