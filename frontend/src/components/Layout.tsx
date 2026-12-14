import { AnimatePresence, motion } from "framer-motion";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { PrismaticCanvas } from "./PrismaticCanvas";

const NAV_ITEMS = [
  { to: "/", label: "Overview", end: true },
  { to: "/methods", label: "Methods" },
  { to: "/datasets", label: "Datasets" },
  { to: "/experiment", label: "Lab" },
  { to: "/results", label: "Results" },
  { to: "/insights/findings", label: "Insights", matchPrefix: "/insights" },
];

const INSIGHT_TABS = [
  { to: "/insights/performance", label: "Performance" },
  { to: "/insights/findings", label: "Findings & Analysis" },
  { to: "/insights/limitations", label: "Limitations & Conclusion" },
];

export function Layout() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const inInsights = location.pathname.startsWith("/insights");

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="prism-bg relative min-h-screen flex flex-col text-[#F8FAFC] overflow-x-clip">
      <PrismaticCanvas />

      {/* Spatial VisionOS Floating Pill Header (Option 1) */}
      <header className="sticky top-0 z-40 pt-4 px-4 sm:px-6">
        <div className="mx-auto max-w-[1040px] glass-nav-pill rounded-full px-3 sm:px-4 h-14 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 pl-1 shrink-0 group">
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] group-hover:border-cyan-300/60 transition-colors">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <polygon
                  points="12,2 21,7 21,17 12,22 3,17 3,7"
                  stroke="url(#prismLogo)"
                  strokeWidth="1.8"
                  fill="rgba(255,255,255,0.06)"
                />
                <path d="M12 2V22M3 7L21 17" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
                <defs>
                  <linearGradient id="prismLogo" x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#22D3EE" />
                    <stop offset="0.5" stopColor="#F8FAFC" />
                    <stop offset="1" stopColor="#EC4899" />
                  </linearGradient>
                </defs>
              </svg>
            </span>
            <span className="text-xs sm:text-sm font-semibold tracking-[0.14em] text-white">
              PROJECT LINEAR
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = item.matchPrefix
                ? location.pathname.startsWith(item.matchPrefix)
                : item.end
                  ? location.pathname === item.to
                  : location.pathname.startsWith(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`relative rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    active ? "text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="vision-nav-active"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full border border-white/20 bg-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/experiment"
              className="pearl-btn hidden sm:inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
            >
              Run Lab
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden rounded-full border border-white/15 bg-white/[0.08] p-2 text-white"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile drawer */}
        <AnimatePresence>
          {menuOpen && (
            <motion.nav
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              aria-label="Mobile"
              className="md:hidden mx-auto mt-2 max-w-[1040px] glass-panel-prism p-3 space-y-1"
            >
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `block rounded-xl px-3.5 py-2 text-sm font-medium ${
                      isActive ? "bg-white/12 text-white" : "text-slate-300 hover:bg-white/5"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <div className="pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                {INSIGHT_TABS.map((t) => (
                  <Link
                    key={t.to}
                    to={t.to}
                    className="rounded-full border border-white/12 bg-white/5 px-3 py-1 text-xs text-slate-300"
                  >
                    {t.label}
                  </Link>
                ))}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>

        {/* Secondary Insights floating pill */}
        {inInsights && (
          <div className="mx-auto mt-3 flex max-w-[1040px] justify-center">
            <div className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-black/55 p-1 backdrop-blur-xl">
              {INSIGHT_TABS.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={({ isActive }) =>
                    `rounded-full px-3.5 py-1 text-xs font-medium transition-all ${
                      isActive
                        ? "bg-white/15 text-white border border-white/20"
                        : "text-slate-400 hover:text-white"
                    }`
                  }
                >
                  {tab.label}
                </NavLink>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="relative z-10 flex-1 mx-auto w-full max-w-[1320px] px-4 sm:px-6 py-8 sm:py-10">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="relative z-10 border-t border-white/10 bg-black/45 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1320px] flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 sm:px-6 py-5 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold tracking-wider text-white">PROJECT LINEAR</span>
            <span>Two Methods. One Model. One Shared Experiment.</span>
          </div>
          <Link to="/insights/limitations" className="text-[#22D3EE] hover:underline">
            Evidence &amp; Limitations
          </Link>
        </div>
      </footer>
    </div>
  );
}
