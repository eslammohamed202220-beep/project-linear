import { ChevronDown, ChevronRight, Code2, Pause, Play, RotateCcw, StepForward } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { PlotlyTrace } from "plotly.js-dist-min";
import { MathBlock } from "../components/MathBlock";
import { GD_COLOR, NE_COLOR, PlotlyChart } from "../components/PlotlyChart";
import { SyntaxBlock } from "../components/SyntaxBlock";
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

const NE_CODE_SNIPPET = `def solve_normal_equations(X, y):
    # Form Normal Equations (V3 manual kernel)
    XTX = X.T @ X
    XTY = X.T @ y
    augmented = np.hstack((XTX, XTY)).astype(np.float64)
    n = len(XTX)
    pivot_tol = np.finfo(XTX.dtype).eps * n * np.max(np.abs(XTX))

    # Gaussian Elimination with Partial Pivoting
    for col in range(n):
        pivot = col + int(np.argmax(np.abs(augmented[col:, col])))
        mag = abs(augmented[pivot, col])
        if mag == 0:
            raise ValueError("Zero pivot: no unique solution.")
        if mag <= pivot_tol:
            warnings.warn("Small pivot: accuracy is uncertain.")
        if pivot != col:
            augmented[[col, pivot]] = augmented[[pivot, col]]
        for row in range(col + 1, n):
            factor = augmented[row, col] / augmented[col, col]
            augmented[row, col:] -= factor * augmented[col, col:]
            augmented[row, col] = 0.0

    # Back Substitution
    theta = np.zeros(n)
    for row in range(n - 1, -1, -1):
        known = augmented[row, row + 1 : n] @ theta[row + 1 : n]
        theta[row] = (augmented[row, n] - known) / augmented[row, row]
    return theta`;

const GD_CODE_SNIPPET = `def batch_gradient_descent(X, y, alpha=0.001, updates=5000):
    m, p = X.shape
    F = X[:, 1:]               # Features without intercept
    w = np.zeros(p - 1)        # Zero initialization
    b = 0.0
    history = []

    for i in range(updates):
        r = F @ w + b - y      # Full-batch residual vector
        history.append(float(np.mean(r ** 2)))
        gw = (2 / m) * (F.T @ r)
        gb = 2 * np.mean(r)
        # Simultaneous parameter update
        w = w - alpha * gw
        b = b - alpha * gb
        if not np.isfinite(b) or not np.all(np.isfinite(w)):
            raise FloatingPointError(f"Nonfinite at iter {i + 1}")
    return np.r_[b, w], history`;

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
  const [showNeCode, setShowNeCode] = useState(true);
  const [showGdCode, setShowGdCode] = useState(true);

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
        line: { color: GD_COLOR, width: 2.3 },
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
        marker: { color: "#FFFFFF", size: 9, line: { color: "#EC4899", width: 2 } },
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
        marker: { color: "#FFFFFF", size: 8, line: { color: "#22D3EE", width: 1.5 } },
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
        line: { color: NE_COLOR, width: 2.6, dash: "solid" },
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
    <div className="space-y-12">
      {/* Header + teaching dataset switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#22D3EE]">
            Mathematical &amp; Algorithmic Architecture
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-bold text-white">
            Two Routes to <span className="prism-text">Linear Regression</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Both algorithms minimize the exact same squared-error objective on identical float64
            arrays—inspect the live equations, Python kernels, and interactive traces below.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="teach-preset" className="text-[11px] font-mono uppercase text-slate-400">
            Interactive Teaching Points
          </label>
          <select
            id="teach-preset"
            value={presetKey}
            onChange={(e) => setPresetKey(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/60 px-3.5 py-2 text-xs text-white backdrop-blur-xl"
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
          <h2 id="ne-heading" className="text-xl sm:text-2xl font-semibold text-white">
            Normal Equations (Manual Gaussian Elimination)
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="glass-panel p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-[#22D3EE]">
                Linear System
              </p>
              <MathBlock display tex="X^T X \theta = X^T y" />
              <p className="text-sm text-slate-300 leading-relaxed">
                Solved directly using the project&apos;s{" "}
                <span className="text-white font-medium">
                  manual Gaussian Elimination with Partial Pivoting and Back Substitution
                </span>
                —never silently replaced by <code className="text-cyan-300">numpy.linalg.solve</code>.
              </p>
            </div>

            <div className="glass-panel p-5">
              <h3 className="text-sm font-semibold text-white mb-3">Implementation Workflow</h3>
              <ol className="space-y-2 text-xs text-slate-300">
                {NE_WORKFLOW.map((step, i) => (
                  <li key={step} className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-cyan-400/45 bg-cyan-400/12 font-mono text-[10px] text-cyan-200">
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
              className="w-full flex items-center justify-between rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-xs font-medium text-slate-200 hover:border-cyan-400/40"
            >
              <span>Advanced Notes: Conditioning &amp; Pivot Safeguards (V3)</span>
              {showNeAdvanced ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
            {showNeAdvanced && (
              <div className="glass-panel p-4 text-xs text-slate-300 space-y-2 leading-relaxed">
                <p>
                  Forming the Gram matrix squares the condition number:{" "}
                  <MathBlock tex="\kappa_2(X^T X) = \kappa_2(X)^2" />. Near-dependent columns or
                  large uncentered feature offsets can lose floating-point digits before elimination
                  begins.
                </p>
                <p>
                  The final V3 safeguard rejects <MathBlock tex="m < p" />, stops on an exact zero
                  pivot, and emits a <span className="text-amber-200">small-pivot warning</span>{" "}
                  when <MathBlock tex="|\text{pivot}| \le \epsilon n \max|X^T X|" />.
                </p>
              </div>
            )}
          </div>

          {/* Interactive Elimination Stepper + Syntax Kernel */}
          <div className="lg:col-span-7 space-y-4">
            <div className="glass-panel-prism p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Interactive Elimination &amp; Back-Substitution Trace
                  </h3>
                  <p className="text-xs text-slate-400">
                    Computed live by the backend V3 manual solver.
                  </p>
                </div>
                {elim && elim.theta && (
                  <div className="font-mono text-xs text-[#22D3EE]">
                    θ = [{elim.theta.map((v) => fmtNum(v, 5)).join(", ")}]
                  </div>
                )}
              </div>

              {elimLoading ? (
                <SkeletonBlock className="h-60" />
              ) : elimErr ? (
                <ErrorBanner message={elimErr} />
              ) : elim && elim.trace.length > 0 ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setElimStep(0)}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-white hover:border-cyan-400/50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset
                    </button>
                    <button
                      type="button"
                      disabled={elimStep === 0}
                      onClick={() => setElimStep((s) => Math.max(0, s - 1))}
                      className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-white disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={elimStep >= elim.trace.length - 1}
                      onClick={() => setElimStep((s) => Math.min(elim.trace.length - 1, s + 1))}
                      className="pearl-btn inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                    >
                      Next Stage <StepForward className="h-3.5 w-3.5" />
                    </button>
                    <span className="ml-auto font-mono text-xs text-slate-400">
                      Stage {elimStep + 1} / {elim.trace.length}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {elim.trace.map((st, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setElimStep(idx)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-mono border transition-colors ${
                          idx === elimStep
                            ? "border-cyan-400/60 bg-cyan-400/20 text-white"
                            : "border-white/10 bg-black/40 text-slate-400 hover:text-white"
                        }`}
                      >
                        {idx + 1}. {st.stage.replace("_", " ")}
                      </button>
                    ))}
                  </div>

                  {activeElim && (
                    <div className="rounded-xl border border-white/12 bg-black/55 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#22D3EE] uppercase font-mono">
                          {activeElim.stage.replace("_", " ")}
                        </span>
                        <span className="text-slate-400">
                          {activeElim.stage === "augmented" && "Initial augmented matrix [XᵀX | Xᵀy]"}
                          {activeElim.stage === "pivot" &&
                            `Column ${activeElim.column}: max |entry| at row ${activeElim.pivot_row} (${fmtNum(activeElim.pivot_value, 4)})`}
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
                              <tr className="text-slate-400 border-b border-white/10">
                                <th className="py-1.5 px-2 text-left">Row</th>
                                <th className="py-1.5 px-2">θ₀ (intercept)</th>
                                <th className="py-1.5 px-2">θ₁ (slope)</th>
                                <th className="py-1.5 px-2 border-l border-cyan-400/30 text-cyan-200">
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
                                    className={`border-b border-white/5 ${
                                      isPivotRow ? "bg-cyan-400/15 text-white" : "text-slate-200"
                                    }`}
                                  >
                                    <td className="py-2 px-2 text-left text-slate-400">R{rIdx}</td>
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
                                              ? "border-l border-cyan-400/30 text-cyan-200"
                                              : ""
                                          } ${
                                            isPivotCell
                                              ? "font-bold text-white ring-1 ring-[#22D3EE] rounded"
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
                              className={`rounded-lg border p-2.5 font-mono text-xs ${
                                activeElim.row === idx
                                  ? "border-cyan-400/60 bg-cyan-400/15 text-white"
                                  : "border-white/10 bg-white/[0.04] text-slate-400"
                              }`}
                            >
                              θ{idx === 0 ? "₀ (intercept)" : "₁ (slope)"} ={" "}
                              <span className="font-semibold text-white">{fmtNum(val, 6)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-400">{elim?.reason ?? "No trace available."}</p>
              )}
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowNeCode((v) => !v)}
                className="mb-2 inline-flex items-center gap-1.5 text-xs font-mono text-[#22D3EE] hover:underline"
              >
                <Code2 className="h-3.5 w-3.5" />
                {showNeCode ? "Hide V3 Normal Equations Python Kernel" : "Show V3 Normal Equations Python Kernel"}
              </button>
              {showNeCode && (
                <SyntaxBlock title="algorithms/normal_equations.py (V3)" code={NE_CODE_SNIPPET} />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION B: Batch Gradient Descent */}
      <section aria-labelledby="gd-heading" className="space-y-6 pt-6 border-t border-white/10">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone="gd">Method B · Iterative Optimization</Badge>
          <h2 id="gd-heading" className="text-xl sm:text-2xl font-semibold text-white">
            Batch Gradient Descent
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="glass-panel p-5 space-y-3">
              <p className="text-xs font-mono uppercase tracking-wider text-[#EC4899]">
                Full-Batch Update Equations
              </p>
              <p className="text-xs text-slate-300">
                Let <MathBlock tex="F" /> contain features without the intercept column,{" "}
                <MathBlock tex="w" /> the weights, and <MathBlock tex="b" /> the intercept.
                Initialize <MathBlock tex="w = 0,\; b = 0" />.
              </p>
              <MathBlock display tex="r = Fw + b\mathbf{1} - y" />
              <MathBlock display tex="g_w = \frac{2}{m} F^T r, \qquad g_b = 2\operatorname{mean}(r)" />
              <MathBlock display tex="w \leftarrow w - \alpha g_w, \qquad b \leftarrow b - \alpha g_b" />
            </div>

            <div className="glass-panel p-5 space-y-2.5 text-xs text-slate-300">
              <h3 className="text-sm font-semibold text-white">Historical Benchmark Budget</h3>
              <ul className="space-y-1.5">
                <li>
                  • Learning rate: <code className="text-pink-300">α = 0.001</code>
                </li>
                <li>
                  • Fixed budget: <code className="text-pink-300">5,000 updates</code> (full batch
                  every step)
                </li>
                <li>• Initial parameters: zero weights and zero intercept</li>
                <li>
                  • <span className="text-amber-200">Important:</span> Reaching 5,000 updates does{" "}
                  <strong className="text-white">not</strong> prove convergence.
                </li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => setShowGdAdvanced((v) => !v)}
              className="w-full flex items-center justify-between rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-xs font-medium text-slate-200 hover:border-pink-400/40"
            >
              <span>Advanced Notes: Curvature &amp; Flat Directions</span>
              {showGdAdvanced ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
            {showGdAdvanced && (
              <div className="glass-panel p-4 text-xs text-slate-300 space-y-2 leading-relaxed">
                <p>
                  The MSE Hessian is <MathBlock tex="H = \frac{2}{m} X^T X" />. Near-dependent
                  features create tiny eigenvalues where gradients stay weak and 5,000 updates
                  barely move individual weights—even while test RMSE is already near optimal.
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="glass-panel-prism p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Interactive Iteration &amp; Loss Explorer
                  </h3>
                  <p className="text-xs text-slate-400">
                    Animate parameter updates approaching the closed-form solution.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="flex items-center gap-1.5 text-slate-400">
                    α
                    <select
                      value={gdLr}
                      onChange={(e) => setGdLr(Number(e.target.value))}
                      className="rounded-lg border border-white/15 bg-black/60 px-2 py-1 font-mono text-white"
                    >
                      <option value={0.001}>0.001</option>
                      <option value={0.01}>0.01</option>
                      <option value={0.05}>0.05</option>
                      <option value={0.1}>0.1</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-400">
                    Updates
                    <select
                      value={gdUpdates}
                      onChange={(e) => setGdUpdates(Number(e.target.value))}
                      className="rounded-lg border border-white/15 bg-black/60 px-2 py-1 font-mono text-white"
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
                      className="pearl-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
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
                      className="neon-slider flex-1"
                    />
                    {activeSnap && (
                      <span className="font-mono text-xs text-pink-200 tabular-nums">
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
                        title: { text: "Training Loss (MSE)", font: { size: 12, color: "#F8FAFC" } },
                        xaxis: { title: { text: "Update", font: { size: 10, color: "#94A3B8" } } },
                        yaxis: { title: { text: "MSE", font: { size: 10, color: "#94A3B8" } } },
                        margin: { l: 50, r: 12, t: 36, b: 40 },
                        legend: { orientation: "h", x: 0, y: -0.25 },
                      }}
                    />
                    <PlotlyChart
                      data={gdFitData}
                      height={250}
                      ariaLabel="Fitted line at selected iteration compared with Normal Equations"
                      layout={{
                        title: { text: "Fitted Line Progression", font: { size: 12, color: "#F8FAFC" } },
                        xaxis: { title: { text: "x", font: { size: 10, color: "#94A3B8" } } },
                        yaxis: { title: { text: "y", font: { size: 10, color: "#94A3B8" } } },
                        margin: { l: 46, r: 12, t: 36, b: 40 },
                        legend: { orientation: "h", x: 0, y: -0.25 },
                      }}
                    />
                  </div>
                </>
              ) : null}
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowGdCode((v) => !v)}
                className="mb-2 inline-flex items-center gap-1.5 text-xs font-mono text-[#EC4899] hover:underline"
              >
                <Code2 className="h-3.5 w-3.5" />
                {showGdCode ? "Hide Batch GD Python Kernel" : "Show Batch GD Python Kernel"}
              </button>
              {showGdCode && (
                <SyntaxBlock title="algorithms/gradient_descent.py" code={GD_CODE_SNIPPET} />
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
