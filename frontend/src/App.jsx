import { lazy, Suspense, useEffect, useState } from "react";
import {
  ChartLine, Columns2, Compass, LogIn, MapPin, Menu, PanelLeft, X,
} from "lucide-react";
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarInset,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarProvider, useSidebar,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Loading } from "@/components/states";
import Explore from "./pages/Explore";
import SaleDetail from "./pages/SaleDetail";
import Compare from "./pages/Compare";
import SaleSearch, { withKeywords } from "./SaleSearch";
import { SelectionBar, SelectionProvider, useSelection } from "./selection";
import { AdminAccount, AdminSessionProvider, BarePageProvider, Brand, ThemeButton, useAdminSession } from "./shell";

const Trends = lazy(() => import("./pages/Trends"));
const Insights = lazy(() => import("./pages/Insights"));
const Admin = lazy(() => import("./pages/Admin"));

const NAVIGATION = [
  { to: "/", label: "Explore", icon: Compass, end: true },
  { to: "/compare", label: "Compare", icon: Columns2 },
  { to: "/trends", label: "Trends", icon: ChartLine },
  { to: "/insights", label: "Insights", icon: MapPin },
];

const PAGE_NAMES = [
  ["/sales/", "Sale Detail"], ["/compare", "Compare"], ["/trends", "Trends"],
  ["/insights", "Insights"], ["/admin", "Administration"],
];

const MOBILE_NAMES = { "/": "HDBMS", "/admin": "Admin" };

function pageName(pathname) {
  if (pathname === "/") return "Explore";
  return PAGE_NAMES.find(([prefix]) => pathname.startsWith(prefix))?.[1] || "Page Not Found";
}

function HeaderSearch() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Explore has its own large search box, and Admin searches its own records.
  if (pathname === "/" || pathname === "/admin") return null;
  return <SaleSearch compact value="" onSearch={(value) => {
    const next = withKeywords("", value);
    navigate(next.size ? `/?${next}` : "/");
  }} />;
}

function AppSidebar() {
  const { ids } = useSelection();
  const { pathname } = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  const { signedIn } = useAdminSession();
  return (
    <Sidebar id="main-navigation">
      <SidebarHeader className="flex-row items-center justify-between p-3">
        <Brand />
        {isMobile && <Button variant="ghost" size="icon" aria-label="Close menu"
          onClick={() => setOpenMobile(false)}><X aria-hidden="true" /></Button>}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Main navigation">
            <SidebarMenu>
              {NAVIGATION.map(({ to, label, icon: Icon, end }) => (
                <SidebarMenuItem key={to}>
                  <SidebarMenuButton asChild isActive={end ? pathname === to : pathname.startsWith(to)}
                    className="transition-[width,height,padding,background-color,color]">
                    <NavLink to={to} end={end} onClick={() => setOpenMobile(false)}>
                      <Icon aria-hidden="true" />{label}
                    </NavLink>
                  </SidebarMenuButton>
                  {to === "/compare" && ids.length > 0 && <SidebarMenuBadge aria-hidden="true"
                    className="rounded-full bg-primary px-2 text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-[active=true]/menu-button:text-primary-foreground">
                    {ids.length}</SidebarMenuBadge>}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="flex-row items-center justify-between gap-2 p-3">
        {signedIn
          ? <NavLink to="/admin" onClick={() => setOpenMobile(false)}
            className={({ isActive }) => `flex min-h-9 flex-1 items-center gap-2 rounded-md px-2 text-sm hover:bg-sidebar-accent ${isActive ? "bg-sidebar-accent font-medium" : ""}`}>
            <AdminAccount className="flex items-center gap-2 font-medium" /></NavLink>
          : <Button asChild variant="outline" size="sm" className="flex-1 justify-start">
            <NavLink to="/admin" onClick={() => setOpenMobile(false)}><LogIn aria-hidden="true" />Admin log in</NavLink>
          </Button>}
        <ThemeButton />
      </SidebarFooter>
    </Sidebar>
  );
}

function Crumb({ children }) {
  return <p className="truncate text-sm"><Link to="/" className="text-muted-foreground hover:text-foreground">Explore</Link>
    <span className="mx-1.5 text-muted-foreground" aria-hidden="true">/</span><span className="font-medium">{children}</span></p>;
}

function NotFound() {
  useEffect(() => {
    document.title = "Page Not Found · HDBMS";
    return () => { document.title = "Explore Past HDB Sales · HDBMS"; };
  }, []);
  return <div className="mx-auto max-w-xl px-4 py-16 text-center">
    <h1 className="page-title">Page Not Found</h1>
    <p className="mt-2 text-muted-foreground">This page is not available.</p>
    <Button asChild className="mt-6"><Link to="/">Return to Explore</Link></Button>
  </div>;
}

function TopBar() {
  const { pathname, search } = useLocation();
  const { isMobile, openMobile, toggleSidebar } = useSidebar();
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur md:px-6">
      {/* A sale's page puts its back link in the phone top bar. */}
      {isMobile ? pathname.startsWith("/sales/") ? <div id="mobile-back" className="min-w-0" />
        : <Brand label={MOBILE_NAMES[pathname] || pageName(pathname)} /> : <>
        <Button variant="ghost" size="icon" className="-ml-2 size-8" aria-label="Toggle sidebar"
          onClick={toggleSidebar}><PanelLeft aria-hidden="true" /></Button>
        <Separator orientation="vertical" className="h-4" />
        {pathname === "/" && new URLSearchParams(search).get("view") === "map" ? <Crumb>Map</Crumb>
          // A sale's page draws its address into this slot once it loads.
          : pathname.startsWith("/sales/") ? <Crumb><span id="crumb-current" /></Crumb>
            : <p className="truncate text-sm font-medium">{pageName(pathname)}</p>}
      </>}
      <div className="ml-auto flex items-center gap-2">
        <div className="hidden sm:block"><HeaderSearch /></div>
        {/* Pages can place actions here, such as the administrator's Sign out. */}
        <div className="header-actions flex items-center gap-2" id="header-actions" />
        {isMobile && <Button variant="outline" size="icon" aria-label="Open menu"
          aria-controls="main-navigation" aria-expanded={openMobile} onClick={toggleSidebar}>
          <Menu aria-hidden="true" />
        </Button>}
      </div>
    </header>
  );
}

function lazyPage(Page, message) {
  return <Suspense fallback={<Loading>{message}</Loading>}><Page /></Suspense>;
}

// The administrator sign-in stands alone, with only the logo and theme button.
function LogoBar() {
  return <header className="flex items-center justify-between px-6 py-5">
    <Brand />
    <ThemeButton className="size-9" />
  </header>;
}

function AppContent() {
  const [bare, setBare] = useState(false);
  const { pathname } = useLocation();
  return (
    <BarePageProvider onChange={setBare}>
    <AdminSessionProvider>
    <SidebarProvider className={bare ? "bg-muted/50" : undefined}>
      <a className="sr-only z-50 rounded-md bg-background px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        href="#main-content">Skip to content</a>
      {!bare && <AppSidebar />}
      <SidebarInset className={bare ? "min-w-0 bg-transparent" : "min-w-0"}>
        {bare ? <LogoBar /> : <TopBar />}
        <main id="main-content" className="flex-1">
          <div key={pathname} className="page-enter">
            <Routes>
              <Route path="/" element={<Explore />} />
              <Route path="/sales/:saleId" element={<SaleDetail />} />
              <Route path="/compare" element={<Compare />} />
              <Route path="/trends" element={lazyPage(Trends, "Opening trends…")} />
              <Route path="/insights" element={lazyPage(Insights, "Opening insights…")} />
              <Route path="/admin" element={lazyPage(Admin, "Opening administration…")} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </div>
        </main>
        {!bare && <footer className="border-t px-4 py-3 text-sm text-muted-foreground md:px-6">
          Data from HDB resale, property and buildings, MOE schools, LTA MRT exits, NEA hawker centres, and <a className="underline" href="https://www.onemap.gov.sg/" target="_blank" rel="noreferrer">OneMap / Singapore Land Authority</a> locations.
          {" "}<a className="underline" href="https://developers.data.gov.sg/open-data-licence" target="_blank" rel="noreferrer">data.gov.sg licence</a>
          {" · "}<a className="underline" href="https://www.onemap.gov.sg/legal/opendatalicence.html" target="_blank" rel="noreferrer">OneMap licence</a>.
        </footer>}
        {!bare && <SelectionBar />}
      </SidebarInset>
    </SidebarProvider>
    </AdminSessionProvider>
    </BarePageProvider>
  );
}

export default function App() {
  return <TooltipProvider><SelectionProvider><AppContent /></SelectionProvider></TooltipProvider>;
}
