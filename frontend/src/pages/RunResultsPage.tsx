import { ArrowLeft, Download, FileJson, FlaskConical } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { PlotlyTrace } from "plotly.js-dist-min";
import { GD_COLOR, NE_COLOR, PlotlyChart, REF_COLOR } from "../components/PlotlyChart";
import {
  Badge,
  ErrorBanner,
  InfoNote,
  SkeletonBlock,
  StatusPill,
  WarningBanner,
} from "../components/UiStates";
import { api } from "../services/api";
import type { AlgorithmKey, ExperimentRecord } from "../types/api";
import { fmtDate, fmtMib, fmtMs, fmtNum, fmtPercentFromRatio } from "../utils/format";

type ResultTab = "predictions" | "coefficients" | "loss" | "residuals";

export function RunResultsPage() {
  const { runId } = useParams<{ runId: string }>();
  const [record, setRecord] = useState<ExperimentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ResultTab>("predictions");
  const [showRawUnits, setShowRawUnits] = useState(false);

  const load = () => {
    if (!runId) return;
    setLoading(true);
    setError(null);
    api
      .getExperiment(runId)
      .then(setRecord)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, [runId]);

  const ne = record?.methods.normal_equations;
  const gd = record?.methods.gradient_descent;

  const predictionTraces = useMemo<PlotlyTrace[]>(() => {
    if (!record) return [];
    const actual = record.charts.test.actual;
    const minY = Math.min(...actual);
    const maxY = Math.max(...actual);
    const traces: PlotlyTrace[] = [
      {
        type: "scatter",
        mode: "lines",
        name: "Ideal y = ŷ",
        x: [minY, maxY],
        y: [minY, maxY],
        line: { color: "rgba(165,166,190,0.45)", width: 1.5, dash: "dot" },
      },
    ];
    if (record.charts.predictions.normal_equations) {
      traces.push({
        type: "scatter",
        mode: "markers",
        name: "Normal Equations",
        x: actual,
        y: record.charts.predictions.normal_equations.test,
        marker: { color: NE_COLOR, size: 7, symbol: "circle" },
        hovertemplate: "Actual: %{x:.4f}<br>NE Pred: %{y:.4f}<extra></extra>",
      });
    }
    if (record.charts.predictions.gradient_descent) {
      traces.push({
        type: "scatter",
        mode: "markers",
        name: "Gradient Descent",
        x: actual,
        y: record.charts.predictions.gradient_descent.test,
        marker: { color: GD_COLOR, size: 7, symbol: "diamond-open", line: { color: GD_COLOR, width: 1.5 } },
        hovertemplate: "Actual: %{x:.4f}<br>GD Pred: %{y:.4f}<extra></extra>",
      });
    }
    return traces;
  }, [record]);

  const coefTraces = useMemo<PlotlyTrace[]>(() => {
    if (!record) return [];
    const names = record.coefficient_names;
    const traces: PlotlyTrace[] = [];
    const refVals = showRawUnits
      ? record.reference.coefficients_raw_units
      : record.reference.coefficients;
    traces.push({
      type: "bar",
      name: record.identifiability.unique ? "Reference" : "Reference (min-norm)",
      x: names,
      y: refVals,
      marker: { color: "rgba(226,224,255,0.28)", line: { color: REF_COLOR, width: 1 } },
    });
    if (ne?.status === "completed") {
      const vals = showRawUnits ? ne.coefficients_raw_units : ne.coefficients;
      if (vals) {
        traces.push({
          type: "bar",
          name: "Normal Equations",
          x: names,
          y: vals,
          marker: { color: NE_COLOR },
        });
      }
    }
    if (gd?.status === "completed") {
      const vals = showRawUnits ? gd.coefficients_raw_units : gd.coefficients;
      if (vals) {
        traces.push({
          type: "bar",
          name: "Gradient Descent",
          x: names,
          y: vals,
          marker: { color: GD_COLOR },
        });
      }
    }
    return traces;
  }, [record, ne, gd, showRawUnits]);

  const lossTraces = useMemo<PlotlyTrace[]>(() => {
    if (!gd?.loss_history || gd.loss_history.iterations.length === 0) return [];
    const traces: PlotlyTrace[] = [
      {
        type: "scatter",
        mode: "lines",
        name: `Batch GD (${gd.updates?.toLocaleString() ?? ""} updates)`,
        x: gd.loss_history.iterations,
        y: gd.loss_history.loss,
        line: { color: GD_COLOR, width: 2.3 },
        hovertemplate: "Update %{x}<br>Train MSE = %{y:.6g}<extra></extra>",
      },
    ];
    if (gd.extended?.status === "completed" && gd.extended.loss_history) {
      traces.push({
        type: "scatter",
        mode: "lines",
        name: `Extended Diagnostic (${gd.extended.updates.toLocaleString()} updates)`,
        x: gd.extended.loss_history.iterations,
        y: gd.extended.loss_history.loss,
        line: { color: "#A78BFA", width: 1.8, dash: "dash" },
      });
    }
    return traces;
  }, [gd]);

  const residualCharts = useMemo(() => {
    if (!record) return null;
    const actual = record.charts.test.actual;
    const scatterTraces: PlotlyTrace[] = [];
    const histTraces: PlotlyTrace[] = [];

    if (record.charts.predictions.normal_equations) {
      const pred = record.charts.predictions.normal_equations.test;
      const resid = pred.map((p, i) => p - actual[i]);
      scatterTraces.push({
        type: "scatter",
        mode: "markers",
        name: "NE residuals",
        x: pred,
        y: resid,
        marker: { color: NE_COLOR, size: 6.5 },
      });
      histTraces.push({
        type: "histogram",
        name: "NE",
        x: resid,
        opacity: 0.65,
        marker: { color: NE_COLOR },
      });
    }
    if (record.charts.predictions.gradient_descent) {
      const pred = record.charts.predictions.gradient_descent.test;
      const resid = pred.map((p, i) => p - actual[i]);
      scatterTraces.push({
        type: "scatter",
        mode: "markers",
        name: "GD residuals",
        x: pred,
        y: resid,
        marker: { color: GD_COLOR, size: 6.5, symbol: "diamond-open", line: { color: GD_COLOR, width: 1.4 } },
      });
      histTraces.push({
        type: "histogram",
        name: "GD",
        x: resid,
        opacity: 0.55,
        marker: { color: GD_COLOR },
      });
    }
    return { scatterTraces, histTraces };
  }, [record]);

  const downloadJson = () => {
    if (!record) return;
    const blob = new Blob([JSON.stringify(record, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${record.run_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-24" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonBlock className="h-44" />
          <SkeletonBlock className="h-44" />
        </div>
        <SkeletonBlock className="h-80" />
      </div>
    );
  }

  if (error || !record) {
    return (
      <div className="space-y-4">
        <Link to="/results" className="inline-flex items-center gap-1.5 text-xs text-[#A78BFA]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Results Explorer
        </Link>
        <ErrorBanner title="Could not load run" message={error ?? "Run not found."} onRetry={load} />
      </div>
    );
  }

  const allWarnings = [
    ...record.preprocessing.warnings,
    ...record.identifiability.reasons,
    ...(ne?.warnings ?? []).map((w) => `Normal Equations: ${w}`),
    ...(gd?.warnings ?? []).map((w) => `Gradient Descent: ${w}`),
  ];

  const coordLabel = showRawUnits
    ? "Original feature units (converted)"
    : record.coordinate_system === "standardized"
      ? "Standardized training coordinates"
      : "Raw feature coordinates";

  return (
    <div className="space-y-6">
      {/* Top breadcrumb & actions */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-[#292642] pb-5">
        <div className="space-y-2">
          <Link
            to="/results"
            className="inline-flex items-center gap-1.5 text-xs text-[#A78BFA] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Results Explorer
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-[#F5F3FF]">{record.dataset.name}</h1>
            <Badge tone="purple">{record.label}</Badge>
            <Badge tone="neutral">{record.config.scaling}</Badge>
            {!record.identifiability.unique && (
              <Badge tone="warning">Not uniquely identifiable</Badge>
            )}
          </div>
          <p className="font-mono text-xs text-[#A5A6BE]">
            {record.run_id} · {fmtDate(record.created_at)} · {record.split.n_train} train /{" "}
            {record.split.n_test} test · seed {record.config.seed} · α={record.config.learning_rate}{" "}
            · {record.config.updates.toLocaleString()} updates
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={api.predictionsCsvUrl(record.run_id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#292642] bg-[#101329] px-3 py-1.5 text-xs text-[#F5F3FF] hover:border-[#8055F6]/50"
          >
            <Download className="h-3.5 w-3.5 text-[#A78BFA]" /> Predictions CSV
          </a>
          <button
            type="button"
            onClick={downloadJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#292642] bg-[#101329] px-3 py-1.5 text-xs text-[#F5F3FF] hover:border-[#8055F6]/50"
          >
            <FileJson className="h-3.5 w-3.5 text-[#A78BFA]" /> Full JSON
          </button>
          <Link
            to={`/experiment?dataset=${encodeURIComponent(record.dataset.id)}`}
            className="neon-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white"
          >
            <FlaskConical className="h-3.5 w-3.5" /> Re-run in Lab
          </Link>
        </div>
      </div>

      {/* Conditional central finding interpretation */}
      {record.interpretation?.different_coefficients_similar_predictions && (
        <div className="lab-panel-accent p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
              Observed in this run
            </p>
            <h2 className="text-base font-semibold text-[#F5F3FF]">
              Different coefficients can produce almost identical predictions.
            </h2>
            <p className="mt-1 text-xs text-[#A5A6BE]">
              NE and GD coefficient vectors differ by{" "}
              <span className="font-mono text-[#F5F3FF]">
                {fmtPercentFromRatio(record.interpretation.coefficient_gap_relative)}
              </span>{" "}
              relative norm, yet their held-out test predictions differ by only{" "}
              <span className="font-mono text-[#F5F3FF]">
                {fmtNum(record.interpretation.prediction_gap_rmse, 5)}
              </span>{" "}
              RMSE. This is especially relevant when features are nearly dependent.
            </p>
          </div>
          <Badge tone="purple">Verified on actual run</Badge>
        </div>
      )}

      {allWarnings.length > 0 && (
        <WarningBanner title="Diagnostics & numerical notices" items={allWarnings} />
      )}

      {/* Side-by-side Core Metrics Table */}
      <section className="lab-panel overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-[#292642] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#F5F3FF]">
            Core Metrics (Coefficient Accuracy Separated from Prediction Quality)
          </h2>
          <span className="font-mono text-[11px] text-[#A5A6BE]">
            κ(X) = {fmtNum(record.conditioning.condition_X, 3)} · κ(XᵀX) ={" "}
            {fmtNum(record.conditioning.condition_XTX, 3)} · rank {record.identifiability.numerical_rank}/
            {record.identifiability.coefficients}
          </span>
        </div>

        <table className="w-full text-left text-xs tabular-nums">
          <thead className="bg-[#0B0E20] border-b border-[#292642] text-[#A5A6BE]">
            <tr>
              <th className="py-2.5 px-5">Metric</th>
              <th className="py-2.5 px-4 text-right text-[#C6C5FF]">Normal Equations</th>
              <th className="py-2.5 px-4 text-right text-[#E5D6FF]">Batch Gradient Descent</th>
              <th className="py-2.5 px-5 text-right text-[#A5A6BE]">Reference (Diagnostic)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#292642]/60 font-mono">
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#A5A6BE]">Status</td>
              <td className="py-2.5 px-4 text-right font-sans">
                <StatusPill status={ne?.status} />
              </td>
              <td className="py-2.5 px-4 text-right font-sans">
                <StatusPill status={gd?.status} />
              </td>
              <td className="py-2.5 px-5 text-right font-sans text-[11px] text-[#A5A6BE]">
                {record.reference.unique ? "Unique reference" : "Min-norm (nonunique)"}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#F5F3FF]">
                Coefficient Relative Error ({record.coordinate_system})
              </td>
              <td className="py-2.5 px-4 text-right text-[#F5F3FF] font-semibold">
                {ne?.status !== "completed"
                  ? "N/A"
                  : ne.coefficient_error_status === "not_uniquely_identifiable"
                    ? "Not uniquely identifiable"
                    : fmtPercentFromRatio(ne.metrics?.relative_coefficient_error)}
              </td>
              <td className="py-2.5 px-4 text-right text-[#F5F3FF] font-semibold">
                {gd?.status !== "completed"
                  ? "N/A"
                  : gd.coefficient_error_status === "not_uniquely_identifiable"
                    ? "Not uniquely identifiable"
                    : fmtPercentFromRatio(gd.metrics?.relative_coefficient_error)}
              </td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">—</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#A5A6BE]">Training MSE</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(ne?.metrics?.train_mse, 5)}</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(gd?.metrics?.train_mse, 5)}</td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">
                {fmtNum(record.reference.train_mse, 5)}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#A5A6BE]">Final Gradient Norm</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(ne?.metrics?.gradient_norm, 4)}</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(gd?.metrics?.gradient_norm, 4)}</td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">—</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#F5F3FF]">Test RMSE</td>
              <td className="py-2.5 px-4 text-right text-[#F5F3FF] font-semibold">
                {fmtNum(ne?.metrics?.test_rmse, 5)}
              </td>
              <td className="py-2.5 px-4 text-right text-[#F5F3FF] font-semibold">
                {fmtNum(gd?.metrics?.test_rmse, 5)}
              </td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">
                {fmtNum(record.reference.test_rmse, 5)} (baseline {fmtNum(record.baseline_rmse, 4)})
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#A5A6BE]">Test MSE</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(ne?.metrics?.test_mse, 5)}</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(gd?.metrics?.test_mse, 5)}</td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">—</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#A5A6BE]">Test MAE</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(ne?.metrics?.test_mae, 5)}</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(gd?.metrics?.test_mae, 5)}</td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">—</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#A5A6BE]">Test R²</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(ne?.metrics?.test_r2, 5)}</td>
              <td className="py-2.5 px-4 text-right">{fmtNum(gd?.metrics?.test_r2, 5)}</td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">—</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#A5A6BE]">
                RMSE vs. Reference Predictions
              </td>
              <td className="py-2.5 px-4 text-right">
                {fmtNum(ne?.metrics?.prediction_difference_rmse, 5)}
              </td>
              <td className="py-2.5 px-4 text-right">
                {fmtNum(gd?.metrics?.prediction_difference_rmse, 5)}
              </td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">0</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#A5A6BE]">
                Solver Median Runtime ({record.config.timing_repeats} repeats)
              </td>
              <td className="py-2.5 px-4 text-right">
                {ne?.status === "stopped"
                  ? `${fmtMs(ne.timing.median_ms)} (stopped)`
                  : fmtMs(ne?.timing.median_ms)}
              </td>
              <td className="py-2.5 px-4 text-right">
                {gd?.status === "stopped"
                  ? `${fmtMs(gd.timing.median_ms)} (stopped)`
                  : fmtMs(gd?.timing.median_ms)}
              </td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">Not timed</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 font-sans text-[#A5A6BE]">
                Extra Traced Peak Allocation (tracemalloc)
              </td>
              <td className="py-2.5 px-4 text-right">
                {fmtMib(ne?.timing.extra_traced_peak_mib)}
              </td>
              <td className="py-2.5 px-4 text-right">
                {fmtMib(gd?.timing.extra_traced_peak_mib)}
              </td>
              <td className="py-2.5 px-5 text-right text-[#A5A6BE]">—</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Failure reasons if either stopped */}
      {(["normal_equations", "gradient_descent"] as AlgorithmKey[]).map((key) => {
        const m = record.methods[key];
        if (!m || m.status !== "stopped") return null;
        return (
          <ErrorBanner
            key={key}
            title={`${key === "normal_equations" ? "Normal Equations" : "Batch Gradient Descent"} stopped`}
            message={m.reason ?? "Solver did not complete."}
            details={[
              "The other algorithm's result (if completed) is preserved intact above. A failed solver's short time-to-failure is never counted as a speed advantage.",
            ]}
          />
        );
      })}

      {/* 4 REQUIRED TABS */}
      <section className="lab-panel-accent p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#292642] pb-3">
          <div className="flex flex-wrap gap-1.5" role="tablist">
            {(
              [
                ["predictions", "Predictions"],
                ["coefficients", "Coefficients"],
                ["loss", "Loss Curve"],
                ["residuals", "Residuals"],
              ] as Array<[ResultTab, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium border transition-colors ${
                  tab === k
                    ? "border-[#8055F6] bg-[#8055F6]/25 text-[#F5F3FF]"
                    : "border-[#292642] bg-[#0B0E20] text-[#A5A6BE] hover:text-[#F5F3FF]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "coefficients" && record.coordinate_system === "standardized" && (
            <button
              type="button"
              onClick={() => setShowRawUnits((v) => !v)}
              className="rounded-md border border-[#292642] bg-[#0B0E20] px-3 py-1 text-xs text-[#D6C7FF] hover:border-[#8055F6]"
            >
              {showRawUnits
                ? "Show Standardized Coordinates"
                : "Convert to Original Feature Units"}
            </button>
          )}
        </div>

        {/* TAB: PREDICTIONS */}
        {tab === "predictions" && (
          <div className="space-y-3">
            <p className="text-xs text-[#A5A6BE]">
              Held-out test set actual vs. predicted values on the shared split (
              {record.split.n_test.toLocaleString()} test rows
              {record.charts.sampled ? ", downsampled for plotting; metrics use every row" : ""}).
            </p>
            <PlotlyChart
              data={predictionTraces}
              height={390}
              layout={{
                xaxis: { title: { text: `Actual ${record.target_column}`, font: { size: 11, color: "#A5A6BE" } } },
                yaxis: { title: { text: `Predicted ${record.target_column}`, font: { size: 11, color: "#A5A6BE" } } },
              }}
            />
          </div>
        )}

        {/* TAB: COEFFICIENTS */}
        {tab === "coefficients" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#A5A6BE]">
                Coordinate system:{" "}
                <strong className="text-[#F5F3FF]">{coordLabel}</strong>
              </span>
              <span className="font-mono text-[11px] text-[#A5A6BE]">
                Reference: {record.reference.kind}
              </span>
            </div>

            {record.coefficient_names.length <= 25 && (
              <PlotlyChart
                data={coefTraces}
                height={310}
                layout={{
                  barmode: "group",
                  yaxis: { title: { text: "Coefficient value", font: { size: 11, color: "#A5A6BE" } } },
                }}
              />
            )}

            <div className="overflow-x-auto rounded-lg border border-[#292642]">
              <table className="w-full text-left text-xs font-mono tabular-nums">
                <thead className="bg-[#0B0E20] border-b border-[#292642] text-[#A5A6BE]">
                  <tr>
                    <th className="py-2 px-4 font-sans">Term</th>
                    <th className="py-2 px-4 text-right text-[#C6C5FF]">Normal Equations</th>
                    <th className="py-2 px-4 text-right text-[#E5D6FF]">Gradient Descent</th>
                    <th className="py-2 px-4 text-right">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#292642]/50">
                  {record.coefficient_names.map((name, i) => {
                    const neVals = showRawUnits ? ne?.coefficients_raw_units : ne?.coefficients;
                    const gdVals = showRawUnits ? gd?.coefficients_raw_units : gd?.coefficients;
                    const refVals = showRawUnits
                      ? record.reference.coefficients_raw_units
                      : record.reference.coefficients;
                    return (
                      <tr key={name}>
                        <td className="py-2 px-4 text-[#F5F3FF]">{name}</td>
                        <td className="py-2 px-4 text-right">
                          {neVals ? fmtNum(neVals[i], 6) : "N/A"}
                        </td>
                        <td className="py-2 px-4 text-right">
                          {gdVals ? fmtNum(gdVals[i], 6) : "N/A"}
                        </td>
                        <td className="py-2 px-4 text-right text-[#A5A6BE]">
                          {fmtNum(refVals[i], 6)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB: LOSS CURVE */}
        {tab === "loss" && (
          <div className="space-y-4">
            <InfoNote>
              Normal Equations is a <strong>direct algebraic solver</strong> and has no iterative
              convergence curve; only Batch Gradient Descent training MSE is plotted below. Reaching
              the configured update budget does not prove convergence.
            </InfoNote>

            {lossTraces.length > 0 ? (
              <PlotlyChart
                data={lossTraces}
                height={360}
                layout={{
                  xaxis: { title: { text: "Gradient Descent Update #", font: { size: 11, color: "#A5A6BE" } } },
                  yaxis: { title: { text: "Training MSE (log scale)", font: { size: 11, color: "#A5A6BE" } }, type: "log" },
                }}
              />
            ) : (
              <p className="text-xs text-[#A5A6BE]">
                No Gradient Descent loss history was recorded for this run.
              </p>
            )}

            {gd?.extended && (
              <div className="rounded-lg border border-[#8055F6]/40 bg-[#0B0E20] p-4 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#D6C7FF]">{gd.extended.label}</span>
                  <StatusPill status={gd.extended.status} />
                </div>
                {gd.extended.status === "completed" && gd.extended.metrics ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums pt-1">
                    <div>
                      <span className="block text-[10px] text-[#A5A6BE]">Updates</span>
                      <span>{gd.extended.updates.toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#A5A6BE]">Coeff. Error</span>
                      <span>
                        {record.identifiability.unique
                          ? fmtPercentFromRatio(gd.extended.metrics.relative_coefficient_error)
                          : "Nonunique"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#A5A6BE]">Test RMSE</span>
                      <span>{fmtNum(gd.extended.metrics.test_rmse, 5)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#A5A6BE]">Gradient Norm</span>
                      <span>{fmtNum(gd.extended.metrics.gradient_norm, 4)}</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-rose-200">{gd.extended.reason}</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB: RESIDUALS */}
        {tab === "residuals" && residualCharts && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <PlotlyChart
              data={residualCharts.scatterTraces}
              height={340}
              layout={{
                title: { text: "Residuals (ŷ − y) vs. Predicted", font: { size: 12, color: "#F5F3FF" } },
                xaxis: { title: { text: "Predicted ŷ", font: { size: 11, color: "#A5A6BE" } } },
                yaxis: { title: { text: "Residual", font: { size: 11, color: "#A5A6BE" } } },
              }}
            />
            <PlotlyChart
              data={residualCharts.histTraces}
              height={340}
              layout={{
                title: { text: "Residual Distribution", font: { size: 12, color: "#F5F3FF" } },
                barmode: "overlay",
                xaxis: { title: { text: "Residual (ŷ − y)", font: { size: 11, color: "#A5A6BE" } } },
                yaxis: { title: { text: "Count", font: { size: 11, color: "#A5A6BE" } } },
              }}
            />
          </div>
        )}
      </section>

      {/* Reproducibility & Environment Footer */}
      <section className="lab-panel p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="space-y-1.5">
          <h3 className="font-semibold text-[#F5F3FF]">Reproducibility Record</h3>
          <p className="font-mono text-[11px] text-[#A5A6BE]">
            Split: {record.config.split_method}
          </p>
          <p className="font-mono text-[11px] text-[#A5A6BE]">
            Preprocessing: {record.preprocessing.fitted_on}
          </p>
          <p className="font-mono text-[11px] text-[#A5A6BE]">
            Reference: {record.reference.kind}
          </p>
        </div>
        <div className="space-y-1.5">
          <h3 className="font-semibold text-[#F5F3FF]">Runtime Environment</h3>
          <p className="font-mono text-[11px] text-[#A5A6BE]">
            Python {record.environment.python} · NumPy {record.environment.numpy} · BLAS threads ={" "}
            {record.environment.blas_threads}
          </p>
          <p className="font-mono text-[11px] text-[#A5A6BE]">
            Platform: {record.environment.platform}
          </p>
        </div>
      </section>
    </div>
  );
}
