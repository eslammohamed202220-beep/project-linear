import { Play, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { PlotlyTrace } from "plotly.js-dist-min";
import { MathBlock } from "../components/MathBlock";
import { GD_COLOR, NE_COLOR, PlotlyChart } from "../components/PlotlyChart";
import { Badge, ErrorBanner, InfoNote, SkeletonBlock } from "../components/UiStates";
import { api } from "../services/api";
import type { BenchmarkResponse, DependenceAnalysisResponse, ScalingMode } from "../types/api";
import { fmtNum, fmtPercentFromRatio, fmtPercentValue } from "../utils/format";

const DEFAULT_RHOS = [0, 0.5, 0.9, 0.99, 0.999, 0.9999, 0.99999, 0.999999, 0.9999999, 1.0];

export function FindingsPage() {
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Interactive controlled synthetic dependence analysis
  const [scaling, setScaling] = useState<ScalingMode>("standardized");
  const [noiseSd, setNoiseSd] = useState(0.5);
  const [updates, setUpdates] = useState(5000);
  const [seed, setSeed] = useState(42);
  const [sweep, setSweep] = useState<DependenceAnalysisResponse | null>(null);
  const [sweepBusy, setSweepBusy] = useState(false);
  const [sweepErr, setSweepErr] = useState<string | null>(null);

  const loadBenchmark = () => {
    setLoading(true);
    setError(null);
    api
      .getBenchmark()
      .then(setBenchmark)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  const runSweep = () => {
    setSweepBusy(true);
    setSweepErr(null);
    api
      .runDependenceAnalysis({
        rhos: DEFAULT_RHOS,
        n_rows: 1000,
        noise_sd: noiseSd,
        seed,
        scaling,
        learning_rate: 0.001,
        updates,
      })
      .then(setSweep)
      .catch((e: Error) => setSweepErr(e.message))
      .finally(() => setSweepBusy(false));
  };

  useEffect(() => {
    loadBenchmark();
    runSweep();
  }, []);

  const sweepCoefTraces = useMemo<PlotlyTrace[]>(() => {
    if (!sweep) return [];
    const uniqueRows = sweep.rows.filter((r) => r.unique && r.one_minus_rho > 0);
    const x = uniqueRows.map((r) => r.one_minus_rho);
    return [
      {
        type: "scatter",
        mode: "lines+markers",
        name: "Normal Equations",
        x,
        y: uniqueRows.map((r) =>
          r.normal_equations.relative_coefficient_error !== null
            ? Math.max(r.normal_equations.relative_coefficient_error * 100, 1e-16)
            : null
        ),
        line: { color: NE_COLOR, width: 2.4 },
        marker: { size: 7 },
      },
      {
        type: "scatter",
        mode: "lines+markers",
        name: `Gradient Descent (${sweep.parameters.updates.toLocaleString()} upd)`,
        x,
        y: uniqueRows.map((r) =>
          r.gradient_descent.relative_coefficient_error !== null
            ? Math.max(r.gradient_descent.relative_coefficient_error * 100, 1e-16)
            : null
        ),
        line: { color: GD_COLOR, width: 2.4, dash: "dash" },
        marker: { size: 7, symbol: "diamond" },
      },
    ];
  }, [sweep]);

  const sweepRmseTraces = useMemo<PlotlyTrace[]>(() => {
    if (!sweep) return [];
    const uniqueRows = sweep.rows.filter((r) => r.unique && r.one_minus_rho > 0);
    const x = uniqueRows.map((r) => r.one_minus_rho);
    return [
      {
        type: "scatter",
        mode: "lines+markers",
        name: "NE Test RMSE",
        x,
        y: uniqueRows.map((r) => r.normal_equations.test_rmse),
        line: { color: NE_COLOR, width: 2.4 },
        marker: { size: 7 },
      },
      {
        type: "scatter",
        mode: "lines+markers",
        name: "GD Test RMSE",
        x,
        y: uniqueRows.map((r) => r.gradient_descent.test_rmse),
        line: { color: GD_COLOR, width: 2.4, dash: "dash" },
        marker: { size: 7, symbol: "diamond" },
      },
    ];
  }, [sweep]);

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-36" />
        <SkeletonBlock className="h-72" />
      </div>
    );
  }

  if (error || !benchmark) {
    return <ErrorBanner message={error ?? "Could not load findings."} onRetry={loadBenchmark} />;
  }

  return (
    <div className="space-y-9">
      {/* Main Finding Hero */}
      <section className="lab-panel-accent p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="purple">Main Scientific Finding</Badge>
            <Badge tone="warning">Historical Report Values</Badge>
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#F5F3FF]">
            Different Coefficients.{" "}
            <span className="text-[#A78BFA]">Almost Identical Predictions.</span>
          </h1>
          <p className="text-sm text-[#A5A6BE] leading-relaxed">
            In the archived standardized near-dependent example (
            <code className="text-[#D6C7FF]">03_first_sampled_miss</code>), Batch Gradient Descent
            missed the reference coefficient vector by 100% at 5,000 updates—yet achieved almost
            identical held-out test RMSE on the exact same test rows.
          </p>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[#292642] bg-[#080A18]/90 p-4 space-y-3">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A5A6BE]">
            Archived Standardized Near-Dependent Case
          </p>
          <table className="w-full text-xs font-mono tabular-nums">
            <thead className="border-b border-[#292642] text-[#A5A6BE]">
              <tr>
                <th className="py-1.5 text-left font-sans">Metric</th>
                <th className="py-1.5 text-right text-[#C6C5FF]">Normal Eq.</th>
                <th className="py-1.5 text-right text-[#E5D6FF]">Gradient Desc.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#292642]/50">
              <tr>
                <td className="py-2.5 font-sans text-[#A5A6BE]">Coefficient Error</td>
                <td className="py-2.5 text-right font-semibold text-[#F5F3FF]">0.0188%</td>
                <td className="py-2.5 text-right font-semibold text-[#E5D6FF]">100%</td>
              </tr>
              <tr>
                <td className="py-2.5 font-sans text-[#A5A6BE]">Test RMSE</td>
                <td className="py-2.5 text-right font-semibold text-[#F5F3FF]">0.53682</td>
                <td className="py-2.5 text-right font-semibold text-[#F5F3FF]">0.53679</td>
              </tr>
            </tbody>
          </table>
          <p className="text-[11px] text-[#A5A6BE]">
            Static historical values from Table 1 of the research report (not recomputed live).
          </p>
        </div>
      </section>

      {/* Why it happens: Geometry & arithmetic */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 lab-panel p-5 sm:p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#F5F3FF]">
            Why Can a 99.97% Coefficient Gap Still Predict Almost Identically?
          </h2>
          <p className="text-xs text-[#A5A6BE] leading-relaxed">
            Consider two nearly identical features (<MathBlock tex="x_1 = 10,\; x_2 = 10.000001" />)
            with two very different weight vectors: <MathBlock tex="(100, -95)" /> vs.{" "}
            <MathBlock tex="(2.5, 2.5)" />. Both sum to 5:
          </p>
          <MathBlock display tex="\hat{y}^* = 100(10) - 95(10.000001) = 49.999905" />
          <MathBlock display tex="\hat{y}_{\text{iter}} = 2.5(10) + 2.5(10.000001) = 50.0000025" />
          <p className="text-xs text-[#A5A6BE] leading-relaxed">
            Their predictions differ by just <code className="text-[#D6C7FF]">0.0000975</code>, yet
            the relative coefficient distance is ~99.97%. Writing{" "}
            <MathBlock tex="d = \theta - \theta^*" />, a near-dependent matrix has flat directions
            where <MathBlock tex="\|d\|_2" /> is large while <MathBlock tex="\|Xd\|_2" /> is tiny.
          </p>
        </div>

        <div className="lg:col-span-6 lab-panel p-5 sm:p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#F5F3FF]">
            Table 1 — Archived Standardized Summary
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-[#292642] text-[#A5A6BE]">
                <tr>
                  <th className="py-2 pr-3">Case</th>
                  <th className="py-2 px-2 text-right text-[#C6C5FF]">NE Err %</th>
                  <th className="py-2 px-2 text-right text-[#E5D6FF]">GD Err %</th>
                  <th className="py-2 px-2 text-right">NE RMSE</th>
                  <th className="py-2 pl-2 text-right">GD RMSE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292642]/50 font-mono">
                {benchmark.table_1.map((row) => (
                  <tr key={row.case}>
                    <td className="py-2 pr-3 font-sans text-[#F5F3FF]">{row.case}</td>
                    <td className="py-2 px-2 text-right">{fmtPercentValue(row.ne_error_pct)}</td>
                    <td className="py-2 px-2 text-right">{fmtPercentValue(row.gd_error_pct)}</td>
                    <td className="py-2 px-2 text-right">{row.ne_rmse}</td>
                    <td className="py-2 pl-2 text-right">{row.gd_rmse}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Five documented findings */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#F5F3FF]">Five Evidence-Backed Discoveries</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {benchmark.findings.map((f, idx) => (
            <div key={f.title} className="lab-panel p-4 space-y-2">
              <span className="font-mono text-[11px] text-[#A78BFA]">
                Finding 0{idx + 1}
              </span>
              <h3 className="text-sm font-semibold text-[#F5F3FF]">{f.title}</h3>
              <p className="text-xs text-[#A5A6BE] leading-relaxed">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Controlled Synthetic Dependence Sweep */}
      <section className="lab-panel-accent p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#A78BFA]" />
              <h2 className="text-base font-semibold text-[#F5F3FF]">
                Interactive Dependence Analysis (Controlled Synthetic Experiment)
              </h2>
              <Badge tone="purple">Live Backend Computation</Badge>
            </div>
            <p className="mt-1 text-xs text-[#A5A6BE]">
              Sweeps predictor dependence <MathBlock tex="\rho \in [0, 1]" /> on newly generated
              synthetic data. Correlation alone does not prove failure—observe how coefficient error
              diverges from test RMSE as <MathBlock tex="1 - \rho \to 0" />.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="block text-[10px] text-[#A5A6BE]">Scaling</span>
              <select
                value={scaling}
                onChange={(e) => setScaling(e.target.value as ScalingMode)}
                className="rounded-md border border-[#292642] bg-[#080A18] px-2.5 py-1.5 text-[#F5F3FF]"
              >
                <option value="standardized">Standardized</option>
                <option value="raw">Raw</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-[#A5A6BE]">Noise σ</span>
              <input
                type="number"
                step={0.1}
                min={0}
                max={10}
                value={noiseSd}
                onChange={(e) => setNoiseSd(Number(e.target.value))}
                className="w-20 rounded-md border border-[#292642] bg-[#080A18] px-2 py-1.5 font-mono text-[#F5F3FF]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-[#A5A6BE]">GD Updates</span>
              <input
                type="number"
                min={500}
                max={20000}
                step={500}
                value={updates}
                onChange={(e) => setUpdates(Number(e.target.value))}
                className="w-24 rounded-md border border-[#292642] bg-[#080A18] px-2 py-1.5 font-mono text-[#F5F3FF]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-[#A5A6BE]">Seed</span>
              <input
                type="number"
                min={0}
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value))}
                className="w-20 rounded-md border border-[#292642] bg-[#080A18] px-2 py-1.5 font-mono text-[#F5F3FF]"
              />
            </label>
            <button
              type="button"
              disabled={sweepBusy}
              onClick={runSweep}
              className="neon-btn inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {sweepBusy ? "Running…" : "Recompute Sweep"}
            </button>
          </div>
        </div>

        {sweepErr && <ErrorBanner message={sweepErr} onRetry={runSweep} />}

        {sweepBusy && !sweep ? (
          <SkeletonBlock className="h-72" />
        ) : sweep ? (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PlotlyChart
                data={sweepCoefTraces}
                height={310}
                layout={{
                  title: { text: "Coefficient Relative Error (%) vs. (1 − ρ)", font: { size: 12, color: "#F5F3FF" } },
                  xaxis: { title: { text: "1 − ρ (log scale; smaller = stronger dependence)", font: { size: 10, color: "#A5A6BE" } }, type: "log" },
                  yaxis: { title: { text: "Relative Coefficient Error (%, log)", font: { size: 10, color: "#A5A6BE" } }, type: "log" },
                }}
              />
              <PlotlyChart
                data={sweepRmseTraces}
                height={310}
                layout={{
                  title: { text: "Held-Out Test RMSE vs. (1 − ρ)", font: { size: 12, color: "#F5F3FF" } },
                  xaxis: { title: { text: "1 − ρ (log scale)", font: { size: 10, color: "#A5A6BE" } }, type: "log" },
                  yaxis: { title: { text: "Test RMSE", font: { size: 10, color: "#A5A6BE" } } },
                }}
              />
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#292642]">
              <table className="w-full text-left text-xs font-mono tabular-nums">
                <thead className="bg-[#0B0E20] border-b border-[#292642] text-[#A5A6BE]">
                  <tr>
                    <th className="py-2 px-3">ρ</th>
                    <th className="py-2 px-3 text-right">κ(X)</th>
                    <th className="py-2 px-3 text-right text-[#C6C5FF]">NE Coeff Err</th>
                    <th className="py-2 px-3 text-right text-[#E5D6FF]">GD Coeff Err</th>
                    <th className="py-2 px-3 text-right">NE RMSE</th>
                    <th className="py-2 px-3 text-right">GD RMSE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#292642]/50">
                  {sweep.rows.map((r) => (
                    <tr key={r.rho}>
                      <td className="py-1.5 px-3 text-[#F5F3FF]">{r.rho}</td>
                      <td className="py-1.5 px-3 text-right text-[#A5A6BE]">
                        {fmtNum(r.condition_X, 2)}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {r.normal_equations.status === "stopped"
                          ? "Stopped (zero pivot)"
                          : !r.unique
                            ? "Nonunique"
                            : fmtPercentFromRatio(r.normal_equations.relative_coefficient_error)}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {r.gradient_descent.status === "stopped"
                          ? "Stopped"
                          : !r.unique
                            ? "Nonunique"
                            : fmtPercentFromRatio(r.gradient_descent.relative_coefficient_error)}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {fmtNum(r.normal_equations.test_rmse, 5)}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {fmtNum(r.gradient_descent.test_rmse, 5)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <InfoNote>{sweep.label}</InfoNote>
          </>
        ) : null}
      </section>
    </div>
  );
}
