import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

const NAV_ITEMS = [
  { to: "/", label: "Overview", end: true },
  { to: "/methods", label: "Methods" },
  { to: "/datasets", label: "Datasets" },
  { to: "/experiment", label: "Experiment" },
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
    <div className="lab-bg min-h-screen flex flex-col text-[#F5F3FF]">
      <header className="sticky top-0 z-40 border-b border-[#292642]/85 bg-[#080A18]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6 h-16">
          <Link to="/" className="flex items-center gap-2.5 group shrink-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#8055F6]/60 bg-[#8055F6]/20 shadow-[0_0_16px_-4px_rgba(128,85,246,0.75)]">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="2" y="9" width="2.5" height="5" rx="0.7" fill="#7775FF" />
                <rect x="6.75" y="5" width="2.5" height="9" rx="0.7" fill="#8055F6" />
                <rect x="11.5" y="2" width="2.5" height="12" rx="0.7" fill="#B18BFF" />
              </svg>
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-wide text-[#F5F3FF]">
                PROJECT LINEAR
              </span>
              <span className="hidden sm:block text-[10px] font-mono uppercase tracking-widest text-[#A5A6BE]">
                NE vs. Batch GD Lab
              </span>
            </div>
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
                  className={`relative px-3.5 py-2 text-sm font-medium transition-colors rounded-lg ${
                    active
                      ? "text-[#F5F3FF] bg-[#8055F6]/12"
                      : "text-[#A5A6BE] hover:text-[#F5F3FF] hover:bg-[#101329]/70"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="pointer-events-none absolute inset-x-2.5 -bottom-[13px] h-[2px] rounded-full bg-gradient-to-r from-[#7775FF] via-[#A78BFA] to-[#B18BFF] shadow-[0_0_10px_rgba(167,139,250,0.9)]" />
                  )}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              to="/experiment"
              className="neon-btn hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white"
            >
              Run Experiment
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden rounded-lg border border-[#292642] bg-[#101329] p-2 text-[#F5F3FF]"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        <AnimatePresence>
          {menuOpen && (
            <motion.nav
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              aria-label="Mobile"
              className="md:hidden border-t border-[#292642] bg-[#0B0E20] px-4 py-3 space-y-1 overflow-hidden"
            >
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `block rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive
                        ? "bg-[#8055F6]/20 text-[#F5F3FF]"
                        : "text-[#A5A6BE] hover:bg-[#101329] hover:text-[#F5F3FF]"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <div className="pt-2 border-t border-[#292642]/70 flex flex-wrap gap-1.5">
                {INSIGHT_TABS.map((t) => (
                  <Link
                    key={t.to}
                    to={t.to}
                    className="rounded-md border border-[#292642] px-2.5 py-1 text-xs text-[#A5A6BE]"
                  >
                    {t.label}
                  </Link>
                ))}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>

        {/* Secondary navigation bar inside Insights */}
        {inInsights && (
          <div className="border-t border-[#292642]/70 bg-[#0A0D1E]/95">
            <div className="mx-auto flex max-w-[1360px] items-center gap-2 overflow-x-auto px-4 sm:px-6 py-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#A5A6BE] mr-2 shrink-0">
                Insights
              </span>
              {INSIGHT_TABS.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={({ isActive }) =>
                    `shrink-0 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-[#8055F6]/25 text-[#F5F3FF] border border-[#8055F6]/45"
                        : "text-[#A5A6BE] hover:text-[#F5F3FF] hover:bg-[#101329]"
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

      <main className="flex-1 mx-auto w-full max-w-[1360px] px-4 sm:px-6 py-8">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          <Outlet />
        </motion.div>
      </main>

      <footer className="border-t border-[#292642]/80 bg-[#070915]">
        <div className="mx-auto flex max-w-[1360px] flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 sm:px-6 py-5 text-xs text-[#A5A6BE]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-semibold text-[#F5F3FF]">PROJECT LINEAR</span>
            <span>Two Methods. One Model. One Shared Experiment.</span>
          </div>
          <Link to="/insights/limitations" className="text-[#A78BFA] hover:underline">
            Evidence &amp; Limitations
          </Link>
        </div>
      </footer>
    </div>
  );
}
