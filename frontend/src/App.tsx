import { useEffect, useRef, useState } from "react";
import { Routes, Route, NavLink, Link, useNavigate, useLocation } from "react-router-dom";
import { format } from "date-fns";
import {
  Home,
  Bell,
  Share2,
  Search,
  Upload,
  Radio,
  ScanSearch,
  Sprout,
  Calendar,
  Menu,
  X,
  Briefcase,
  Loader2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import BrandEmblem from "./components/BrandEmblem";
import { fetchAlertStats, fetchScanJobs } from "./api/client";
import DashboardPage from "./pages/DashboardPage";
import AlertsPage from "./pages/AlertsPage";
import GraphPage from "./pages/GraphPage";
import SearchPage from "./pages/SearchPage";
import ChannelsPage from "./pages/ChannelsPage";
import ImportPage from "./pages/ImportPage";
import ScanPage from "./pages/ScanPage";
import SeedPerformancePage from "./pages/SeedPerformancePage";

interface NavItem {
  to: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  badge?: "unreviewed" | "scan_running";
}

const NAV_GROUPS: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: "/", label: "Dashboard", hint: "Case Overview & threat analytics", icon: Home },
      { to: "/alerts", label: "Alerts", hint: "Review flagged messages & case queue", icon: Bell, badge: "unreviewed" },
      { to: "/graph", label: "Investigation", hint: "Entity & syndicate graph", icon: Share2 },
      { to: "/search", label: "Entity Search", hint: "Look up a phone, UPI, handle, or wallet", icon: Search },
      { to: "/channels", label: "Watchlist", hint: "Monitored channel watchlist", icon: Radio },
    ],
  },
  {
    title: "Collection",
    items: [
      { to: "/scan", label: "Channel Scanner", hint: "Discover and deep-scan public channels", icon: ScanSearch, badge: "scan_running" },
      { to: "/seeds", label: "Search Seeds", hint: "Search keywords & performance", icon: Sprout },
      { to: "/import", label: "Data Import", hint: "Validate & upload CSV / JSON datasets", icon: Upload },
    ],
  },
];

/** Top white command bar matching the institutional dashboard design. */
function TopBar({
  online,
  mobileNavOpen,
  onToggleMobileNav,
}: {
  online: boolean | null;
  mobileNavOpen: boolean;
  onToggleMobileNav: () => void;
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [now, setNow] = useState(new Date());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);

  return (
    <header className="shrink-0 h-16 bg-white border-b border-slate-200 flex items-center gap-4 px-4 lg:px-7">
      <button
        type="button"
        onClick={onToggleMobileNav}
        className="lg:hidden p-2 rounded-lg text-slate-600 hover:text-navy-900 hover:bg-slate-100"
        aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
      >
        {mobileNavOpen ? <X size={19} /> : <Menu size={19} />}
      </button>

      {/* Global Search Input */}
      <form
        className="relative flex-1 max-w-xl"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`);
        }}
      >
        <label htmlFor="global-identifier-search" className="sr-only">
          Search identifier globally
        </label>
        <Search
          size={15}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
        />
        <input
          ref={inputRef}
          id="global-identifier-search"
          name="global_identifier_search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search identifier – phone, UPI ID, @handle, wallet…"
          className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-10 pr-8 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-navy-600 focus:outline-none transition-colors"
        />
        {q && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              inputRef.current?.focus();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            aria-label="Clear global search"
          >
            <X size={14} />
          </button>
        )}
      </form>

      {/* Status + Clock + Analyst Badge */}
      <div className="ml-auto flex items-center gap-4 lg:gap-5 shrink-0">
        <div className="hidden md:flex items-center gap-2 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-full">
          <span
            className={`w-2 h-2 rounded-full ${
              online === false
                ? "bg-red-500"
                : online
                ? "bg-emerald-500"
                : "bg-slate-400 animate-pulse"
            }`}
          />
          <span>
            {online === false ? "Backend Offline" : online ? "Backend Online" : "Connecting…"}
          </span>
        </div>

        <span className="hidden md:block h-6 w-px bg-slate-200" />

        <div className="hidden sm:flex items-center gap-2.5 text-slate-700">
          <Calendar size={16} className="text-slate-400 shrink-0" />
          <div className="leading-tight">
            <span className="block text-xs font-semibold text-slate-800">
              {format(now, "EEE, d MMM yyyy")}
            </span>
            <span className="block text-[11px] text-slate-400 tabular-nums">
              {format(now, "HH:mm")} Local Time
            </span>
          </div>
        </div>

        <span className="hidden sm:block h-6 w-px bg-slate-200" />

        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-full bg-navy-800 text-white text-xs font-bold flex items-center justify-center shadow-sm">
            AS
          </span>
          <div className="hidden xl:block leading-tight">
            <span className="block text-xs font-semibold text-slate-900">Aditya Sopra</span>
            <span className="block text-[11px] text-slate-500 flex items-center gap-1">
              <Briefcase size={10} className="inline text-slate-400" /> Analyst
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}

function SidebarContent({
  unreviewed,
  activeScanCount,
  expanded,
  onNavigate,
}: {
  unreviewed: number | null;
  activeScanCount: number;
  expanded: boolean;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex flex-col h-full bg-navy-900 text-white select-none overflow-hidden">
      {/* Official Emblem Header (fixed icon anchor for zero jitter) */}
      <Link
        to="/"
        onClick={onNavigate}
        title="TeleMonitor — Cyber Crime Intelligence Unit"
        className="h-[88px] px-3.5 flex items-center gap-3 border-b border-white/10 group overflow-hidden shrink-0"
      >
        <div className="w-[44px] h-[52px] shrink-0 flex items-center justify-center">
          <BrandEmblem
            className="w-10 h-12 opacity-95 group-hover:scale-105 transition-transform"
            variant="light"
          />
        </div>
        <div
          className={`min-w-0 flex-1 whitespace-nowrap transition-opacity duration-150 ${
            expanded ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        >
          <span className="block font-serif font-bold text-lg tracking-wide text-white leading-tight">
            TeleMonitor
          </span>
          <span className="block text-[10.5px] text-slate-300 mt-0.5 leading-tight truncate">
            Cyber Crime Intelligence Unit
          </span>
          <span className="inline-block mt-1.5 px-2 py-0.5 rounded bg-white/10 text-[9.5px] font-medium tracking-wider uppercase text-slate-200 border border-white/10">
            Safer Digital India
          </span>
        </div>
      </Link>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-4 space-y-4">
        {NAV_GROUPS.map((group, gi) => (
          <div key={gi}>
            {group.title && (
              <div className="h-5 mb-1.5 flex items-center px-3 overflow-hidden">
                {expanded ? (
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-400 whitespace-nowrap">
                    {group.title}
                  </p>
                ) : (
                  <span className="w-5 h-px bg-white/20 mx-auto" aria-hidden="true" />
                )}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map(({ to, label, hint, icon: Icon, badge }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === "/"}
                  title={expanded ? hint : `${label} — ${hint}`}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `relative group flex items-center gap-3 h-10 pl-[17px] pr-3 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap overflow-hidden ${
                      isActive
                        ? "bg-navy-100 text-navy-900 font-semibold shadow-sm"
                        : "text-slate-200/85 hover:bg-white/10 hover:text-white"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        size={18}
                        className={
                          isActive
                            ? "text-navy-800 shrink-0"
                            : "text-slate-300/85 group-hover:text-white shrink-0"
                        }
                      />
                      {!expanded && badge === "unreviewed" && unreviewed ? (
                        <span
                          className="absolute top-2 left-[32px] w-2 h-2 rounded-full bg-red-500 ring-2 ring-navy-900"
                          aria-label={`${unreviewed} unreviewed alerts`}
                        />
                      ) : null}
                      {!expanded && badge === "scan_running" && activeScanCount > 0 ? (
                        <span
                          className="absolute top-2 left-[32px] w-2 h-2 rounded-full bg-sky-400 animate-ping"
                          aria-label={`${activeScanCount} background scan active`}
                        />
                      ) : null}
                      <span
                        className={`flex-1 truncate transition-opacity duration-150 ${
                          expanded ? "opacity-100" : "opacity-0 pointer-events-none"
                        }`}
                      >
                        {label}
                      </span>
                      {expanded && badge === "unreviewed" && unreviewed ? (
                        <span
                          className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-full min-w-[1.3rem] text-center shrink-0 ${
                            isActive ? "bg-red-600 text-white" : "bg-red-500 text-white"
                          }`}
                        >
                          {unreviewed}
                        </span>
                      ) : null}
                      {expanded && badge === "scan_running" && activeScanCount > 0 ? (
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full shrink-0 ${
                            isActive
                              ? "bg-navy-800 text-white"
                              : "bg-sky-500/20 text-sky-200 border border-sky-400/40"
                          }`}
                        >
                          <Loader2 size={10} className="animate-spin" />
                          Scan
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Institutional Attribution */}
      <div className="px-3 py-3.5 border-t border-white/10 bg-navy-950/60 flex items-center gap-3 whitespace-nowrap overflow-hidden shrink-0">
        <div className="w-[48px] shrink-0 flex items-center justify-center">
          <BrandEmblem className="w-7 h-8 opacity-85" variant="light" />
        </div>
        <div
          className={`min-w-0 leading-tight transition-opacity duration-150 ${
            expanded ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        >
          <p className="text-[11px] font-semibold text-slate-200 truncate">
            Ministry of Home Affairs
          </p>
          <p className="text-[10px] text-slate-400 truncate">
            Government of India
          </p>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [online, setOnline] = useState<boolean | null>(null);
  const [unreviewed, setUnreviewed] = useState<number | null>(null);
  const [activeScanCount, setActiveScanCount] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [sidebarFocused, setSidebarFocused] = useState(false);
  const location = useLocation();

  const desktopExpanded = sidebarHovered || sidebarFocused;

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const refreshScanCount = () =>
      fetchScanJobs(0, 5)
        .then((jobs) => {
          setActiveScanCount(
            jobs.filter((j) => j.status === "running" || j.status === "pending").length
          );
        })
        .catch(() => {});

    const ping = () => {
      fetchAlertStats()
        .then((s) => {
          setOnline(true);
          setUnreviewed(s.unreviewed ?? null);
        })
        .catch(() => setOnline(false));
      void refreshScanCount();
    };

    ping();
    window.addEventListener("tm:scan-state-changed", refreshScanCount);
    const t = setInterval(ping, activeScanCount > 0 ? 8_000 : 30_000);
    return () => {
      clearInterval(t);
      window.removeEventListener("tm:scan-state-changed", refreshScanCount);
    };
  }, [activeScanCount]);

  return (
    <div className="h-screen flex overflow-hidden bg-[#f4f6fa]">
      {/* Desktop Collapsible Rail Sidebar: pushes layout cleanly so it never overlaps page content */}
      <aside
        onMouseEnter={() => setSidebarHovered(true)}
        onMouseLeave={() => setSidebarHovered(false)}
        onFocus={(e) => {
          if (e.target instanceof HTMLElement && e.target.matches(":focus-visible")) {
            setSidebarFocused(true);
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setSidebarFocused(false);
          }
        }}
        className={`hidden lg:block shrink-0 h-full transition-[width] duration-200 ease-out z-30 ${
          desktopExpanded ? "w-64 shadow-xl" : "w-[72px] shadow-md"
        }`}
        aria-label="Primary Sidebar Navigation"
      >
        <SidebarContent
          unreviewed={unreviewed}
          activeScanCount={activeScanCount}
          expanded={desktopExpanded}
        />
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex bg-navy-950/50 backdrop-blur-[1px]"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            className="w-64 h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <SidebarContent
              unreviewed={unreviewed}
              activeScanCount={activeScanCount}
              expanded={true}
              onNavigate={() => setMobileNavOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Right Column: White Topbar + Scrollable Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          online={online}
          mobileNavOpen={mobileNavOpen}
          onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
        />

        <main className="flex-1 min-h-0 overflow-y-auto">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/scan" element={<ScanPage />} />
            <Route path="/graph" element={<GraphPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/channels" element={<ChannelsPage />} />
            <Route path="/seeds" element={<SeedPerformancePage />} />
            <Route path="/import" element={<ImportPage />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
