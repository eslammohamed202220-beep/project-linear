import { ArrowRight, BookOpen, Database, FlaskConical, GitCompare, Layers, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { PlotlyTrace } from "plotly.js-dist-min";
import { LossLandscapeHero } from "../components/LossLandscapeHero";
import { DATA_TEST_COLOR, DATA_TRAIN_COLOR, GD_COLOR, NE_COLOR, PlotlyChart } from "../components/PlotlyChart";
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
  { value: "68", label: "Historical method runs (17 x 2 x 2)" },
  { value: "2", label: "Algorithms compared side by side" },
  { value: "5,000", label: "Updates in main GD benchmark (α = 0.001)" },
];

export function OverviewPage() {
  const [demo, setDemo] = useState<OverviewDemoResponse | null>(null);
  const [liveRuns, setLiveRuns] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heroMode, setHeroMode] = useState<"landscape" | "interactive">("landscape");
  const chartSectionRef = useRef<HTMLDivElement | null>(null);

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
        name: "Training data",
        x: tx,
        y: ty,
        marker: { color: DATA_TRAIN_COLOR, size: 6 },
        hovertemplate: "Train row<br>x = %{x:.3f}<br>y = %{y:.3f}<extra></extra>",
      },
      {
        type: "scatter",
        mode: "markers",
        name: "Test data",
        x: tex,
        y: tey,
        customdata: tex.map((_, idx) => [nePred[idx], gdPred[idx]]),
        marker: { color: DATA_TEST_COLOR, size: 7, line: { color: "#8055F6", width: 1 } },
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

  const handleExpandFromHero = () => {
    setHeroMode("interactive");
    chartSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  return (
    <div className="space-y-10">
      {/* CONCEPT 01 HERO */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pt-2">
        <div className="lg:col-span-5 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#292642] bg-[#0F132B]/90 px-3.5 py-1.5 text-[11px] font-mono uppercase tracking-widest text-[#C6C5FF]">
            <span className="h-2 w-2 rounded-full bg-[#8055F6] shadow-[0_0_8px_#A78BFA]" />
            Scientific Regression Lab
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.04] text-[#F5F3FF]">
            <span className="block">Two Methods.</span>
            <span className="block text-transparent bg-clip-text bg-gradient-to-r from-[#8B7BFF] via-[#A78BFA] to-[#C4A7FF]">
              One Model.
            </span>
          </h1>

          <p className="text-base text-[#A5A6BE] leading-relaxed max-w-md">
            Comparing <span className="text-[#F5F3FF] font-medium">Normal Equations</span> and{" "}
            <span className="text-[#F5F3FF] font-medium">Batch Gradient Descent</span> under one
            shared experimental protocol.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/experiment"
              className="neon-btn inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold text-white"
            >
              Run Experiment
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/methods"
              className="inline-flex items-center gap-2 rounded-xl border border-[#292642] bg-[#0F132B]/90 px-6 py-3 text-sm font-medium text-[#F5F3FF] hover:border-[#8055F6]/60 hover:bg-[#151936] transition-colors"
            >
              Explore Methods
            </Link>
          </div>

          <div className="rounded-xl border border-[#8055F6]/25 bg-[#0D1025]/80 p-4">
            <p className="text-[10px] font-mono uppercase tracking-widest text-[#A78BFA]">
              Central Research Question
            </p>
            <p className="mt-1 text-sm text-[#E2E0FF] leading-snug">
              Can two algorithms produce significantly different coefficient vectors while
              generating almost identical predictions?
            </p>
          </div>
        </div>

        {/* Hero Visual: 3D Loss Landscape OR Expanded Interactive Plotly Regression */}
        <div className="lg:col-span-7 space-y-3" ref={chartSectionRef}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#A5A6BE]">
              {heroMode === "landscape"
                ? "Quadratic Loss Surface & Live Backend Fit"
                : "Interactive Backend Regression Comparison"}
            </span>
            <div className="inline-flex rounded-lg border border-[#292642] bg-[#0D1025] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setHeroMode("landscape")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                  heroMode === "landscape"
                    ? "bg-[#8055F6]/25 text-[#F5F3FF]"
                    : "text-[#A5A6BE] hover:text-[#F5F3FF]"
                }`}
              >
                <Sparkles className="h-3 w-3 text-[#A78BFA]" /> 3D Landscape
              </button>
              <button
                type="button"
                onClick={() => setHeroMode("interactive")}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  heroMode === "interactive"
                    ? "bg-[#8055F6]/25 text-[#F5F3FF]"
                    : "text-[#A5A6BE] hover:text-[#F5F3FF]"
                }`}
              >
                Interactive Plot
              </button>
            </div>
          </div>

          {heroMode === "landscape" ? (
            <LossLandscapeHero demo={demo} onExpandChart={handleExpandFromHero} />
          ) : (
            <div className="lab-panel-accent p-4 sm:p-5">
              {loading ? (
                <SkeletonBlock className="h-[340px]" />
              ) : error ? (
                <ErrorBanner title="Could not load backend demo" message={error} onRetry={load} />
              ) : (
                <>
                  <PlotlyChart
                    data={chartData}
                    height={340}
                    ariaLabel="Scatter plot of synthetic observations with Normal Equations and Gradient Descent fitted lines"
                    layout={{
                      xaxis: { title: { text: "Feature x (raw units)", font: { size: 11, color: "#A5A6BE" } } },
                      yaxis: { title: { text: "Target y", font: { size: 11, color: "#A5A6BE" } } },
                      margin: { l: 54, r: 16, t: 36, b: 44 },
                    }}
                  />
                  {demo && (
                    <p className="mt-2 text-[11px] font-mono text-[#A5A6BE]">{demo.label}</p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* CONCEPT 01 PROTOCOL STRIP (4 Sleek Horizontal Pills) */}
      <section aria-labelledby="protocol-heading" className="space-y-3">
        <h2 id="protocol-heading" className="sr-only">
          Shared Experimental Protocol
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {PROTOCOL_STEPS.map((item, idx) => (
            <div
              key={item.step}
              className="group relative flex items-center gap-3 rounded-xl border border-[#292642] bg-[#0D1025]/90 px-4 py-3.5 hover:border-[#8055F6]/50 transition-colors"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#8055F6]/40 bg-[#8055F6]/15 font-mono text-xs font-semibold text-[#C6C5FF]">
                {item.step}
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#F5F3FF]">{item.title}</h3>
                <p className="text-[11px] text-[#A5A6BE] truncate" title={item.desc}>
                  {item.desc}
                </p>
              </div>
              {idx < PROTOCOL_STEPS.length - 1 && (
                <ArrowRight className="hidden lg:block absolute -right-2.5 z-10 h-4 w-4 text-[#5532A8]" />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Live Regression Chart Preview (always visible below hero when in 3D mode) */}
      {heroMode === "landscape" && (
        <section className="lab-panel-accent p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h2 className="text-sm font-semibold text-[#F5F3FF]">
                Live Backend Regression Comparison
              </h2>
              <p className="text-xs text-[#A5A6BE]">
                Hover any test point to inspect coordinates and actual vs. predicted values.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#C6C5FF]">
                <span className="h-0.5 w-4 bg-[#7775FF]" /> NE (solid)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#E5D6FF]">
                <span className="h-0.5 w-4 border-t-2 border-dashed border-[#B18BFF]" /> GD (dashed)
              </span>
            </div>
          </div>
          {loading ? (
            <SkeletonBlock className="h-[300px]" />
          ) : error ? (
            <ErrorBanner title="Could not load backend demo" message={error} onRetry={load} />
          ) : (
            <>
              <PlotlyChart
                data={chartData}
                height={300}
                ariaLabel="Scatter plot of synthetic observations with Normal Equations and Gradient Descent fitted lines"
                layout={{
                  xaxis: { title: { text: "Feature x (raw units)", font: { size: 11, color: "#A5A6BE" } } },
                  yaxis: { title: { text: "Target y", font: { size: 11, color: "#A5A6BE" } } },
                  margin: { l: 54, r: 16, t: 32, b: 42 },
                }}
              />
              {demo && <p className="mt-2 text-[11px] font-mono text-[#A5A6BE]">{demo.label}</p>}
            </>
          )}
        </section>
      )}

      {/* Historical Study Facts vs Live Local Runs */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 lab-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
                Historical Research Report Facts (Static)
              </p>
              <h2 className="text-base font-semibold text-[#F5F3FF]">
                Archived Benchmark Scope — Separate from Live Experiments
              </h2>
            </div>
            <Badge tone="neutral">11 Dec 2026 Report</Badge>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {HISTORICAL_FACTS.map((f) => (
              <div key={f.label} className="kpi-card p-3.5">
                <div className="text-2xl font-bold font-mono tabular-nums text-[#F5F3FF]">
                  {f.value}
                </div>
                <div className="mt-1 text-xs text-[#A5A6BE] leading-snug">{f.label}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 lab-panel p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
              Local Session Workspace
            </p>
            <h2 className="text-base font-semibold text-[#F5F3FF] mt-0.5">Live New Experiments</h2>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-3xl font-bold font-mono tabular-nums text-[#A78BFA]">
                {liveRuns.length}
              </span>
              <span className="text-xs text-[#A5A6BE]">saved live run(s)</span>
            </div>
            <p className="mt-2 text-xs text-[#A5A6BE]">
              Upload CSVs, import UCI datasets, or generate deterministic synthetic matrices to run
              both solvers live.
            </p>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <Link
              to="/datasets"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#292642] bg-[#141833] px-3 py-2 text-xs font-medium text-[#F5F3FF] hover:border-[#8055F6]/50"
            >
              <Database className="h-3.5 w-3.5 text-[#A78BFA]" />
              Datasets
            </Link>
            <Link
              to="/results"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#292642] bg-[#141833] px-3 py-2 text-xs font-medium text-[#F5F3FF] hover:border-[#8055F6]/50"
            >
              <GitCompare className="h-3.5 w-3.5 text-[#A78BFA]" />
              Results
            </Link>
          </div>
        </div>
      </section>

      {/* Editorial Navigation Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/insights/findings"
          className="kpi-card p-5 group"
        >
          <Layers className="h-4 w-4 text-[#A78BFA]" />
          <h3 className="mt-3 text-sm font-semibold text-[#F5F3FF] group-hover:text-[#A78BFA] transition-colors">
            Different Coefficients, Similar Predictions
          </h3>
          <p className="mt-1 text-xs text-[#A5A6BE]">
            Explore the near-dependent standardized benchmark (0.0188% vs. 100% error with 0.53682
            vs. 0.53679 RMSE) and run a live synthetic sweep.
          </p>
        </Link>
        <Link to="/insights/performance" className="kpi-card p-5 group">
          <FlaskConical className="h-4 w-4 text-[#7775FF]" />
          <h3 className="mt-3 text-sm font-semibold text-[#F5F3FF] group-hover:text-[#A78BFA] transition-colors">
            Runtime, Allocation &amp; Convergence
          </h3>
          <p className="mt-1 text-xs text-[#A5A6BE]">
            Compare single-threaded <code className="text-[#D6C7FF]">perf_counter_ns</code> timings
            and <code className="text-[#D6C7FF]">tracemalloc</code> peak allocations transparently.
          </p>
        </Link>
        <Link to="/insights/limitations" className="kpi-card p-5 group">
          <BookOpen className="h-4 w-4 text-[#B18BFF]" />
          <h3 className="mt-3 text-sm font-semibold text-[#F5F3FF] group-hover:text-[#A78BFA] transition-colors">
            Evidence Boundaries &amp; Conclusion
          </h3>
          <p className="mt-1 text-xs text-[#A5A6BE]">
            Why there is no universal winner, pivot safeguard boundaries, and authoritative UCI &amp;
            NumPy citations.
          </p>
        </Link>
      </section>
    </div>
  );
}
