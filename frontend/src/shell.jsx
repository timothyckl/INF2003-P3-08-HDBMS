import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { House, Moon, Sun } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { getJson } from "./api";
import { preferredTheme, saveTheme } from "./theme";

const BareContext = createContext(() => {});

// Lets a page such as the administrator sign-in hide the sidebar and top bar.
export function BarePageProvider({ onChange, children }) {
  return <BareContext.Provider value={onChange}>{children}</BareContext.Provider>;
}

const AdminContext = createContext({ signedIn: false, setSignedIn: () => {} });

const ADMIN_HINT = "hdbms:admin-signed-in";

function readHint() {
  try { return localStorage.getItem(ADMIN_HINT) === "1"; } catch { return false; }
}

function saveHint(signedIn) {
  try {
    if (signedIn) localStorage.setItem(ADMIN_HINT, "1");
    else localStorage.removeItem(ADMIN_HINT);
  } catch { /* storage unavailable */ }
}

// Shares whether the administrator is signed in, so the sidebar can show the account.
// Only a browser that signed in before asks the server, so viewers send no extra request.
export function AdminSessionProvider({ children }) {
  const [signedIn, setState] = useState(readHint);
  const setSignedIn = useCallback((value) => { saveHint(value); setState(value); }, []);
  useEffect(() => {
    if (!readHint()) return undefined;
    const controller = new AbortController();
    getJson("/api/admin/session", controller.signal)
      .then((data) => { if (!controller.signal.aborted) setSignedIn(Boolean(data.authenticated)); })
      .catch(() => {});
    return () => controller.abort();
  }, [setSignedIn]);
  return <AdminContext.Provider value={{ signedIn, setSignedIn }}>{children}</AdminContext.Provider>;
}

export function useAdminSession() {
  return useContext(AdminContext);
}

export function AdminAccount({ className }) {
  return <span className={className}>
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs" aria-hidden="true">A</span>admin</span>;
}

export function useBarePage(active) {
  const setBare = useContext(BareContext);
  useEffect(() => {
    setBare(active);
    return () => setBare(false);
  }, [active, setBare]);
}

// Light mode spreads out in a circle from the button; for dark mode the light
// page shrinks back into the button. Browsers without view transitions, and
// viewers who prefer reduced motion, switch at once.
function revealTheme(button, change, toDark) {
  const root = document.documentElement;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduced) {
    change();
    return;
  }
  const { left, top, width, height } = button.getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const small = `circle(0px at ${x}px ${y}px)`;
  const full = `circle(${radius}px at ${x}px ${y}px)`;
  // Colour transitions are paused so only the circle moves. theme-shrinking
  // puts the old (light) page on top so it can shrink away.
  root.classList.add("theme-switching");
  if (toDark) root.classList.add("theme-shrinking");
  const transition = document.startViewTransition(() => flushSync(change));
  let circle;
  transition.ready.then(() => {
    circle = root.animate(
      { clipPath: toDark ? [full, small] : [small, full] },
      { duration: 600, easing: "ease-in-out", fill: "forwards",
        pseudoElement: toDark ? "::view-transition-old(root)" : "::view-transition-new(root)" },
    );
  });
  transition.finished.finally(() => {
    root.classList.remove("theme-switching", "theme-shrinking");
    circle?.cancel();
  });
}

export function ThemeButton({ className = "size-8" }) {
  const [theme, setTheme] = useState(preferredTheme);
  const next = theme === "dark" ? "light" : "dark";
  return <Button variant="outline" size="icon" className={className}
    aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}
    onClick={(event) => revealTheme(event.currentTarget, () => { saveTheme(next); setTheme(next); }, next === "dark")}>
    {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
  </Button>;
}

// On phones the top bar names the current page beside the logo.
export function Brand({ label = "HDBMS" }) {
  return <span className="flex items-center gap-2.5 text-sm font-medium">
    <Link to="/" aria-label="HDBMS home"
      className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <House className="size-4" aria-hidden="true" />
    </Link>
    {label}
  </span>;
}
