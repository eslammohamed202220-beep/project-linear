import { ArrowRight, BookOpen, Database, FlaskConical, GitCompare, Layers } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { PlotlyTrace } from "plotly.js-dist-min";
import { DATA_TEST_COLOR, DATA_TRAIN_COLOR, GD_COLOR, NE_COLOR, PlotlyChart } from "../components/PlotlyChart";
import { Badge, ErrorBanner, SkeletonBlock } from "../components/UiStates";
import { api } from "../services/api";
import type { OverviewDemoResponse, RunSummary } from "../types/api";

const PROTOCOL_STEPS = [
  { step: "01", title: "Same Dataset", desc: "Identical numeric columns and float64 values" },
  { step: "02", title: "Same Split", desc: "Python random.Random(42), 80% train / 20% test" },
  { step: "03", title: "Same Scaling", desc: "Training means & population std applied to test" },
  { step: "04", title: "Same Evaluation", desc: "Coefficient accuracy separated from prediction RMSE" },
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

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-5 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="purple">PROJECT LINEAR</Badge>
            <Badge tone="neutral">Interactive Scientific Research Lab</Badge>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-[#F5F3FF]">
            Two Methods.{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#7775FF] via-[#A78BFA] to-[#B18BFF]">
              One Model.
            </span>
          </h1>

          <p className="text-base text-[#A5A6BE] leading-relaxed">
            A comparative study of{" "}
            <span className="text-[#F5F3FF] font-medium">Normal Equations</span> (manual Gaussian
            Elimination with Partial Pivoting) and{" "}
            <span className="text-[#F5F3FF] font-medium">Batch Gradient Descent</span> under a
            single shared experimental protocol.
          </p>

          <div className="rounded-xl border border-[#8055F6]/30 bg-[#101329]/90 p-4">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
              Central Research Question
            </p>
            <p className="mt-1.5 text-sm font-medium text-[#F5F3FF]">
              Can two algorithms produce significantly different coefficient vectors while
              generating almost identical predictions?
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/experiment"
              className="neon-btn inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white"
            >
              <FlaskConical className="h-4 w-4" />
              Run Experiment
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/methods"
              className="inline-flex items-center gap-2 rounded-lg border border-[#292642] bg-[#101329] px-5 py-2.5 text-sm font-medium text-[#F5F3FF] hover:border-[#8055F6]/60 hover:bg-[#151936] transition-colors"
            >
              <BookOpen className="h-4 w-4 text-[#A78BFA]" />
              Explore Methods
            </Link>
          </div>
        </div>

        {/* Hero live plot */}
        <div className="lg:col-span-7 lab-panel-accent p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h2 className="text-sm font-semibold text-[#F5F3FF]">
                Live Backend Regression Comparison
              </h2>
              <p className="text-xs text-[#A5A6BE]">
                Hover any point to inspect coordinates and actual vs. predicted values.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#C6C5FF]">
                <span className="h-0.5 w-4 bg-[#7775FF]" /> NE (solid)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#E5D6FF]">
                <span className="h-0.5 w-4 border-t-2 border-dashed border-[#B18BFF]" /> GD (dashed)
              </span>
            </div>
          </div>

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
      </section>

      {/* Shared Experimental Protocol Strip */}
      <section aria-labelledby="protocol-heading" className="lab-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
              Shared Experimental Protocol
            </p>
            <h2 id="protocol-heading" className="text-lg font-semibold text-[#F5F3FF]">
              Eliminating Confounders Before Comparing Solvers
            </h2>
          </div>
          <span className="text-xs font-mono text-[#A5A6BE]">float64 · identical rows</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {PROTOCOL_STEPS.map((item, idx) => (
            <div
              key={item.step}
              className="relative rounded-lg border border-[#292642] bg-[#0B0E20]/90 p-4"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[#A78BFA]">{item.step}</span>
                {idx < PROTOCOL_STEPS.length - 1 && (
                  <ArrowRight className="hidden lg:block h-3.5 w-3.5 text-[#5532A8]" />
                )}
              </div>
              <h3 className="mt-2 text-sm font-semibold text-[#F5F3FF]">{item.title}</h3>
              <p className="mt-1 text-xs text-[#A5A6BE] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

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
              <div
                key={f.label}
                className="rounded-lg border border-[#292642] bg-[#0B0E20] p-3.5"
              >
                <div className="text-2xl font-bold font-mono tabular-nums text-[#F5F3FF]">
                  {f.value}
                </div>
                <div className="mt-1 text-xs text-[#A5A6BE] leading-snug">{f.label}</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-[#A5A6BE]">
            The original 17 CSV archive and <code className="text-[#D6C7FF]">records/results.json</code>{" "}
            are not bundled in this package; historical tables are preserved verbatim and never mixed
            with newly executed experiments.
          </p>
        </div>

        <div className="lg:col-span-4 lab-panel p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
              Local Session Workspace
            </p>
            <h2 className="text-base font-semibold text-[#F5F3FF] mt-0.5">
              Live New Experiments
            </h2>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-3xl font-bold font-mono tabular-nums text-[#A78BFA]">
                {liveRuns.length}
              </span>
              <span className="text-xs text-[#A5A6BE]">saved live run(s) in this workspace</span>
            </div>
            <p className="mt-2 text-xs text-[#A5A6BE]">
              Upload your own CSV, import verified UCI datasets, or generate deterministic synthetic
              systems to test both solvers immediately.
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
          className="lab-panel p-5 hover:border-[#8055F6]/60 transition-colors group"
        >
          <Layers className="h-4 w-4 text-[#A78BFA]" />
          <h3 className="mt-3 text-sm font-semibold text-[#F5F3FF] group-hover:text-[#A78BFA] transition-colors">
            Different Coefficients, Similar Predictions
          </h3>
          <p className="mt-1 text-xs text-[#A5A6BE]">
            Explore the near-dependent standardized benchmark (0.0188% vs. 100% coefficient error
            with 0.53682 vs. 0.53679 RMSE) and run a controlled synthetic dependence sweep.
          </p>
        </Link>
        <Link
          to="/insights/performance"
          className="lab-panel p-5 hover:border-[#8055F6]/60 transition-colors group"
        >
          <FlaskConical className="h-4 w-4 text-[#7775FF]" />
          <h3 className="mt-3 text-sm font-semibold text-[#F5F3FF] group-hover:text-[#A78BFA] transition-colors">
            Runtime, Allocation &amp; Convergence
          </h3>
          <p className="mt-1 text-xs text-[#A5A6BE]">
            Compare single-threaded <code className="text-[#D6C7FF]">perf_counter_ns</code> timings
            and <code className="text-[#D6C7FF]">tracemalloc</code> peak allocations without collapsing
            them into one score.
          </p>
        </Link>
        <Link
          to="/insights/limitations"
          className="lab-panel p-5 hover:border-[#8055F6]/60 transition-colors group"
        >
          <BookOpen className="h-4 w-4 text-[#B18BFF]" />
          <h3 className="mt-3 text-sm font-semibold text-[#F5F3FF] group-hover:text-[#A78BFA] transition-colors">
            Evidence Boundaries &amp; Conclusion
          </h3>
          <p className="mt-1 text-xs text-[#A5A6BE]">
            Why there is no universal winner, what a small-pivot warning does and does not certify,
            and exact references.
          </p>
        </Link>
      </section>
    </div>
  );
}
