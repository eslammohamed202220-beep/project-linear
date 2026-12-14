import { Cpu, Gauge, HardDrive, TrendingDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { PlotlyTrace } from "plotly.js-dist-min";
import { GD_COLOR, NE_COLOR, PlotlyChart } from "../components/PlotlyChart";
import { Badge, ErrorBanner, InfoNote, SkeletonBlock } from "../components/UiStates";
import { api } from "../services/api";
import type { BenchmarkResponse, RunSummary } from "../types/api";
import { fmtMib, fmtMs, fmtPercentValue } from "../utils/format";

const PROTOCOL_RULES = [
  "One untimed diagnostic call executes before timed repetitions.",
  "Three timed repetitions per method and case using time.perf_counter_ns; median is the primary comparison.",
  "BLAS thread environment variables (OPENBLAS, OMP, MKL) are pinned to 1 before NumPy is imported.",
  "CSV loading, splitting, scaling, reference solutions, metrics, and plotting are excluded from solver timing.",
  "Memory is measured separately with tracemalloc after input arrays are allocated—reporting additional Python-traced peak allocation (not total process RAM).",
  "A failed solver's short time-to-failure is never presented as a speed advantage.",
];

export function PerformancePage() {
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([api.getBenchmark(), api.listExperiments()])
      .then(([b, r]) => {
        setBenchmark(b);
        setRuns(r.runs);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const histTimeTraces = useMemo<PlotlyTrace[]>(() => {
    if (!benchmark) return [];
    const cases = benchmark.performance.rows.map((r) => r.case);
    return [
      {
        type: "bar",
        name: "Normal Equations (ms)",
        x: cases,
        y: benchmark.performance.rows.map((r) => r.ne_ms),
        marker: { color: NE_COLOR },
      },
      {
        type: "bar",
        name: "Batch GD · 5,000 updates (ms)",
        x: cases,
        y: benchmark.performance.rows.map((r) => r.gd_ms),
        marker: { color: GD_COLOR },
      },
    ];
  }, [benchmark]);

  const histMemTraces = useMemo<PlotlyTrace[]>(() => {
    if (!benchmark) return [];
    const cases = benchmark.performance.rows.map((r) => r.case);
    return [
      {
        type: "bar",
        name: "Normal Equations (MiB)",
        x: cases,
        y: benchmark.performance.rows.map((r) => r.ne_mib),
        marker: { color: NE_COLOR },
      },
      {
        type: "bar",
        name: "Batch GD · stores loss history (MiB)",
        x: cases,
        y: benchmark.performance.rows.map((r) => r.gd_mib),
        marker: { color: GD_COLOR },
      },
    ];
  }, [benchmark]);

  const accuracyVsCostTraces = useMemo<PlotlyTrace[]>(() => {
    const completed = runs.filter(
      (r) =>
        r.unique &&
        ((r.normal_equations?.status === "completed" &&
          r.normal_equations.relative_coefficient_error !== null) ||
          (r.gradient_descent?.status === "completed" &&
            r.gradient_descent.relative_coefficient_error !== null))
    );
    const neX: number[] = [];
    const neY: number[] = [];
    const neText: string[] = [];
    const gdX: number[] = [];
    const gdY: number[] = [];
    const gdText: string[] = [];

    completed.forEach((r) => {
      if (
        r.normal_equations?.status === "completed" &&
        r.normal_equations.relative_coefficient_error !== null
      ) {
        neX.push(r.normal_equations.median_ms);
        neY.push(Math.max(r.normal_equations.relative_coefficient_error * 100, 1e-16));
        neText.push(`${r.dataset_name} (${r.scaling})`);
      }
      if (
        r.gradient_descent?.status === "completed" &&
        r.gradient_descent.relative_coefficient_error !== null
      ) {
        gdX.push(r.gradient_descent.median_ms);
        gdY.push(Math.max(r.gradient_descent.relative_coefficient_error * 100, 1e-16));
        gdText.push(`${r.dataset_name} (${r.scaling}, ${r.updates} upd)`);
      }
    });

    const out: PlotlyTrace[] = [];
    if (neX.length) {
      out.push({
        type: "scatter",
        mode: "markers",
        name: "Normal Equations (live)",
        x: neX,
        y: neY,
        text: neText,
        marker: { color: NE_COLOR, size: 10 },
        hovertemplate: "%{text}<br>Median: %{x:.3f} ms<br>Coeff err: %{y:.3e}%<extra></extra>",
      });
    }
    if (gdX.length) {
      out.push({
        type: "scatter",
        mode: "markers",
        name: "Gradient Descent (live)",
        x: gdX,
        y: gdY,
        text: gdText,
        marker: { color: GD_COLOR, size: 10, symbol: "diamond" },
        hovertemplate: "%{text}<br>Median: %{x:.3f} ms<br>Coeff err: %{y:.3e}%<extra></extra>",
      });
    }
    return out;
  }, [runs]);

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-24" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SkeletonBlock className="h-80" />
          <SkeletonBlock className="h-80" />
        </div>
      </div>
    );
  }

  if (error || !benchmark) {
    return <ErrorBanner message={error ?? "Could not load performance data."} onRetry={load} />;
  }

  return (
    <div className="space-y-8">
      <div className="border-b border-white/12 pb-5">
        <p className="text-[11px] font-mono uppercase tracking-wider text-[#22D3EE]">
          Insights · Computational Cost
        </p>
        <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
          Execution Time, Allocation &amp; Convergence
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
          Runtime, Python-traced memory allocation, and convergence behavior are kept separate—never
          collapsed into one arbitrary performance score.
        </p>
      </div>

      {/* Archived Standardized Benchmark Charts */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-[#F8FAFC]">
              Archived Standardized Implementation Measurements
            </h2>
            <Badge tone="warning">Historical Report Values</Badge>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            Not predictions of runtime on another computer
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="lab-panel-accent p-5">
            <div className="flex items-center gap-2 mb-2">
              <Gauge className="h-4 w-4 text-[#22D3EE]" />
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Median Solver Runtime (Log Scale, ms)
              </h3>
            </div>
            <PlotlyChart
              data={histTimeTraces}
              height={300}
              layout={{
                barmode: "group",
                yaxis: { title: { text: "Median runtime (ms)", font: { size: 11, color: "#94A3B8" } }, type: "log" },
                margin: { l: 60, r: 16, t: 32, b: 48 },
              }}
            />
          </div>

          <div className="lab-panel-accent p-5">
            <div className="flex items-center gap-2 mb-2">
              <HardDrive className="h-4 w-4 text-[#EC4899]" />
              <h3 className="text-sm font-semibold text-[#F8FAFC]">
                Additional Traced Peak Allocation (Log Scale, MiB)
              </h3>
            </div>
            <PlotlyChart
              data={histMemTraces}
              height={300}
              layout={{
                barmode: "group",
                yaxis: { title: { text: "Extra traced peak (MiB)", font: { size: 11, color: "#94A3B8" } }, type: "log" },
                margin: { l: 60, r: 16, t: 32, b: 48 },
              }}
            />
          </div>
        </div>

        <div className="lab-panel overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="bg-white/[0.04] border-b border-white/12 text-slate-400">
              <tr>
                <th className="py-2.5 px-4">Standardized Case (80% train)</th>
                <th className="py-2.5 px-4 text-right text-[#A5F3FC]">NE Time (ms)</th>
                <th className="py-2.5 px-4 text-right text-[#FBCFE8]">GD Time (ms)</th>
                <th className="py-2.5 px-4 text-right text-[#A5F3FC]">NE Extra Traced Peak</th>
                <th className="py-2.5 px-4 text-right text-[#FBCFE8]">GD Extra Traced Peak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 font-mono">
              {benchmark.performance.rows.map((r) => (
                <tr key={r.case}>
                  <td className="py-2.5 px-4 font-sans text-[#F8FAFC]">{r.case}</td>
                  <td className="py-2.5 px-4 text-right">{r.ne_ms}</td>
                  <td className="py-2.5 px-4 text-right">{r.gd_ms}</td>
                  <td className="py-2.5 px-4 text-right">{fmtMib(r.ne_mib)}</td>
                  <td className="py-2.5 px-4 text-right">{fmtMib(r.gd_mib)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-4 py-2.5 border-t border-white/10 text-[11px] font-mono text-slate-400">
            Recorded environment: {benchmark.performance.environment}
          </div>
        </div>
      </section>

      {/* GD Convergence: 5,000 vs 50,000 updates */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 lab-panel p-5 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingDown className="h-4 w-4 text-[#EC4899]" />
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Gradient Descent Convergence Diagnostic (5,000 vs. 50,000 Updates)
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Untimed supplementary diagnostic from Section 7.2 of the report. Extending the budget
            rescued Wine and Large Offset, while extreme near-dependence remained near 100%.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-white/12 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Standardized Case</th>
                  <th className="py-2 px-3 text-right">5,000 updates</th>
                  <th className="py-2 pl-3 text-right">50,000 updates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 font-mono">
                {benchmark.convergence_50000.map((c) => (
                  <tr key={c.case}>
                    <td className="py-2 pr-3 font-sans text-[#F8FAFC]">{c.case}</td>
                    <td className="py-2 px-3 text-right">
                      {fmtPercentValue(c.gd_error_pct_5000)}
                    </td>
                    <td className="py-2 pl-3 text-right text-cyan-200">
                      {c.gd_error_pct_50000 !== null
                        ? fmtPercentValue(c.gd_error_pct_50000)
                        : c.note ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Accuracy vs Cost */}
        <div className="lg:col-span-6 lab-panel p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Accuracy vs. Cost (Your Live Runs)
            </h2>
            <Badge tone="purple">{runs.length} live run(s)</Badge>
          </div>
          {accuracyVsCostTraces.length > 0 ? (
            <PlotlyChart
              data={accuracyVsCostTraces}
              height={250}
              layout={{
                xaxis: { title: { text: "Median solver runtime (ms, log)", font: { size: 11, color: "#94A3B8" } }, type: "log" },
                yaxis: { title: { text: "Coefficient Error (%, log)", font: { size: 11, color: "#94A3B8" } }, type: "log" },
                margin: { l: 60, r: 16, t: 24, b: 46 },
              }}
            />
          ) : (
            <div className="rounded-lg border border-white/12 bg-white/[0.04] p-6 text-center text-xs text-slate-400 space-y-3">
              <p>
                Run completed unique experiments in the Experiment Lab to plot real accuracy-vs-cost
                measurements from your own machine.
              </p>
              <Link
                to="/experiment"
                className="inline-block rounded-md border border-cyan-400/40 bg-cyan-400/12 px-3 py-1.5 text-[#F8FAFC]"
              >
                Open Experiment Lab
              </Link>
            </div>
          )}
          {runs.length > 0 && (
            <p className="text-[11px] font-mono text-slate-400">
              Latest live run median times: NE {fmtMs(runs[0].normal_equations?.median_ms)} · GD{" "}
              {fmtMs(runs[0].gradient_descent?.median_ms)}.
            </p>
          )}
        </div>
      </section>

      {/* Measurement Protocol */}
      <section className="lab-panel p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[#22D3EE]" />
          <h2 className="text-base font-semibold text-[#F8FAFC]">
            Measurement Protocol Implemented in This Backend
          </h2>
        </div>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-slate-400">
          {PROTOCOL_RULES.map((rule) => (
            <li key={rule} className="rounded-lg border border-white/12 bg-white/[0.04] p-3">
              {rule}
            </li>
          ))}
        </ul>
        <InfoNote>
          Storing 5,000 scalar loss values increases Gradient Descent&apos;s Python-traced allocation,
          especially for small feature counts; native C/BLAS workspaces may not appear in{" "}
          <code className="text-cyan-200">tracemalloc</code>.
        </InfoNote>
      </section>
    </div>
  );
}
