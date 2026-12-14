import { ArrowUpDown, ExternalLink, FlaskConical, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { PlotlyTrace } from "plotly.js-dist-min";
import { GD_COLOR, NE_COLOR, PlotlyChart } from "../components/PlotlyChart";
import {
  Badge,
  EmptyState,
  ErrorBanner,
  InfoNote,
  SkeletonBlock,
  StatusPill,
} from "../components/UiStates";
import { api } from "../services/api";
import type { BenchmarkResponse, RunSummary, ScalingMode } from "../types/api";
import { fmtMib, fmtMs, fmtNum, fmtPercentFromRatio, fmtPercentValue } from "../utils/format";

type MetricKey = "coef_error" | "test_rmse" | "train_mse" | "runtime" | "memory";
type SortField = "created_at" | "dataset_name" | "ne_err" | "gd_err" | "ne_rmse" | "gd_rmse";

const METRIC_LABELS: Record<MetricKey, string> = {
  coef_error: "Coefficient Relative Error (%)",
  test_rmse: "Test RMSE",
  train_mse: "Training MSE",
  runtime: "Median Solver Runtime (ms)",
  memory: "Extra Traced Peak Allocation (MiB)",
};

export function ResultsExplorerPage() {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters for New Experiments
  const [datasetFilter, setDatasetFilter] = useState<string>("all");
  const [scalingFilter, setScalingFilter] = useState<"all" | ScalingMode>("all");
  const [algoFilter, setAlgoFilter] = useState<"both" | "ne" | "gd">("both");
  const [metric, setMetric] = useState<MetricKey>("coef_error");
  const [logScale, setLogScale] = useState(true);
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortAsc, setSortAsc] = useState(false);

  // Filter for Historical Appendix A
  const [histModeFilter, setHistModeFilter] = useState<"all" | ScalingMode>("standardized");

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([api.compareResults(), api.getBenchmark()])
      .then(([comp, bench]) => {
        setRuns(comp.runs);
        setBenchmark(bench);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const uniqueDatasets = useMemo(() => {
    const map = new Map<string, string>();
    runs.forEach((r) => map.set(r.dataset_id, r.dataset_name));
    return Array.from(map.entries());
  }, [runs]);

  const filteredRuns = useMemo(() => {
    const list = runs.filter((r) => {
      if (datasetFilter !== "all" && r.dataset_id !== datasetFilter) return false;
      if (scalingFilter !== "all" && r.scaling !== scalingFilter) return false;
      return true;
    });
    const dir = sortAsc ? 1 : -1;
    return [...list].sort((a, b) => {
      const val = (r: RunSummary): number | string => {
        if (sortField === "created_at") return r.created_at;
        if (sortField === "dataset_name") return r.dataset_name.toLowerCase();
        if (sortField === "ne_err") return r.normal_equations?.relative_coefficient_error ?? Infinity;
        if (sortField === "gd_err") return r.gradient_descent?.relative_coefficient_error ?? Infinity;
        if (sortField === "ne_rmse") return r.normal_equations?.test_rmse ?? Infinity;
        return r.gradient_descent?.test_rmse ?? Infinity;
      };
      const av = val(a);
      const bv = val(b);
      if (av < bv) return -dir;
      if (av > bv) return dir;
      return 0;
    });
  }, [runs, datasetFilter, scalingFilter, sortField, sortAsc]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const liveChartTraces = useMemo<PlotlyTrace[]>(() => {
    const items = filteredRuns.slice(0, 16);
    const labels = items.map((r) => `${r.dataset_name} (${r.scaling}, ${r.run_id.slice(-4)})`);

    const pick = (r: RunSummary, which: "normal_equations" | "gradient_descent"): number | null => {
      const m = r[which];
      if (!m || m.status !== "completed") return null;
      if (metric === "coef_error") {
        return m.relative_coefficient_error !== null ? m.relative_coefficient_error * 100 : null;
      }
      if (metric === "test_rmse") return m.test_rmse;
      if (metric === "train_mse") return m.train_mse;
      if (metric === "runtime") return m.median_ms;
      return m.extra_traced_peak_mib;
    };

    const traces: PlotlyTrace[] = [];
    if (algoFilter !== "gd") {
      traces.push({
        type: "bar",
        name: "Normal Equations",
        x: labels,
        y: items.map((r) => pick(r, "normal_equations")),
        marker: { color: NE_COLOR },
      });
    }
    if (algoFilter !== "ne") {
      traces.push({
        type: "bar",
        name: "Gradient Descent",
        x: labels,
        y: items.map((r) => pick(r, "gradient_descent")),
        marker: { color: GD_COLOR },
      });
    }
    return traces;
  }, [filteredRuns, algoFilter, metric]);

  const histRows = useMemo(() => {
    if (!benchmark) return [];
    if (histModeFilter === "all") return benchmark.appendix_a;
    return benchmark.appendix_a.filter((r) => r.mode === histModeFilter);
  }, [benchmark, histModeFilter]);

  const histChartTraces = useMemo<PlotlyTrace[]>(() => {
    if (!benchmark) return [];
    const std = benchmark.appendix_a.filter(
      (r) =>
        r.mode === "standardized" &&
        [
          "01_ordinary",
          "10_real_wine",
          "03_first_sampled_miss",
          "04_accuracy_loss_51_percent",
          "05_large_offset",
          "07_many_features",
        ].includes(r.file)
    );
    const names = std.map((r) => r.file);
    return [
      {
        type: "bar",
        name: "Normal Equations (historical %)",
        x: names,
        y: std.map((r) => r.ne_error_pct),
        marker: { color: NE_COLOR },
      },
      {
        type: "bar",
        name: "Gradient Descent (historical %)",
        x: names,
        y: std.map((r) => r.gd_error_pct),
        marker: { color: GD_COLOR },
      },
    ];
  }, [benchmark]);

  const handleDeleteRun = async (runId: string) => {
    try {
      await api.deleteExperiment(runId);
      setRuns((prev) => prev.filter((r) => r.run_id !== runId));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#292642] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
            Cross-Run Comparison
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#F5F3FF]">
            Results Explorer
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#A5A6BE]">
            Compare newly executed experiments across datasets and preprocessing choices, kept
            strictly separate from the static 68-run historical benchmark archive.
          </p>
        </div>

        <Link
          to="/experiment"
          className="neon-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white self-start"
        >
          <FlaskConical className="h-3.5 w-3.5" /> New Experiment
        </Link>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {/* SECTION 1: LIVE NEW EXPERIMENTS */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-semibold text-[#F5F3FF]">New Experiments (Live Runs)</h2>
            <Badge tone="purple">{runs.length} saved</Badge>
          </div>

          {runs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Filter by dataset"
                value={datasetFilter}
                onChange={(e) => setDatasetFilter(e.target.value)}
                className="rounded-lg border border-[#292642] bg-[#101329] px-2.5 py-1.5 text-[#F5F3FF]"
              >
                <option value="all">All datasets</option>
                {uniqueDatasets.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by scaling"
                value={scalingFilter}
                onChange={(e) => setScalingFilter(e.target.value as "all" | ScalingMode)}
                className="rounded-lg border border-[#292642] bg-[#101329] px-2.5 py-1.5 text-[#F5F3FF]"
              >
                <option value="all">Raw &amp; Standardized</option>
                <option value="raw">Raw only</option>
                <option value="standardized">Standardized only</option>
              </select>

              <select
                aria-label="Filter by algorithm"
                value={algoFilter}
                onChange={(e) => setAlgoFilter(e.target.value as "both" | "ne" | "gd")}
                className="rounded-lg border border-[#292642] bg-[#101329] px-2.5 py-1.5 text-[#F5F3FF]"
              >
                <option value="both">Both algorithms</option>
                <option value="ne">Normal Equations</option>
                <option value="gd">Gradient Descent</option>
              </select>

              <select
                aria-label="Select chart metric"
                value={metric}
                onChange={(e) => {
                  const next = e.target.value as MetricKey;
                  setMetric(next);
                  setLogScale(next === "coef_error" || next === "runtime");
                }}
                className="rounded-lg border border-[#8055F6]/50 bg-[#101329] px-2.5 py-1.5 text-[#F5F3FF]"
              >
                {Object.entries(METRIC_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#292642] bg-[#101329] px-2.5 py-1.5 cursor-pointer text-[#A5A6BE]">
                <input
                  type="checkbox"
                  checked={logScale}
                  onChange={(e) => setLogScale(e.target.checked)}
                  className="accent-[#8055F6]"
                />
                Log Y
              </label>
            </div>
          )}
        </div>

        {loading ? (
          <SkeletonBlock className="h-64" />
        ) : filteredRuns.length === 0 ? (
          <EmptyState
            title="No New Experiments recorded yet"
            description="Run an experiment in the Experiment Lab to populate live comparisons here. Stopped or nonunique runs are always shown truthfully as N/A, never zero."
            action={
              <Link
                to="/experiment"
                className="neon-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white"
              >
                <FlaskConical className="h-3.5 w-3.5" /> Open Experiment Lab
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="lab-panel-accent p-4">
              <PlotlyChart
                data={liveChartTraces}
                height={330}
                layout={{
                  barmode: "group",
                  title: { text: METRIC_LABELS[metric], font: { size: 12, color: "#F5F3FF" } },
                  yaxis: {
                    title: { text: METRIC_LABELS[metric], font: { size: 11, color: "#A5A6BE" } },
                    type: logScale ? "log" : "linear",
                  },
                  xaxis: { tickangle: -20 },
                  margin: { l: 64, r: 20, t: 40, b: 90 },
                }}
              />
            </div>

            <div className="lab-panel overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="bg-[#0B0E20] border-b border-[#292642] text-[#A5A6BE]">
                  <tr>
                    <th className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort("dataset_name")}
                        className="inline-flex items-center gap-1 hover:text-[#F5F3FF]"
                      >
                        Dataset <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3">Scaling</th>
                    <th className="py-2.5 px-3">NE Status</th>
                    <th className="py-2.5 px-3">GD Status</th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort("ne_err")}
                        className="inline-flex items-center gap-1 hover:text-[#F5F3FF]"
                      >
                        NE Error <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort("gd_err")}
                        className="inline-flex items-center gap-1 hover:text-[#F5F3FF]"
                      >
                        GD Error <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort("ne_rmse")}
                        className="inline-flex items-center gap-1 hover:text-[#F5F3FF]"
                      >
                        NE RMSE <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort("gd_rmse")}
                        className="inline-flex items-center gap-1 hover:text-[#F5F3FF]"
                      >
                        GD RMSE <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right">Time (NE / GD)</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#292642]/60">
                  {filteredRuns.map((r) => (
                    <tr key={r.run_id} className="hover:bg-[#141833]/60">
                      <td className="py-2.5 px-4">
                        <Link
                          to={`/results/${r.run_id}`}
                          className="font-medium text-[#F5F3FF] hover:text-[#A78BFA]"
                        >
                          {r.dataset_name}
                        </Link>
                        <div className="font-mono text-[10px] text-[#A5A6BE]">
                          {r.rows} rows · {r.features}f · {r.updates.toLocaleString()} upd
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge tone="neutral">{r.scaling}</Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusPill status={r.normal_equations?.status} />
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusPill status={r.gradient_descent?.status} />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {!r.unique && r.normal_equations?.status === "completed"
                          ? "N/A"
                          : fmtPercentFromRatio(r.normal_equations?.relative_coefficient_error)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {!r.unique && r.gradient_descent?.status === "completed"
                          ? "N/A"
                          : fmtPercentFromRatio(r.gradient_descent?.relative_coefficient_error)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {fmtNum(r.normal_equations?.test_rmse, 4)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {fmtNum(r.gradient_descent?.test_rmse, 4)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11px] text-[#A5A6BE]">
                        {fmtMs(r.normal_equations?.median_ms)} / {fmtMs(r.gradient_descent?.median_ms)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/results/${r.run_id}`}
                            className="rounded border border-[#292642] px-2 py-1 text-[11px] text-[#D6C7FF] hover:border-[#8055F6]"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                          <button
                            type="button"
                            aria-label={`Delete run ${r.run_id}`}
                            onClick={() => handleDeleteRun(r.run_id)}
                            className="rounded border border-[#292642] px-2 py-1 text-[11px] text-[#A5A6BE] hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: HISTORICAL BENCHMARK ARCHIVE (STATIC) */}
      {benchmark && (
        <section className="space-y-4 pt-6 border-t border-[#292642]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-[#F5F3FF]">
                  Historical Benchmark Archive (Appendix A — 68 Runs)
                </h2>
                <Badge tone="warning">Static Report Values — Not Recomputed</Badge>
              </div>
              <p className="mt-1 text-xs text-[#A5A6BE]">
                Source: {benchmark.source.title} ({benchmark.source.date}). A dash (—) indicates a
                stopped solver or nonunique coefficient system, never zero error.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-[#292642] bg-[#101329] p-0.5 text-xs">
              {(["standardized", "raw", "all"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setHistModeFilter(m)}
                  className={`rounded-md px-3 py-1 capitalize ${
                    histModeFilter === m
                      ? "bg-[#8055F6] text-white"
                      : "text-[#A5A6BE] hover:text-[#F5F3FF]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="lab-panel p-4">
            <PlotlyChart
              data={histChartTraces}
              height={300}
              layout={{
                barmode: "group",
                title: {
                  text: "Archived Standardized Coefficient Error (%) — Key Report Cases (Log Scale)",
                  font: { size: 12, color: "#F5F3FF" },
                },
                yaxis: {
                  title: { text: "Relative Coefficient Error (%)", font: { size: 11, color: "#A5A6BE" } },
                  type: "log",
                },
                margin: { l: 64, r: 16, t: 40, b: 64 },
              }}
            />
          </div>

          <div className="lab-panel overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-[#0B0E20] border-b border-[#292642] text-[#A5A6BE]">
                <tr>
                  <th className="py-2.5 px-4">Archived File</th>
                  <th className="py-2.5 px-3">Transformation</th>
                  <th className="py-2.5 px-3 text-right text-[#C6C5FF]">NE Error %</th>
                  <th className="py-2.5 px-3 text-right text-[#E5D6FF]">GD Error %</th>
                  <th className="py-2.5 px-3 text-right">NE RMSE</th>
                  <th className="py-2.5 px-3 text-right">GD RMSE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292642]/50 font-mono">
                {histRows.map((row) => (
                  <tr key={`${row.file}-${row.mode}`} className="hover:bg-[#141833]/40">
                    <td className="py-2 px-4 text-[#F5F3FF]">{row.file}</td>
                    <td className="py-2 px-3 font-sans">
                      <Badge tone="neutral">{row.mode}</Badge>
                    </td>
                    <td className="py-2 px-3 text-right">{fmtPercentValue(row.ne_error_pct)}</td>
                    <td className="py-2 px-3 text-right">{fmtPercentValue(row.gd_error_pct)}</td>
                    <td className="py-2 px-3 text-right">
                      {row.ne_rmse !== null ? fmtNum(row.ne_rmse, 4) : "—"}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {row.gd_rmse !== null ? fmtNum(row.gd_rmse, 4) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <InfoNote>
            Memory and timing values from the live table above use{" "}
            <code className="text-[#D6C7FF]">{fmtMib(0.001305)}</code>-scale Python{" "}
            <code className="text-[#D6C7FF]">tracemalloc</code> tracing on your machine and are
            never directly mixed with the report&apos;s Windows 11 / Python 3.13.5 benchmark
            measurements.
          </InfoNote>
        </section>
      )}
    </div>
  );
}
