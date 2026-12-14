import { ChevronDown, ChevronRight, Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { PlotlyTrace } from "plotly.js-dist-min";
import { MathBlock } from "../components/MathBlock";
import { GD_COLOR, NE_COLOR, PlotlyChart } from "../components/PlotlyChart";
import { Badge, ErrorBanner, SkeletonBlock } from "../components/UiStates";
import { api } from "../services/api";
import type { EliminationTraceResponse, GradientTraceResponse } from "../types/api";
import { fmtNum } from "../utils/format";

const PRESET_POINTS: Record<string, { label: string; points: Array<{ x: number; y: number }> }> = {
  known: {
    label: "Known-answer test: (1,2), (2,3), (3,5)",
    points: [
      { x: 1, y: 2 },
      { x: 2, y: 3 },
      { x: 3, y: 5 },
    ],
  },
  pivot: {
    label: "Pivot swap case: (10,1), (20,2), (30,3.5)",
    points: [
      { x: 10, y: 1 },
      { x: 20, y: 2 },
      { x: 30, y: 3.5 },
    ],
  },
  five: {
    label: "5-point noisy line",
    points: [
      { x: 0, y: 1.1 },
      { x: 1, y: 2.8 },
      { x: 2, y: 4.3 },
      { x: 3, y: 6.1 },
      { x: 4, y: 7.5 },
    ],
  },
};

const NE_WORKFLOW = [
  "Construct the design matrix X from training features.",
  "Prepend the intercept column of ones (never scaled).",
  "Form the Gram matrix XᵀX and right-hand side Xᵀy.",
  "Build the augmented system [XᵀX | Xᵀy].",
  "Apply manual Gaussian Elimination with Partial Pivoting.",
  "Recover θ via Back Substitution.",
  "Generate held-out predictions ŷ = X_test θ.",
];

export function MethodsPage() {
  const [presetKey, setPresetKey] = useState<string>("known");
  const [elim, setElim] = useState<EliminationTraceResponse | null>(null);
  const [elimStep, setElimStep] = useState(0);
  const [elimLoading, setElimLoading] = useState(true);
  const [elimErr, setElimErr] = useState<string | null>(null);

  const [gdLr, setGdLr] = useState(0.05);
  const [gdUpdates, setGdUpdates] = useState(250);
  const [gdTrace, setGdTrace] = useState<GradientTraceResponse | null>(null);
  const [gdIndex, setGdIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [gdLoading, setGdLoading] = useState(true);
  const [gdErr, setGdErr] = useState<string | null>(null);

  const [showNeAdvanced, setShowNeAdvanced] = useState(false);
  const [showGdAdvanced, setShowGdAdvanced] = useState(false);

  const points = PRESET_POINTS[presetKey].points;

  useEffect(() => {
    setElimLoading(true);
    setElimErr(null);
    api
      .teachElimination(points)
      .then((res) => {
        setElim(res);
        setElimStep(0);
      })
      .catch((e: Error) => setElimErr(e.message))
      .finally(() => setElimLoading(false));
  }, [presetKey]);

  useEffect(() => {
    setGdLoading(true);
    setGdErr(null);
    setPlaying(false);
    api
      .teachGradientDescent(points, gdLr, gdUpdates)
      .then((res) => {
        setGdTrace(res);
        setGdIndex(res.snapshots.length > 0 ? res.snapshots.length - 1 : 0);
      })
      .catch((e: Error) => setGdErr(e.message))
      .finally(() => setGdLoading(false));
  }, [presetKey, gdLr, gdUpdates]);

  useEffect(() => {
    if (!playing || !gdTrace || gdTrace.snapshots.length === 0) return;
    const id = window.setInterval(() => {
      setGdIndex((prev) => {
        if (prev >= gdTrace.snapshots.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 180);
    return () => window.clearInterval(id);
  }, [playing, gdTrace]);

  const activeElim = elim?.trace[elimStep] ?? null;
  const activeSnap = gdTrace?.snapshots[gdIndex] ?? null;

  const gdLossData = useMemo<PlotlyTrace[]>(() => {
    if (!gdTrace || gdTrace.loss.length === 0) return [];
    const xs = gdTrace.loss.map((_, i) => i);
    const traces: PlotlyTrace[] = [
      {
        type: "scatter",
        mode: "lines",
        name: "Training MSE",
        x: xs,
        y: gdTrace.loss,
        line: { color: GD_COLOR, width: 2.2 },
        hovertemplate: "Update %{x}<br>Train MSE = %{y:.6g}<extra></extra>",
      },
    ];
    if (activeSnap && activeSnap.iteration < gdTrace.loss.length) {
      traces.push({
        type: "scatter",
        mode: "markers",
        name: "Selected iteration",
        x: [activeSnap.iteration],
        y: [gdTrace.loss[activeSnap.iteration]],
        marker: { color: "#F5F3FF", size: 9, line: { color: "#8055F6", width: 2 } },
      });
    }
    return traces;
  }, [gdTrace, activeSnap]);

  const gdFitData = useMemo<PlotlyTrace[]>(() => {
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const minX = Math.min(...xs) - 0.3;
    const maxX = Math.max(...xs) + 0.3;
    const lineX = [minX, maxX];
    const traces: PlotlyTrace[] = [
      {
        type: "scatter",
        mode: "markers",
        name: "Sample points",
        x: xs,
        y: ys,
        marker: { color: "#F5F3FF", size: 8, line: { color: "#8055F6", width: 1.5 } },
      },
    ];
    if (gdTrace?.normal_equations_theta) {
      const [b, w] = gdTrace.normal_equations_theta;
      traces.push({
        type: "scatter",
        mode: "lines",
        name: "Normal Equations (exact)",
        x: lineX,
        y: lineX.map((v) => b + w * v),
        line: { color: NE_COLOR, width: 2.5, dash: "solid" },
      });
    }
    if (activeSnap) {
      const b = activeSnap.intercept;
      const w = activeSnap.weights[0] ?? 0;
      traces.push({
        type: "scatter",
        mode: "lines",
        name: `GD @ iter ${activeSnap.iteration}`,
        x: lineX,
        y: lineX.map((v) => b + w * v),
        line: { color: GD_COLOR, width: 2.5, dash: "dash" },
      });
    }
    return traces;
  }, [points, gdTrace, activeSnap]);

  return (
    <div className="space-y-10">
      {/* Header + teaching dataset switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#292642] pb-6">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
            Mathematical &amp; Computational Comparison
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#F5F3FF]">
            Two Routes to Linear Regression
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A5A6BE]">
            Both algorithms minimize the same squared-error objective on the exact same training
            matrix, yet they follow fundamentally different numerical paths.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="teach-preset" className="text-[11px] font-mono uppercase text-[#A5A6BE]">
            Interactive Teaching Points
          </label>
          <select
            id="teach-preset"
            value={presetKey}
            onChange={(e) => setPresetKey(e.target.value)}
            className="rounded-lg border border-[#292642] bg-[#101329] px-3 py-2 text-xs text-[#F5F3FF]"
          >
            {Object.entries(PRESET_POINTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SECTION A: Normal Equations */}
      <section aria-labelledby="ne-heading" className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone="ne">Method A · Direct Linear Algebra</Badge>
          <h2 id="ne-heading" className="text-xl sm:text-2xl font-semibold text-[#F5F3FF]">
            Normal Equations (Manual Gaussian Elimination)
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Editorial explanation */}
          <div className="lg:col-span-5 space-y-4">
            <div className="lab-panel p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-[#C6C5FF]">
                Linear System
              </p>
              <MathBlock display tex="X^T X \theta = X^T y" />
              <p className="text-sm text-[#A5A6BE] leading-relaxed">
                This project solves the normal equations with a{" "}
                <span className="text-[#F5F3FF] font-medium">
                  manually implemented Gaussian Elimination with Partial Pivoting and Back
                  Substitution
                </span>{" "}
                solver—never silently replaced by <code className="text-[#D6C7FF]">numpy.linalg.solve</code>.
              </p>
            </div>

            <div className="lab-panel p-5">
              <h3 className="text-sm font-semibold text-[#F5F3FF] mb-3">
                Implementation Workflow
              </h3>
              <ol className="space-y-2 text-xs text-[#A5A6BE]">
                {NE_WORKFLOW.map((step, i) => (
                  <li key={step} className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#7775FF]/50 bg-[#7775FF]/15 font-mono text-[10px] text-[#C6C5FF]">
                      {i + 1}
                    </span>
                    <span className="pt-0.5">{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            <button
              type="button"
              onClick={() => setShowNeAdvanced((v) => !v)}
              className="w-full flex items-center justify-between rounded-lg border border-[#292642] bg-[#101329] px-4 py-3 text-xs font-medium text-[#D6C7FF] hover:border-[#8055F6]/50"
            >
              <span>Advanced Notes: Conditioning &amp; Pivot Safeguards (V3)</span>
              {showNeAdvanced ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>
            {showNeAdvanced && (
              <div className="lab-panel p-4 text-xs text-[#A5A6BE] space-y-2 leading-relaxed">
                <p>
                  Forming the Gram matrix squares the condition number:{" "}
                  <MathBlock tex="\kappa_2(X^T X) = \kappa_2(X)^2" />. Near-dependent columns or
                  large uncentered feature offsets can therefore lose floating-point digits before
                  elimination even begins.
                </p>
                <p>
                  The final V3 safeguard rejects <MathBlock tex="m < p" />, stops on an exact zero
                  pivot, and emits a <span className="text-amber-200">small-pivot warning</span>{" "}
                  when <MathBlock tex="|\text{pivot}| \le \epsilon n \max|X^T X|" />. That heuristic
                  signals uncertainty; it is neither a complete rank test nor an accuracy
                  certificate.
                </p>
              </div>
            )}
          </div>

          {/* Interactive Elimination Stepper */}
          <div className="lg:col-span-7 lab-panel-accent p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#F5F3FF]">
                  Interactive Elimination &amp; Back-Substitution Trace
                </h3>
                <p className="text-xs text-[#A5A6BE]">
                  Computed directly by the backend V3 manual solver.
                </p>
              </div>
              {elim && elim.theta && (
                <div className="font-mono text-xs text-[#C6C5FF]">
                  θ = [{elim.theta.map((v) => fmtNum(v, 5)).join(", ")}]
                </div>
              )}
            </div>

            {elimLoading ? (
              <SkeletonBlock className="h-64" />
            ) : elimErr ? (
              <ErrorBanner message={elimErr} />
            ) : elim && elim.trace.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setElimStep(0)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#292642] bg-[#101329] px-2.5 py-1.5 text-xs text-[#F5F3FF] hover:border-[#8055F6]/60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                  </button>
                  <button
                    type="button"
                    disabled={elimStep === 0}
                    onClick={() => setElimStep((s) => Math.max(0, s - 1))}
                    className="rounded-md border border-[#292642] bg-[#101329] px-3 py-1.5 text-xs text-[#F5F3FF] disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={elimStep >= elim.trace.length - 1}
                    onClick={() => setElimStep((s) => Math.min(elim.trace.length - 1, s + 1))}
                    className="neon-btn inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                  >
                    Next Stage <StepForward className="h-3.5 w-3.5" />
                  </button>
                  <span className="ml-auto font-mono text-xs text-[#A5A6BE]">
                    Stage {elimStep + 1} / {elim.trace.length}
                  </span>
                </div>

                {/* Stage pills */}
                <div className="flex flex-wrap gap-1.5">
                  {elim.trace.map((st, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setElimStep(idx)}
                      className={`rounded-md px-2 py-1 text-[11px] font-mono border transition-colors ${
                        idx === elimStep
                          ? "border-[#8055F6] bg-[#8055F6]/25 text-[#F5F3FF]"
                          : "border-[#292642] bg-[#0B0E20] text-[#A5A6BE] hover:text-[#F5F3FF]"
                      }`}
                    >
                      {idx + 1}. {st.stage.replace("_", " ")}
                    </button>
                  ))}
                </div>

                {activeElim && (
                  <div className="rounded-lg border border-[#292642] bg-[#080A18] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#A78BFA] uppercase font-mono">
                        {activeElim.stage.replace("_", " ")}
                      </span>
                      <span className="text-[#A5A6BE]">
                        {activeElim.stage === "augmented" && "Initial augmented matrix [XᵀX | Xᵀy]"}
                        {activeElim.stage === "pivot" &&
                          `Column ${activeElim.column}: largest |entry| at row ${activeElim.pivot_row} (${fmtNum(activeElim.pivot_value, 4)})`}
                        {activeElim.stage === "swap" &&
                          `Partial pivoting swapped rows ${activeElim.rows?.[0]} and ${activeElim.rows?.[1]}`}
                        {activeElim.stage === "eliminate" &&
                          `Eliminated entries below pivot in column ${activeElim.column}`}
                        {activeElim.stage === "back_substitution" &&
                          `Solved θ[${activeElim.row}] = ${fmtNum(activeElim.value, 6)}`}
                      </span>
                    </div>

                    {activeElim.matrix && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-right font-mono text-xs tabular-nums border-collapse">
                          <thead>
                            <tr className="text-[#A5A6BE] border-b border-[#292642]">
                              <th className="py-1.5 px-2 text-left">Row</th>
                              <th className="py-1.5 px-2">θ₀ (intercept)</th>
                              <th className="py-1.5 px-2">θ₁ (slope)</th>
                              <th className="py-1.5 px-2 border-l border-[#8055F6]/40 text-[#C6C5FF]">
                                Xᵀy
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeElim.matrix.map((row, rIdx) => {
                              const isPivotRow =
                                (activeElim.stage === "pivot" && activeElim.pivot_row === rIdx) ||
                                (activeElim.stage === "swap" && activeElim.rows?.includes(rIdx));
                              return (
                                <tr
                                  key={rIdx}
                                  className={`border-b border-[#292642]/50 ${
                                    isPivotRow ? "bg-[#8055F6]/20 text-[#F5F3FF]" : "text-[#D4D2E8]"
                                  }`}
                                >
                                  <td className="py-2 px-2 text-left text-[#A5A6BE]">R{rIdx}</td>
                                  {row.map((val, cIdx) => {
                                    const isPivotCell =
                                      activeElim.stage === "pivot" &&
                                      activeElim.pivot_row === rIdx &&
                                      activeElim.column === cIdx;
                                    return (
                                      <td
                                        key={cIdx}
                                        className={`py-2 px-2 ${
                                          cIdx === row.length - 1
                                            ? "border-l border-[#8055F6]/40 text-[#C6C5FF]"
                                            : ""
                                        } ${
                                          isPivotCell
                                            ? "font-bold text-white ring-1 ring-[#A78BFA] rounded"
                                            : ""
                                        }`}
                                      >
                                        {fmtNum(val, 5)}
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {activeElim.theta && (
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        {activeElim.theta.map((val, idx) => (
                          <div
                            key={idx}
                            className={`rounded-md border p-2.5 font-mono text-xs ${
                              activeElim.row === idx
                                ? "border-[#8055F6] bg-[#8055F6]/20 text-white"
                                : "border-[#292642] bg-[#101329] text-[#A5A6BE]"
                            }`}
                          >
                            θ{idx === 0 ? "₀ (intercept)" : "₁ (slope)"} ={" "}
                            <span className="font-semibold text-[#F5F3FF]">{fmtNum(val, 6)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-[#A5A6BE]">
                {elim?.reason ?? "No trace available for these points."}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* SECTION B: Batch Gradient Descent */}
      <section aria-labelledby="gd-heading" className="space-y-6 pt-4 border-t border-[#292642]">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone="gd">Method B · Iterative Optimization</Badge>
          <h2 id="gd-heading" className="text-xl sm:text-2xl font-semibold text-[#F5F3FF]">
            Batch Gradient Descent
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="lab-panel p-5 space-y-3">
              <p className="text-xs font-mono uppercase tracking-wider text-[#E5D6FF]">
                Full-Batch Update Equations
              </p>
              <p className="text-xs text-[#A5A6BE]">
                Let <MathBlock tex="F" /> be the training features without the intercept column,{" "}
                <MathBlock tex="w" /> the feature weights, and <MathBlock tex="b" /> the intercept.
                Initialize <MathBlock tex="w = 0,\; b = 0" />.
              </p>
              <MathBlock display tex="r = Fw + b\mathbf{1} - y" />
              <MathBlock display tex="g_w = \frac{2}{m} F^T r, \qquad g_b = 2\operatorname{mean}(r)" />
              <MathBlock display tex="w \leftarrow w - \alpha g_w, \qquad b \leftarrow b - \alpha g_b" />
            </div>

            <div className="lab-panel p-5 space-y-2.5 text-xs text-[#A5A6BE]">
              <h3 className="text-sm font-semibold text-[#F5F3FF]">Historical Benchmark Budget</h3>
              <ul className="space-y-1.5">
                <li>
                  • Learning rate: <code className="text-[#E5D6FF]">α = 0.001</code>
                </li>
                <li>
                  • Fixed budget: <code className="text-[#E5D6FF]">5,000 updates</code> (full batch
                  every step)
                </li>
                <li>• Initial parameters: zero weights and zero intercept</li>
                <li>
                  • <span className="text-amber-200">Important:</span> Reaching 5,000 updates does{" "}
                  <strong className="text-[#F5F3FF]">not</strong> prove convergence—especially along
                  flat near-dependent directions.
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => setShowGdAdvanced((v) => !v)}
              className="w-full flex items-center justify-between rounded-lg border border-[#292642] bg-[#101329] px-4 py-3 text-xs font-medium text-[#D6C7FF] hover:border-[#8055F6]/50"
            >
              <span>Advanced Notes: Curvature &amp; Flat Directions</span>
              {showGdAdvanced ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>
            {showGdAdvanced && (
              <div className="lab-panel p-4 text-xs text-[#A5A6BE] space-y-2 leading-relaxed">
                <p>
                  The MSE Hessian is <MathBlock tex="H = \frac{2}{m} X^T X" />. When two features
                  are nearly collinear, one eigenvalue of <MathBlock tex="H" /> is tiny: moving along
                  that direction barely changes training loss, so gradients stay weak and 5,000
                  fixed-step updates barely move the individual weights—even while test RMSE is
                  already near optimal.
                </p>
                <p>
                  Conversely, unstandardized features with large offsets create huge eigenvalues,
                  causing <MathBlock tex="\alpha = 0.001" /> to diverge to non-finite parameters.
                </p>
              </div>
            )}
          </div>

          {/* Interactive GD Animator */}
          <div className="lg:col-span-7 lab-panel-accent p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#F5F3FF]">
                  Interactive Iteration &amp; Loss Explorer
                </h3>
                <p className="text-xs text-[#A5A6BE]">
                  Inspect how parameter updates approach the Normal Equations fit.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1.5 text-[#A5A6BE]">
                  α
                  <select
                    value={gdLr}
                    onChange={(e) => setGdLr(Number(e.target.value))}
                    className="rounded border border-[#292642] bg-[#0B0E20] px-2 py-1 font-mono text-[#F5F3FF]"
                  >
                    <option value={0.001}>0.001</option>
                    <option value={0.01}>0.01</option>
                    <option value={0.05}>0.05</option>
                    <option value={0.1}>0.1</option>
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-[#A5A6BE]">
                  Updates
                  <select
                    value={gdUpdates}
                    onChange={(e) => setGdUpdates(Number(e.target.value))}
                    className="rounded border border-[#292642] bg-[#0B0E20] px-2 py-1 font-mono text-[#F5F3FF]"
                  >
                    <option value={100}>100</option>
                    <option value={250}>250</option>
                    <option value={1000}>1,000</option>
                    <option value={3000}>3,000</option>
                  </select>
                </label>
              </div>
            </div>

            {gdLoading ? (
              <SkeletonBlock className="h-72" />
            ) : gdErr ? (
              <ErrorBanner message={gdErr} />
            ) : gdTrace?.status === "stopped" ? (
              <ErrorBanner
                title="Gradient Descent diverged"
                message={gdTrace.reason ?? "Non-finite parameters reached."}
              />
            ) : gdTrace && gdTrace.snapshots.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (!playing && gdIndex >= gdTrace.snapshots.length - 1) setGdIndex(0);
                      setPlaying((p) => !p);
                    }}
                    className="neon-btn inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-white"
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {playing ? "Pause" : "Animate"}
                  </button>
                  <input
                    type="range"
                    aria-label="Selected Gradient Descent iteration"
                    min={0}
                    max={gdTrace.snapshots.length - 1}
                    value={gdIndex}
                    onChange={(e) => {
                      setPlaying(false);
                      setGdIndex(Number(e.target.value));
                    }}
                    className="flex-1 accent-[#8055F6]"
                  />
                  {activeSnap && (
                    <span className="font-mono text-xs text-[#E5D6FF] tabular-nums">
                      iter {activeSnap.iteration} · b={fmtNum(activeSnap.intercept, 4)}, w=
                      {fmtNum(activeSnap.weights[0], 4)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <PlotlyChart
                    data={gdLossData}
                    height={250}
                    ariaLabel="Gradient Descent training MSE curve"
                    layout={{
                      title: { text: "Training Loss (MSE)", font: { size: 12, color: "#F5F3FF" } },
                      xaxis: { title: { text: "Update", font: { size: 10, color: "#A5A6BE" } } },
                      yaxis: { title: { text: "MSE", font: { size: 10, color: "#A5A6BE" } } },
                      margin: { l: 50, r: 12, t: 36, b: 40 },
                      legend: { orientation: "h", x: 0, y: -0.25 },
                    }}
                  />
                  <PlotlyChart
                    data={gdFitData}
                    height={250}
                    ariaLabel="Fitted line at selected iteration compared with Normal Equations"
                    layout={{
                      title: { text: "Fitted Line Progression", font: { size: 12, color: "#F5F3FF" } },
                      xaxis: { title: { text: "x", font: { size: 10, color: "#A5A6BE" } } },
                      yaxis: { title: { text: "y", font: { size: 10, color: "#A5A6BE" } } },
                      margin: { l: 46, r: 12, t: 36, b: 40 },
                      legend: { orientation: "h", x: 0, y: -0.25 },
                    }}
                  />
                </div>
              </>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
