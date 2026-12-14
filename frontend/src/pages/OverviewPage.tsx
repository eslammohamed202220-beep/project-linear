import { motion } from "framer-motion";
import { ArrowRight, BookOpen, Database, FlaskConical, GitCompare, Layers } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { PlotlyTrace } from "plotly.js-dist-min";
import {
  DATA_TEST_COLOR,
  DATA_TRAIN_COLOR,
  GD_COLOR,
  NE_COLOR,
  PlotlyChart,
} from "../components/PlotlyChart";
import { Badge, ErrorBanner, SkeletonBlock } from "../components/UiStates";
import { api } from "../services/api";
import type { OverviewDemoResponse, RunSummary } from "../types/api";

const PROTOCOL_STEPS = [
  { step: "01", title: "Same Dataset", desc: "Identical numeric columns and float64 arrays" },
  { step: "02", title: "Same Split", desc: "Python random.Random(42), 80% train / 20% test" },
  { step: "03", title: "Same Scaling", desc: "Training means & population std applied to test" },
  { step: "04", title: "Same Evaluation", desc: "Coefficient accuracy separated from test RMSE" },
];

const HISTORICAL_FACTS = [
  { value: "17", label: "Archived numeric dataset files" },
  { value: "68", label: "Historical method runs (17 × 2 × 2)" },
  { value: "2", label: "Algorithms compared side by side" },
  { value: "5,000", label: "Updates in main GD benchmark (α = 0.001)" },
];

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.08, duration: 0.45, ease: [0.22, 1, 0.36, 1] as const },
  }),
};

export function OverviewPage() {
  const [demo, setDemo] = useState<OverviewDemoResponse | null>(null);
  const [liveRuns, setLiveRuns] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([api.getOverviewDemo(), api.listExperiments()])
      .then(([d, r]) => {
        setDemo(d);
        setLiveRuns(r.runs);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const chartData = useMemo<PlotlyTrace[]>(() => {
    if (!demo) return [];
    const trainSet = new Set(demo.train_indices);
    const tx: number[] = [];
    const ty: number[] = [];
    const tex: number[] = [];
    const tey: number[] = [];
    const nePred: number[] = [];
    const gdPred: number[] = [];
    const [bNe, wNe] = demo.normal_equations_raw_units;
    const [bGd, wGd] = demo.gradient_descent_raw_units;

    demo.x.forEach((xi, i) => {
      const yi = demo.y[i];
      if (trainSet.has(i)) {
        tx.push(xi);
        ty.push(yi);
      } else {
        tex.push(xi);
        tey.push(yi);
        nePred.push(bNe + wNe * xi);
        gdPred.push(bGd + wGd * xi);
      }
    });

    const minX = Math.min(...demo.x);
    const maxX = Math.max(...demo.x);
    const lineX = [minX, maxX];

    return [
      {
        type: "scatter",
        mode: "markers",
        name: "Train",
        x: tx,
        y: ty,
        marker: { color: DATA_TRAIN_COLOR, size: 5.5 },
        hovertemplate: "Train row<br>x = %{x:.3f}<br>y = %{y:.3f}<extra></extra>",
      },
      {
        type: "scatter",
        mode: "markers",
        name: "Test",
        x: tex,
        y: tey,
        customdata: tex.map((_, idx) => [nePred[idx], gdPred[idx]]),
        marker: { color: DATA_TEST_COLOR, size: 7, line: { color: "#22D3EE", width: 1.2 } },
        hovertemplate:
          "Test row<br>x = %{x:.3f}<br>Actual y = %{y:.3f}<br>NE pred = %{customdata[0]:.3f}<br>GD pred = %{customdata[1]:.3f}<extra></extra>",
      },
      {
        type: "scatter",
        mode: "lines",
        name: "NE (direct)",
        x: lineX,
        y: lineX.map((v) => bNe + wNe * v),
        line: { color: NE_COLOR, width: 2.8, dash: "solid" },
        hovertemplate: "Normal Equations<br>x = %{x:.3f}<br>ŷ = %{y:.3f}<extra></extra>",
      },
      {
        type: "scatter",
        mode: "lines",
        name: `GD (${demo.gradient_descent_updates.toLocaleString()} upd)`,
        x: lineX,
        y: lineX.map((v) => bGd + wGd * v),
        line: { color: GD_COLOR, width: 2.6, dash: "dash" },
        hovertemplate: "Gradient Descent<br>x = %{x:.3f}<br>ŷ = %{y:.3f}<extra></extra>",
      },
    ];
  }, [demo]);

  return (
    <div className="space-y-12">
      {/* OPTION 1 HERO: SPATIAL LIQUID GLASS & PRISM */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center pt-4 sm:pt-6">
        <div className="lg:col-span-5 space-y-6">
          <motion.div
            custom={0}
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-[11px] font-mono uppercase tracking-[0.16em] text-slate-200 backdrop-blur-xl"
          >
            <span className="h-2 w-2 rounded-full bg-[#22D3EE] shadow-[0_0_10px_#22D3EE]" />
            Linear Regression Lab
          </motion.div>

          <motion.h1
            custom={1}
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.02] text-white"
          >
            <span className="block">Two Methods.</span>
            <span className="block prism-text mt-1">One Model.</span>
          </motion.h1>

          <motion.p
            custom={2}
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            className="text-base sm:text-lg text-slate-400 leading-relaxed max-w-md"
          >
            Normal Equations &amp; Batch Gradient Descent —{" "}
            <span className="text-slate-200">one shared experiment.</span>
          </motion.p>

          <motion.div
            custom={3}
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            className="flex flex-wrap items-center gap-3 pt-1"
          >
            <Link
              to="/experiment"
              className="pearl-btn inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold"
            >
              Open Experiment Lab
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/methods"
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-5 py-3 text-sm font-medium text-white backdrop-blur-xl hover:border-white/30 hover:bg-white/[0.1] transition-all"
            >
              Explore Methods
            </Link>
          </motion.div>

          <motion.div
            custom={4}
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            className="glass-panel p-4"
          >
            <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#22D3EE]">
              Central Research Question
            </p>
            <p className="mt-1.5 text-sm text-slate-200 leading-snug">
              Can two algorithms produce significantly different coefficient vectors while
              generating almost identical predictions?
            </p>
          </motion.div>
        </div>

        {/* Right: Floating Spatial Frosted Glass Regression Card + 4-Col Telemetry Bar (Option 1) */}
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-7 space-y-4"
        >
          <div className="glass-panel-prism p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-white">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live Regression Fit
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-mono uppercase text-slate-400">
                  Python Backend
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-mono">
                <span className="inline-flex items-center gap-1.5 text-[#A5F3FC]">
                  <span className="h-0.5 w-4 bg-[#22D3EE]" /> NE
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#FBCFE8]">
                  <span className="h-0.5 w-4 border-t-2 border-dashed border-[#EC4899]" /> GD
                </span>
              </div>
            </div>

            {loading ? (
              <SkeletonBlock className="h-[310px]" />
            ) : error ? (
              <ErrorBanner title="Could not load backend demo" message={error} onRetry={load} />
            ) : (
              <>
                <PlotlyChart
                  data={chartData}
                  height={310}
                  ariaLabel="Live regression scatter plot comparing Normal Equations and Gradient Descent"
                  layout={{
                    xaxis: { title: { text: "Feature x (raw units)", font: { size: 11, color: "#94A3B8" } } },
                    yaxis: { title: { text: "Target y", font: { size: 11, color: "#94A3B8" } } },
                    margin: { l: 50, r: 16, t: 30, b: 42 },
                  }}
                />
                {demo && <p className="mt-1.5 text-[10px] font-mono text-slate-400">{demo.label}</p>}
              </>
            )}
          </div>

          {/* Floating 4-Column Telemetry Bar (Option 1 Signature — clearly labelled static historical finding) */}
          <Link
            to="/insights/findings"
            className="glass-panel grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 hover:border-cyan-400/40 transition-colors block"
            title="Historical standardized near-dependent benchmark — click to explore Findings"
          >
            <div className="p-3.5 sm:px-4">
              <span className="block text-[10px] font-mono uppercase tracking-wider text-slate-400">
                NE Error (Hist.)
              </span>
              <span className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-[#22D3EE]">
                0.0188%
              </span>
            </div>
            <div className="p-3.5 sm:px-4">
              <span className="block text-[10px] font-mono uppercase tracking-wider text-slate-400">
                GD Error (Hist.)
              </span>
              <span className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-[#EC4899]">
                100%
              </span>
            </div>
            <div className="p-3.5 sm:px-4">
              <span className="block text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Test RMSE
              </span>
              <span className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-white">
                0.53682
              </span>
            </div>
            <div className="p-3.5 sm:px-4">
              <span className="block text-[10px] font-mono uppercase tracking-wider text-slate-400">
                NE Speed (1k)
              </span>
              <span className="mt-0.5 block font-mono text-lg font-bold tabular-nums text-white">
                0.05 ms
              </span>
            </div>
          </Link>
        </motion.div>
      </section>

      {/* Shared Experimental Protocol Strip */}
      <section aria-labelledby="protocol-heading" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <h2 id="protocol-heading" className="sr-only">
          Shared Experimental Protocol
        </h2>
        {PROTOCOL_STEPS.map((item, idx) => (
          <motion.div
            key={item.step}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ delay: idx * 0.06, duration: 0.35 }}
            className="kpi-card relative flex items-center gap-3 px-4 py-3.5"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.08] font-mono text-xs font-semibold text-[#22D3EE]">
              {item.step}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-white">{item.title}</h3>
              <p className="text-[11px] text-slate-400 truncate" title={item.desc}>
                {item.desc}
              </p>
            </div>
          </motion.div>
        ))}
      </section>

      {/* Historical Study Facts vs Live Local Runs */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 glass-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#22D3EE]">
                Historical Research Report Facts (Static)
              </p>
              <h2 className="text-base font-semibold text-white">
                Archived Benchmark Scope — Separate from Live Experiments
              </h2>
            </div>
            <Badge tone="neutral">11 Dec 2026 Report</Badge>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {HISTORICAL_FACTS.map((f) => (
              <div key={f.label} className="rounded-xl border border-white/10 bg-black/40 p-3.5">
                <div className="text-2xl font-bold font-mono tabular-nums text-white">{f.value}</div>
                <div className="mt-1 text-xs text-slate-400 leading-snug">{f.label}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 glass-panel p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-widest text-[#EC4899]">
              Local Session Workspace
            </p>
            <h2 className="text-base font-semibold text-white mt-0.5">Live New Experiments</h2>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-3xl font-bold font-mono tabular-nums text-[#22D3EE]">
                {liveRuns.length}
              </span>
              <span className="text-xs text-slate-400">saved live run(s)</span>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Upload CSVs, import UCI datasets, or generate deterministic synthetic matrices to run
              both solvers live.
            </p>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <Link
              to="/datasets"
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-white hover:border-cyan-400/50 transition-colors"
            >
              <Database className="h-3.5 w-3.5 text-[#22D3EE]" />
              Datasets
            </Link>
            <Link
              to="/results"
              className="inline-flex items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-medium text-white hover:border-pink-400/50 transition-colors"
            >
              <GitCompare className="h-3.5 w-3.5 text-[#EC4899]" />
              Results
            </Link>
          </div>
        </div>
      </section>

      {/* Editorial Quick Links */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link to="/insights/findings" className="kpi-card p-5 group">
          <Layers className="h-4 w-4 text-[#22D3EE]" />
          <h3 className="mt-3 text-sm font-semibold text-white group-hover:text-[#22D3EE] transition-colors">
            Different Coefficients, Similar Predictions
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Explore the near-dependent standardized benchmark (0.0188% vs. 100% error with 0.53682
            vs. 0.53679 RMSE) and run a live synthetic sweep.
          </p>
        </Link>
        <Link to="/insights/performance" className="kpi-card p-5 group">
          <FlaskConical className="h-4 w-4 text-[#EC4899]" />
          <h3 className="mt-3 text-sm font-semibold text-white group-hover:text-[#EC4899] transition-colors">
            Runtime, Allocation &amp; Convergence
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Compare single-threaded <code className="text-cyan-300">perf_counter_ns</code> timings
            and <code className="text-pink-300">tracemalloc</code> peak allocations transparently.
          </p>
        </Link>
        <Link to="/insights/limitations" className="kpi-card p-5 group">
          <BookOpen className="h-4 w-4 text-white" />
          <h3 className="mt-3 text-sm font-semibold text-white group-hover:text-[#22D3EE] transition-colors">
            Evidence Boundaries &amp; Conclusion
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Why there is no universal winner, pivot safeguard boundaries, and authoritative UCI &amp;
            NumPy citations.
          </p>
        </Link>
      </section>
    </div>
  );
}
