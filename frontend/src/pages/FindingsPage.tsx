import { Activity, Award, Minimize2, Play, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { PlotlyTrace } from "plotly.js-dist-min";
import { MathBlock } from "../components/MathBlock";
import { GD_COLOR, NE_COLOR, PlotlyChart } from "../components/PlotlyChart";
import { Badge, ErrorBanner, InfoNote, SkeletonBlock } from "../components/UiStates";
import { api } from "../services/api";
import type { BenchmarkResponse, DependenceAnalysisResponse, ScalingMode } from "../types/api";
import { fmtNum, fmtPercentFromRatio, fmtPercentValue } from "../utils/format";

const DEFAULT_RHOS = [0, 0.5, 0.9, 0.99, 0.999, 0.9999, 0.99999, 0.999999, 0.9999999, 1.0];

const CONCEPT_PILLARS = [
  {
    icon: Minimize2,
    title: "Standardization Stabilizes",
    subtitle: "Fixes large-offset direct solves (100.1% raw → 7.086e-13% standardized).",
  },
  {
    icon: Activity,
    title: "Flat Curvature Valleys",
    subtitle: "Large weight shifts cancel out, leaving held-out prediction RMSE almost unchanged.",
  },
  {
    icon: Award,
    title: "No Universal Winner",
    subtitle: "Coefficient accuracy, test RMSE, and runtime answer separate questions.",
  },
];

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

  // Side-by-side luminous comparison bars (static historical report values)
  const paradoxCoefBars = useMemo<PlotlyTrace[]>(
    () => [
      {
        type: "bar",
        x: ["NE", "GD"],
        y: [0.0188, 100],
        marker: { color: [NE_COLOR, GD_COLOR] },
        showlegend: false,
        hovertemplate: "%{x}: %{y}% coefficient error (historical)<extra></extra>",
      },
    ],
    []
  );

  const paradoxRmseBars = useMemo<PlotlyTrace[]>(
    () => [
      {
        type: "bar",
        x: ["NE", "GD"],
        y: [0.53682, 0.53679],
        marker: { color: [NE_COLOR, GD_COLOR] },
        showlegend: false,
        hovertemplate: "%{x}: %{y:.5f} Test RMSE (historical)<extra></extra>",
      },
    ],
    []
  );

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
    <div className="space-y-10">
      {/* CONCEPT 03 EDITORIAL HERO HEADER */}
      <section className="space-y-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-mono uppercase tracking-widest text-[#22D3EE]">
              Key Scientific Finding
            </span>
            <Badge tone="warning">Historical Report Values · Near-Dependent Standardized</Badge>
          </div>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.06] text-[#F8FAFC]">
            <span className="block">Different Coefficients.</span>
            <span className="block text-transparent bg-clip-text bg-gradient-to-r from-[#22D3EE] via-[#F8FAFC] to-[#EC4899]">
              Almost Identical Predictions.
            </span>
          </h1>
        </div>

        {/* CONCEPT 03: Side-by-side Split Luminous Comparison Bars */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="lab-panel-accent p-5">
            <div className="flex items-center justify-between mb-1">
              <div>
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Coefficient Error (% · Log Scale)
                </h2>
                <p className="text-xs text-slate-400">
                  Logarithmic comparison · NE 0.0188% vs. GD 100%
                </p>
              </div>
              <Badge tone="ne">5,300× gap</Badge>
            </div>
            <PlotlyChart
              data={paradoxCoefBars}
              height={260}
              layout={{
                yaxis: {
                  type: "log",
                  range: [-2.2, 2.5],
                  title: { text: "Error (%)", font: { size: 10, color: "#94A3B8" } },
                },
                margin: { l: 54, r: 20, t: 24, b: 36 },
                annotations: [
                  { x: "NE", y: Math.log10(0.0188), text: "0.0188%", yshift: 14, showarrow: false, font: { family: "JetBrains Mono, monospace", size: 12, color: "#F8FAFC" } },
                  { x: "GD", y: Math.log10(100), text: "100%", yshift: 14, showarrow: false, font: { family: "JetBrains Mono, monospace", size: 12, color: "#F8FAFC" } },
                ],
              }}
            />
          </div>

          <div className="lab-panel-accent p-5">
            <div className="flex items-center justify-between mb-1">
              <div>
                <h2 className="text-sm font-semibold text-[#F8FAFC]">Held-Out Test RMSE</h2>
                <p className="text-xs text-slate-400">
                  Prediction error on the exact same test rows · 0.53682 vs. 0.53679
                </p>
              </div>
              <Badge tone="gd">0.006% diff</Badge>
            </div>
            <PlotlyChart
              data={paradoxRmseBars}
              height={260}
              layout={{
                yaxis: {
                  range: [0, 0.72],
                  title: { text: "Test RMSE", font: { size: 10, color: "#94A3B8" } },
                },
                margin: { l: 54, r: 20, t: 24, b: 36 },
                annotations: [
                  { x: "NE", y: 0.53682, text: "0.53682", yshift: 14, showarrow: false, font: { family: "JetBrains Mono, monospace", size: 12, color: "#F8FAFC" } },
                  { x: "GD", y: 0.53679, text: "0.53679", yshift: 14, showarrow: false, font: { family: "JetBrains Mono, monospace", size: 12, color: "#F8FAFC" } },
                ],
              }}
            />
          </div>
        </div>

        {/* CONCEPT 03: 3 Editorial Insight Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {CONCEPT_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div key={pillar.title} className="kpi-card p-5 space-y-2.5">
                <Icon className="h-5 w-5 text-[#22D3EE]" />
                <h3 className="text-sm font-semibold text-[#F8FAFC]">{pillar.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{pillar.subtitle}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Why it happens: Geometry & Table 1 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 lab-panel p-5 sm:p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#F8FAFC]">
            Why Can a 99.97% Coefficient Gap Still Predict Almost Identically?
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Consider two nearly identical features (<MathBlock tex="x_1 = 10,\; x_2 = 10.000001" />)
            with two very different weight vectors: <MathBlock tex="(100, -95)" /> vs.{" "}
            <MathBlock tex="(2.5, 2.5)" />. Both sum to 5:
          </p>
          <MathBlock display tex="\hat{y}^* = 100(10) - 95(10.000001) = 49.999905" />
          <MathBlock display tex="\hat{y}_{\text{iter}} = 2.5(10) + 2.5(10.000001) = 50.0000025" />
          <p className="text-xs text-slate-400 leading-relaxed">
            Their predictions differ by just <code className="text-cyan-200">0.0000975</code>, yet
            the relative coefficient distance is ~99.97%. Writing{" "}
            <MathBlock tex="d = \theta - \theta^*" />, a near-dependent matrix has flat directions
            where <MathBlock tex="\|d\|_2" /> is large while <MathBlock tex="\|Xd\|_2" /> is tiny.
          </p>
        </div>

        <div className="lg:col-span-6 lab-panel p-5 sm:p-6 space-y-3">
          <h2 className="text-base font-semibold text-[#F8FAFC]">
            Table 1 — Archived Standardized Summary
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-white/12 text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Case</th>
                  <th className="py-2 px-2 text-right text-[#A5F3FC]">NE Err %</th>
                  <th className="py-2 px-2 text-right text-[#FBCFE8]">GD Err %</th>
                  <th className="py-2 px-2 text-right">NE RMSE</th>
                  <th className="py-2 pl-2 text-right">GD RMSE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 font-mono">
                {benchmark.table_1.map((row) => (
                  <tr key={row.case}>
                    <td className="py-2 pr-3 font-sans text-[#F8FAFC]">{row.case}</td>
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
        <h2 className="text-lg font-semibold text-[#F8FAFC]">Five Evidence-Backed Discoveries</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {benchmark.findings.map((f, idx) => (
            <div key={f.title} className="lab-panel p-4 space-y-2">
              <span className="font-mono text-[11px] text-[#22D3EE]">Finding 0{idx + 1}</span>
              <h3 className="text-sm font-semibold text-[#F8FAFC]">{f.title}</h3>
              <p className="text-xs text-slate-400 leading-relaxed">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Controlled Synthetic Dependence Sweep */}
      <section className="lab-panel-accent p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#22D3EE]" />
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Interactive Dependence Analysis (Controlled Synthetic Experiment)
              </h2>
              <Badge tone="purple">Live Backend Computation</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Sweeps predictor dependence <MathBlock tex="\rho \in [0, 1]" /> on newly generated
              synthetic data. Correlation alone does not prove failure—observe how coefficient error
              diverges from test RMSE as <MathBlock tex="1 - \rho \to 0" />.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Scaling</span>
              <select
                value={scaling}
                onChange={(e) => setScaling(e.target.value as ScalingMode)}
                className="rounded-md border border-white/12 bg-black/60 px-2.5 py-1.5 text-[#F8FAFC]"
              >
                <option value="standardized">Standardized</option>
                <option value="raw">Raw</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Noise σ</span>
              <input
                type="number"
                step={0.1}
                min={0}
                max={10}
                value={noiseSd}
                onChange={(e) => setNoiseSd(Number(e.target.value))}
                className="w-20 rounded-md border border-white/12 bg-black/60 px-2 py-1.5 font-mono text-[#F8FAFC]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">GD Updates</span>
              <input
                type="number"
                min={500}
                max={20000}
                step={500}
                value={updates}
                onChange={(e) => setUpdates(Number(e.target.value))}
                className="w-24 rounded-md border border-white/12 bg-black/60 px-2 py-1.5 font-mono text-[#F8FAFC]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Seed</span>
              <input
                type="number"
                min={0}
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value))}
                className="w-20 rounded-md border border-white/12 bg-black/60 px-2 py-1.5 font-mono text-[#F8FAFC]"
              />
            </label>
            <button
              type="button"
              disabled={sweepBusy}
              onClick={runSweep}
              className="neon-btn inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 font-semibold disabled:opacity-50"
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
                height={330}
                layout={{
                  title: { text: "Coefficient Relative Error (%) vs. (1 − ρ)", font: { size: 12, color: "#F8FAFC" } },
                  margin: { l: 58, r: 18, t: 62, b: 48 },
                  legend: { orientation: "h", x: 0, y: 1.13 },
                  xaxis: { title: { text: "1 − ρ (log scale; smaller = stronger dependence)", font: { size: 10, color: "#94A3B8" } }, type: "log" },
                  yaxis: { title: { text: "Relative Coefficient Error (%, log)", font: { size: 10, color: "#94A3B8" } }, type: "log" },
                }}
              />
              <PlotlyChart
                data={sweepRmseTraces}
                height={330}
                layout={{
                  title: { text: "Held-Out Test RMSE vs. (1 − ρ)", font: { size: 12, color: "#F8FAFC" } },
                  margin: { l: 58, r: 18, t: 62, b: 48 },
                  legend: { orientation: "h", x: 0, y: 1.13 },
                  xaxis: { title: { text: "1 − ρ (log scale)", font: { size: 10, color: "#94A3B8" } }, type: "log" },
                  yaxis: { title: { text: "Test RMSE", font: { size: 10, color: "#94A3B8" } } },
                }}
              />
            </div>

            <div className="overflow-x-auto rounded-lg border border-white/12">
              <table className="w-full text-left text-xs font-mono tabular-nums">
                <thead className="bg-white/[0.04] border-b border-white/12 text-slate-400">
                  <tr>
                    <th className="py-2 px-3">ρ</th>
                    <th className="py-2 px-3 text-right">κ(X)</th>
                    <th className="py-2 px-3 text-right text-[#A5F3FC]">NE Coeff Err</th>
                    <th className="py-2 px-3 text-right text-[#FBCFE8]">GD Coeff Err</th>
                    <th className="py-2 px-3 text-right">NE RMSE</th>
                    <th className="py-2 px-3 text-right">GD RMSE</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {sweep.rows.map((r) => (
                    <tr key={r.rho}>
                      <td className="py-1.5 px-3 text-[#F8FAFC]">{r.rho}</td>
                      <td className="py-1.5 px-3 text-right text-slate-400">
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
