import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ExternalLink,
  FlaskConical,
  Loader2,
  Lock,
  Play,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { PlotlyTrace } from "plotly.js-dist-min";
import {
  DATA_TEST_COLOR,
  DATA_TRAIN_COLOR,
  GD_COLOR,
  NE_COLOR,
  PlotlyChart,
} from "../components/PlotlyChart";
import {
  Badge,
  EmptyState,
  ErrorBanner,
  InfoNote,
  SkeletonBlock,
  WarningBanner,
} from "../components/UiStates";
import { ApiError, api } from "../services/api";
import type {
  AlgorithmKey,
  DatasetMetadata,
  ExperimentRecord,
  HistoricalArchiveStatus,
  JobState,
  ScalingMode,
} from "../types/api";
import { fmtMs, fmtNum, fmtPercentFromRatio } from "../utils/format";

const LR_STOPS = [0.0001, 0.0005, 0.001, 0.005, 0.01, 0.05, 0.1];

function sliderBackground(value: number, min: number, max: number): string {
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(max - min, 1e-9)) * 100));
  return `linear-gradient(90deg, #8055F6 0%, #A78BFA ${pct}%, #1B1E3B ${pct}%, #1B1E3B 100%)`;
}

export function ExperimentLabPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [datasets, setDatasets] = useState<DatasetMetadata[]>([]);
  const [historical, setHistorical] = useState<HistoricalArchiveStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Controls
  const [labMode, setLabMode] = useState<"new" | "reproduce">("new");
  const [datasetId, setDatasetId] = useState<string>("");
  const [features, setFeatures] = useState<string[]>([]);
  const [target, setTarget] = useState<string>("");
  const [scaling, setScaling] = useState<ScalingMode>("standardized");
  const [trainRatio, setTrainRatio] = useState(0.8);
  const [seed, setSeed] = useState(42);
  const [learningRate, setLearningRate] = useState(0.001);
  const [updates, setUpdates] = useState(5000);
  const [useNe, setUseNe] = useState(true);
  const [useGd, setUseGd] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [runExtended, setRunExtended] = useState(false);
  const [extendedUpdates, setExtendedUpdates] = useState(50000);

  // Execution state
  const [job, setJob] = useState<JobState | null>(null);
  const [runRecord, setRunRecord] = useState<ExperimentRecord | null>(null);
  const [runError, setRunError] = useState<{ message: string; details?: string[] } | null>(null);
  const [quickGenBusy, setQuickGenBusy] = useState(false);
  const pollRef = useRef<number | null>(null);

  const loadDatasets = (preferredId?: string) => {
    setLoading(true);
    setLoadError(null);
    api
      .listDatasets()
      .then((res) => {
        setDatasets(res.datasets);
        setHistorical(res.historical);
        const paramId = preferredId ?? searchParams.get("dataset");
        const initial =
          res.datasets.find((d) => d.id === paramId) ?? res.datasets[0] ?? null;
        if (initial) {
          selectDataset(initial);
        }
      })
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false));
  };

  const selectDataset = (ds: DatasetMetadata) => {
    setDatasetId(ds.id);
    const usable = ds.columns.filter((c) => c.usable).map((c) => c.name);
    const defTarget =
      ds.default_target && usable.includes(ds.default_target)
        ? ds.default_target
        : usable[usable.length - 1] ?? "";
    const defFeatures = ds.default_features.filter((f) => usable.includes(f) && f !== defTarget);
    setTarget(defTarget);
    setFeatures(defFeatures.length > 0 ? defFeatures : usable.filter((u) => u !== defTarget));
  };

  useEffect(() => {
    loadDatasets();
    return () => {
      if (pollRef.current) window.clearTimeout(pollRef.current);
    };
  }, []);

  const selectedDataset = useMemo(
    () => datasets.find((d) => d.id === datasetId) ?? null,
    [datasets, datasetId]
  );

  const usableColumns = useMemo(
    () => selectedDataset?.columns.filter((c) => c.usable) ?? [],
    [selectedDataset]
  );

  const handleDatasetChange = (id: string) => {
    const ds = datasets.find((d) => d.id === id);
    if (ds) selectDataset(ds);
  };

  const toggleFeature = (name: string) => {
    setFeatures((prev) =>
      prev.includes(name) ? prev.filter((f) => f !== name) : [...prev, name]
    );
  };

  const handleTargetChange = (nextTarget: string) => {
    setTarget(nextTarget);
    setFeatures((prev) => prev.filter((f) => f !== nextTarget));
  };

  const handleQuickSynthetic = async (preset: "ordinary" | "near_dependent" | "large_offset") => {
    setQuickGenBusy(true);
    setRunError(null);
    const map = {
      ordinary: { name: "Synthetic Ordinary", n_rows: 1000, n_features: 2, rho: 0, noise_sd: 0.5, scale: 1, offset: 0, seed: 42 },
      near_dependent: { name: "Synthetic Near-Dependent", n_rows: 1000, n_features: 2, rho: 0.999999, noise_sd: 0.5, scale: 1, offset: 0, seed: 42 },
      large_offset: { name: "Synthetic Large Offset", n_rows: 1000, n_features: 2, rho: 0, noise_sd: 0.5, scale: 1, offset: 1e6, seed: 42 },
    };
    try {
      const created = await api.createSynthetic(map[preset]);
      loadDatasets(created.id);
    } catch (e) {
      setRunError({ message: (e as Error).message });
    } finally {
      setQuickGenBusy(false);
    }
  };

  const running = job?.status === "queued" || job?.status === "running";

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDataset) return;
    const algorithms: AlgorithmKey[] = [];
    if (useNe) algorithms.push("normal_equations");
    if (useGd) algorithms.push("gradient_descent");
    if (algorithms.length === 0) {
      setRunError({ message: "Select at least one algorithm." });
      return;
    }
    if (features.length === 0 || !target) {
      setRunError({ message: "Select at least one feature column and a target column." });
      return;
    }

    setRunError(null);
    setRunRecord(null);
    try {
      const submitted = await api.submitExperiment({
        dataset_id: selectedDataset.id,
        feature_columns: features,
        target_column: target,
        scaling,
        train_ratio: trainRatio,
        seed,
        learning_rate: learningRate,
        updates,
        algorithms,
        timing_repeats: 3,
        extended_updates: useGd && runExtended ? extendedUpdates : null,
      });
      setJob(submitted);

      if (submitted.status === "completed" && submitted.record) {
        setRunRecord(submitted.record);
        return;
      }

      const poll = async (jobId: string) => {
        try {
          const state = await api.getJob(jobId);
          setJob(state);
          if (state.status === "completed" && state.run_id) {
            const full = await api.getExperiment(state.run_id);
            setRunRecord(full);
          } else if (state.status === "failed") {
            setRunError(state.error ?? { message: "Experiment failed." });
          } else {
            pollRef.current = window.setTimeout(() => void poll(jobId), 150);
          }
        } catch (err) {
          setRunError({ message: (err as Error).message });
        }
      };
      pollRef.current = window.setTimeout(() => void poll(submitted.job_id), 120);
    } catch (err) {
      const e2 = err as ApiError;
      setRunError({ message: e2.message, details: e2.details });
    }
  };

  const mainChart = useMemo(() => {
    if (!runRecord) return null;
    const p = runRecord.feature_columns.length;
    const ne = runRecord.methods.normal_equations;
    const gd = runRecord.methods.gradient_descent;

    if (p === 1 && runRecord.charts.train.features_raw && runRecord.charts.test.features_raw) {
      const tx = runRecord.charts.train.features_raw.map((r) => r[0]);
      const ty = runRecord.charts.train.actual;
      const tex = runRecord.charts.test.features_raw.map((r) => r[0]);
      const tey = runRecord.charts.test.actual;
      const allX = [...tx, ...tex];
      const lineX = [Math.min(...allX), Math.max(...allX)];
      const traces: PlotlyTrace[] = [
        {
          type: "scatter",
          mode: "markers",
          name: "Train",
          x: tx,
          y: ty,
          marker: { color: DATA_TRAIN_COLOR, size: 6 },
        },
        {
          type: "scatter",
          mode: "markers",
          name: "Test",
          x: tex,
          y: tey,
          marker: { color: DATA_TEST_COLOR, size: 7.5, line: { color: "#8055F6", width: 1.4 } },
        },
      ];
      if (ne?.status === "completed" && ne.coefficients_raw_units) {
        const [b, w] = ne.coefficients_raw_units;
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Normal Equations",
          x: lineX,
          y: lineX.map((v) => b + w * v),
          line: { color: NE_COLOR, width: 2.8, dash: "solid" },
        });
      }
      if (gd?.status === "completed" && gd.coefficients_raw_units) {
        const [b, w] = gd.coefficients_raw_units;
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Batch Gradient Descent",
          x: lineX,
          y: lineX.map((v) => b + w * v),
          line: { color: GD_COLOR, width: 2.5, dash: "dash" },
        });
      }
      return {
        title: `1D Regression Fit: ${runRecord.target_column} vs. ${runRecord.feature_columns[0]}`,
        subtitle: "Training and held-out test points with fitted lines in raw feature coordinates.",
        traces,
        xLabel: runRecord.feature_columns[0],
        yLabel: runRecord.target_column,
      };
    }

    const traces: PlotlyTrace[] = [];
    const actualTest = runRecord.charts.test.actual;
    const actualTrain = runRecord.charts.train.actual;
    const allY = [...actualTest, ...actualTrain];
    const minY = Math.min(...allY);
    const maxY = Math.max(...allY);

    traces.push({
      type: "scatter",
      mode: "lines",
      name: "Ideal y = ŷ",
      x: [minY, maxY],
      y: [minY, maxY],
      line: { color: "rgba(165,166,190,0.4)", width: 1.5, dash: "dot" },
    });

    const nePreds = runRecord.charts.predictions.normal_equations;
    if (nePreds) {
      traces.push({
        type: "scatter",
        mode: "markers",
        name: "NE (train)",
        x: actualTrain,
        y: nePreds.train,
        marker: { color: "rgba(119,117,255,0.28)", size: 5 },
      });
      traces.push({
        type: "scatter",
        mode: "markers",
        name: "NE (test)",
        x: actualTest,
        y: nePreds.test,
        marker: { color: NE_COLOR, size: 7.5, line: { color: "#F5F3FF", width: 1 } },
      });
    }

    const gdPreds = runRecord.charts.predictions.gradient_descent;
    if (gdPreds) {
      traces.push({
        type: "scatter",
        mode: "markers",
        name: "GD (test)",
        x: actualTest,
        y: gdPreds.test,
        marker: { color: GD_COLOR, size: 7.5, symbol: "diamond-open", line: { color: GD_COLOR, width: 1.7 } },
      });
    }

    return {
      title: `Predicted vs. Actual (${p} features)`,
      subtitle:
        p === 2
          ? "Two-feature model: comparing test and training predictions against actual targets."
          : "High-dimensional model: predicted vs. actual targets on the shared split.",
      traces,
      xLabel: `Actual ${runRecord.target_column}`,
      yLabel: `Predicted ${runRecord.target_column}`,
    };
  }, [runRecord]);

  const surface3D = useMemo<PlotlyTrace[] | null>(() => {
    if (!runRecord || runRecord.feature_columns.length !== 2) return null;
    if (!runRecord.charts.test.features_raw || !runRecord.charts.train.features_raw) return null;
    const tx = runRecord.charts.train.features_raw.map((r) => r[0]);
    const ty = runRecord.charts.train.features_raw.map((r) => r[1]);
    const tz = runRecord.charts.train.actual;
    const tex = runRecord.charts.test.features_raw.map((r) => r[0]);
    const tey = runRecord.charts.test.features_raw.map((r) => r[1]);
    const tez = runRecord.charts.test.actual;

    const traces: PlotlyTrace[] = [
      {
        type: "scatter3d",
        mode: "markers",
        name: "Train",
        x: tx,
        y: ty,
        z: tz,
        marker: { color: DATA_TRAIN_COLOR, size: 2.5 },
      },
      {
        type: "scatter3d",
        mode: "markers",
        name: "Test",
        x: tex,
        y: tey,
        z: tez,
        marker: { color: DATA_TEST_COLOR, size: 3.5 },
      },
    ];

    const xMin = Math.min(...tx, ...tex);
    const xMax = Math.max(...tx, ...tex);
    const yMin = Math.min(...ty, ...tey);
    const yMax = Math.max(...ty, ...tey);
    const gx = [xMin, xMax];
    const gy = [yMin, yMax];

    const addPlane = (name: string, coef: number[] | null | undefined, color: string) => {
      if (!coef || coef.length < 3) return;
      const [b, w1, w2] = coef;
      traces.push({
        type: "surface",
        name,
        x: gx,
        y: gy,
        z: gy.map((yv) => gx.map((xv) => b + w1 * xv + w2 * yv)),
        opacity: 0.34,
        showscale: false,
        colorscale: [
          [0, color],
          [1, color],
        ],
      });
    };

    addPlane("NE plane", runRecord.methods.normal_equations?.coefficients_raw_units, NE_COLOR);
    addPlane("GD plane", runRecord.methods.gradient_descent?.coefficients_raw_units, GD_COLOR);
    return traces;
  }, [runRecord]);

  const [view3D, setView3D] = useState(false);

  const nTrainEst = selectedDataset ? Math.floor(trainRatio * selectedDataset.rows) : 0;
  const nTestEst = selectedDataset ? selectedDataset.rows - nTrainEst : 0;
  const lrSliderIdx = Math.max(
    0,
    LR_STOPS.reduce(
      (best, stop, idx) =>
        Math.abs(Math.log10(stop) - Math.log10(Math.max(learningRate, 1e-8))) <
        Math.abs(Math.log10(LR_STOPS[best]) - Math.log10(Math.max(learningRate, 1e-8)))
          ? idx
          : best,
      2
    )
  );

  const neRes = runRecord?.methods.normal_equations;
  const gdRes = runRecord?.methods.gradient_descent;

  return (
    <div className="space-y-6">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#292642] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-[#A78BFA]">
            Experiment Laboratory
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#F5F3FF]">
            Configure &amp; Run Shared Experiments
          </h1>
          <p className="mt-1.5 text-sm text-[#A5A6BE]">
            Both solvers receive identical train/test indices, training-only scaling, and float64
            arrays on the Python backend.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[#292642] bg-[#0D1025] p-1 self-start">
          <button
            type="button"
            onClick={() => setLabMode("new")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              labMode === "new"
                ? "bg-[#8055F6] text-white shadow-[0_0_14px_-2px_rgba(128,85,246,0.8)]"
                : "text-[#A5A6BE] hover:text-[#F5F3FF]"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            Mode B · New Experiment
          </button>
          <button
            type="button"
            onClick={() => setLabMode("reproduce")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              labMode === "reproduce"
                ? "bg-[#8055F6] text-white"
                : "text-[#A5A6BE] hover:text-[#F5F3FF]"
            }`}
          >
            {!historical?.available && <Lock className="h-3 w-3 text-amber-300" />}
            Mode A · Reproduce Original Study
          </button>
        </div>
      </div>

      {/* MODE A: REPRODUCE ORIGINAL STUDY */}
      {labMode === "reproduce" && (
        <div className="lab-panel p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#F5F3FF]">
              Reproduce Original Study (68 Historical Runs)
            </h2>
            <Badge tone={historical?.available ? "success" : "warning"}>
              {historical?.available ? "Archive Verified" : "Unavailable — Archive Not Installed"}
            </Badge>
          </div>
          <p className="text-sm text-[#A5A6BE] leading-relaxed">
            {historical?.message ?? "Checking original archive status..."}
          </p>
          {historical && !historical.available && (
            <>
              <WarningBanner
                title="Why this mode is locked"
                items={[
                  ...historical.problems,
                  "To preserve scientific honesty, PROJECT LINEAR never fabricates the 17 archived CSVs or claims to have recomputed the 68 historical runs.",
                ]}
              />
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setLabMode("new")}
                  className="neon-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white"
                >
                  Switch to New Experiment Mode <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <Link
                  to="/results"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#292642] bg-[#141833] px-4 py-2 text-xs font-medium text-[#F5F3FF]"
                >
                  Inspect Static Historical Report Tables
                </Link>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODE B: NEW EXPERIMENT (CONCEPT 02 STUDIO LAYOUT) */}
      {labMode === "new" && (
        <>
          {loadError && <ErrorBanner message={loadError} onRetry={() => loadDatasets()} />}

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <SkeletonBlock className="lg:col-span-4 h-[560px]" />
              <SkeletonBlock className="lg:col-span-8 h-[560px]" />
            </div>
          ) : datasets.length === 0 ? (
            <EmptyState
              title="No dataset selected yet"
              description="Generate a reproducible synthetic dataset right here, or visit the Datasets page to upload a CSV or import from UCI."
              action={
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={quickGenBusy}
                    onClick={() => handleQuickSynthetic("near_dependent")}
                    className="neon-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {quickGenBusy ? "Creating..." : "Create Near-Dependent (ρ=0.999999)"}
                  </button>
                  <button
                    type="button"
                    disabled={quickGenBusy}
                    onClick={() => handleQuickSynthetic("ordinary")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#8055F6]/50 bg-[#8055F6]/15 px-4 py-2 text-xs font-medium text-[#F5F3FF]"
                  >
                    Create Ordinary (N=1,000)
                  </button>
                  <Link
                    to="/datasets"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#292642] bg-[#141833] px-4 py-2 text-xs font-medium text-[#F5F3FF]"
                  >
                    Upload CSV / Datasets Manager
                  </Link>
                </div>
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT FROSTED GLASS CONTROL DOCK (Concept 02) */}
              <form onSubmit={handleRun} className="lg:col-span-4 lab-panel p-5 space-y-5">
                <div className="flex items-center justify-between border-b border-[#292642]/70 pb-3">
                  <span className="text-[11px] font-mono uppercase tracking-widest text-[#C6C5FF]">
                    Experiment Configuration
                  </span>
                  <span className="text-[10px] font-mono text-[#A5A6BE]">float64</span>
                </div>

                {/* Dataset dropdown */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <label htmlFor="lab-dataset" className="text-[#A5A6BE]">
                      Dataset
                    </label>
                    <Link to="/datasets" className="text-[#A78BFA] hover:underline">
                      + Add / Upload
                    </Link>
                  </div>
                  <select
                    id="lab-dataset"
                    value={datasetId}
                    onChange={(e) => handleDatasetChange(e.target.value)}
                    className="w-full rounded-xl border border-[#292642] bg-[#070918] px-3 py-2.5 text-[#F5F3FF] focus:border-[#8055F6]"
                  >
                    {datasets.map((ds) => (
                      <option key={ds.id} value={ds.id}>
                        {ds.name} ({ds.rows.toLocaleString()} rows)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Glowing Segmented Scaling Toggle (Concept 02) */}
                <div className="space-y-1.5 text-xs">
                  <span className="text-[#A5A6BE]">Feature Scaling (train-only stats)</span>
                  <div className="grid grid-cols-2 rounded-xl border border-[#292642] bg-[#070918] p-1">
                    {(["raw", "standardized"] as ScalingMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setScaling(m)}
                        className={`rounded-lg py-2 text-xs font-semibold capitalize transition-all ${
                          scaling === m
                            ? "bg-gradient-to-r from-[#7775FF] to-[#8B5CF6] text-white shadow-[0_0_18px_-4px_rgba(128,85,246,0.85)]"
                            : "text-[#A5A6BE] hover:text-[#F5F3FF]"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Precision Glowing Sliders (Concept 02) */}
                <div className="space-y-4 text-xs">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[#A5A6BE]">GD Updates</span>
                      <input
                        type="number"
                        aria-label="GD Updates"
                        min={1}
                        max={100000}
                        value={updates}
                        onChange={(e) => setUpdates(Math.max(1, Number(e.target.value)))}
                        className="w-24 rounded-md border border-[#292642] bg-[#070918] px-2 py-0.5 text-right font-mono font-semibold text-[#F5F3FF] tabular-nums"
                      />
                    </div>
                    <input
                      type="range"
                      aria-label="GD Updates slider"
                      min={500}
                      max={20000}
                      step={500}
                      value={Math.min(20000, Math.max(500, updates))}
                      onChange={(e) => setUpdates(Number(e.target.value))}
                      className="neon-slider"
                      style={{ background: sliderBackground(Math.min(20000, updates), 500, 20000) }}
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[#A5A6BE]">Learning Rate α</span>
                      <input
                        type="number"
                        aria-label="Learning Rate"
                        step="any"
                        min={1e-8}
                        max={10}
                        value={learningRate}
                        onChange={(e) => setLearningRate(Number(e.target.value))}
                        className="w-24 rounded-md border border-[#292642] bg-[#070918] px-2 py-0.5 text-right font-mono font-semibold text-[#F5F3FF] tabular-nums"
                      />
                    </div>
                    <input
                      type="range"
                      aria-label="Learning Rate preset slider"
                      min={0}
                      max={LR_STOPS.length - 1}
                      step={1}
                      value={lrSliderIdx}
                      onChange={(e) => setLearningRate(LR_STOPS[Number(e.target.value)])}
                      className="neon-slider"
                      style={{ background: sliderBackground(lrSliderIdx, 0, LR_STOPS.length - 1) }}
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[#A5A6BE]">
                        Split ·{" "}
                        <span className="font-mono text-[#F5F3FF]">
                          {Math.round(trainRatio * 100)} / {Math.round((1 - trainRatio) * 100)}
                        </span>
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[#A5A6BE]">
                        Seed
                        <input
                          type="number"
                          min={0}
                          value={seed}
                          onChange={(e) => setSeed(Number(e.target.value))}
                          className="w-16 rounded-md border border-[#292642] bg-[#070918] px-2 py-0.5 text-right font-mono font-semibold text-[#F5F3FF]"
                        />
                      </label>
                    </div>
                    <input
                      type="range"
                      aria-label="Train split ratio slider"
                      min={0.5}
                      max={0.9}
                      step={0.05}
                      value={trainRatio}
                      onChange={(e) => setTrainRatio(Number(e.target.value))}
                      className="neon-slider"
                      style={{ background: sliderBackground(trainRatio, 0.5, 0.9) }}
                    />
                  </div>
                </div>

                {/* Algorithms with Line-Style Legend (Concept 02) */}
                <div className="space-y-2 text-xs pt-1 border-t border-[#292642]/70">
                  <label className="flex items-center justify-between rounded-xl border border-[#292642] bg-[#070918]/80 px-3.5 py-2.5 cursor-pointer hover:border-[#7775FF]/50">
                    <span className="inline-flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={useNe}
                        onChange={(e) => setUseNe(e.target.checked)}
                        className="accent-[#7775FF] h-4 w-4"
                      />
                      <span className="font-medium text-[#F5F3FF]">Normal Equations</span>
                    </span>
                    <span className="h-0.5 w-6 rounded-full bg-[#7775FF]" aria-hidden="true" />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-[#292642] bg-[#070918]/80 px-3.5 py-2.5 cursor-pointer hover:border-[#B18BFF]/50">
                    <span className="inline-flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={useGd}
                        onChange={(e) => setUseGd(e.target.checked)}
                        className="accent-[#B18BFF] h-4 w-4"
                      />
                      <span className="font-medium text-[#F5F3FF]">Batch Gradient Descent</span>
                    </span>
                    <span
                      className="h-0.5 w-6 border-t-2 border-dashed border-[#B18BFF]"
                      aria-hidden="true"
                    />
                  </label>
                </div>

                {/* Target + Feature Selector + Extended Diagnostic */}
                <div className="pt-1 border-t border-[#292642]/70 space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="w-full flex items-center justify-between text-xs text-[#A78BFA] hover:text-[#D6C7FF]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Columns ({features.length}f → {target || "—"}) &amp; Extended Diagnostic
                    </span>
                    <span className="font-mono text-[10px]">{showAdvanced ? "Hide" : "Edit"}</span>
                  </button>

                  {showAdvanced && selectedDataset && (
                    <div className="space-y-3 rounded-xl border border-[#292642] bg-[#070918] p-3 text-xs">
                      <label className="block space-y-1">
                        <span className="text-[#A5A6BE]">Target column (y, never scaled)</span>
                        <select
                          value={target}
                          onChange={(e) => handleTargetChange(e.target.value)}
                          className="w-full rounded-lg border border-[#292642] bg-[#0E1126] px-2.5 py-1.5 font-mono text-[#F5F3FF]"
                        >
                          {usableColumns.map((c) => (
                            <option key={c.name} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[#A5A6BE]">Features ({features.length})</span>
                          <button
                            type="button"
                            onClick={() =>
                              setFeatures(
                                usableColumns.map((c) => c.name).filter((n) => n !== target)
                              )
                            }
                            className="text-[11px] text-[#A78BFA] hover:underline"
                          >
                            Select all
                          </button>
                        </div>
                        <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                          {usableColumns
                            .filter((c) => c.name !== target)
                            .map((col) => (
                              <label
                                key={col.name}
                                className="flex items-center gap-2 rounded px-1.5 py-1 hover:bg-[#141833] cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={features.includes(col.name)}
                                  onChange={() => toggleFeature(col.name)}
                                  className="accent-[#8055F6]"
                                />
                                <span className="font-mono text-[#F5F3FF] truncate">{col.name}</span>
                                {col.constant && (
                                  <span className="ml-auto text-[10px] text-amber-300">const</span>
                                )}
                              </label>
                            ))}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#292642]/70 space-y-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={runExtended}
                            onChange={(e) => setRunExtended(e.target.checked)}
                            className="accent-[#8055F6]"
                          />
                          <span className="text-[#F5F3FF]">Run untimed extended GD diagnostic</span>
                        </label>
                        {runExtended && (
                          <input
                            type="number"
                            min={1000}
                            max={200000}
                            value={extendedUpdates}
                            onChange={(e) => setExtendedUpdates(Number(e.target.value))}
                            className="w-full rounded border border-[#292642] bg-[#0E1126] px-2.5 py-1 font-mono text-[#F5F3FF]"
                          />
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Compact Pre-run summary */}
                {selectedDataset && (
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#A5A6BE] px-1">
                    <span>
                      {nTrainEst.toLocaleString()} train / {nTestEst.toLocaleString()} test
                    </span>
                    <span>{selectedDataset.source_type}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={running || !selectedDataset}
                  className="neon-btn w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {running ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Running on Backend…
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 fill-current" /> Run Experiment
                    </>
                  )}
                </button>
              </form>

              {/* RIGHT WORKSPACE: MAIN CANVAS + 3 HORIZONTAL KPI GLASS CARDS (Concept 02) */}
              <div className="lg:col-span-8 space-y-4">
                {runError && (
                  <ErrorBanner
                    title="Experiment could not complete"
                    message={runError.message}
                    details={runError.details}
                  />
                )}

                {/* Result visualization */}
                {runRecord && mainChart ? (
                  <>
                    <div className="lab-panel-accent p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div>
                          <h2 className="text-sm font-semibold text-[#F5F3FF]">
                            {view3D ? "3D Fitted Planes (2 features)" : mainChart.title}
                          </h2>
                          <p className="text-xs text-[#A5A6BE]">{mainChart.subtitle}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {surface3D && (
                            <button
                              type="button"
                              onClick={() => setView3D((v) => !v)}
                              className="rounded-lg border border-[#292642] bg-[#0B0E20] px-2.5 py-1 text-xs text-[#D6C7FF] hover:border-[#8055F6]"
                            >
                              {view3D ? "Predicted vs. Actual" : "3D Planes"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate(`/results/${runRecord.run_id}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#8055F6]/50 bg-[#8055F6]/15 px-3 py-1 text-xs font-medium text-[#F5F3FF] hover:bg-[#8055F6]/25"
                          >
                            Full Run Report <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      {view3D && surface3D ? (
                        <PlotlyChart
                          data={surface3D}
                          height={390}
                          layout={{
                            margin: { l: 0, r: 0, t: 20, b: 0 },
                            scene: {
                              bgcolor: "#060714",
                              xaxis: { title: { text: runRecord.feature_columns[0] } },
                              yaxis: { title: { text: runRecord.feature_columns[1] } },
                              zaxis: { title: { text: runRecord.target_column } },
                            },
                          }}
                        />
                      ) : (
                        <PlotlyChart
                          data={mainChart.traces}
                          height={380}
                          layout={{
                            xaxis: { title: { text: mainChart.xLabel, font: { size: 11, color: "#A5A6BE" } } },
                            yaxis: { title: { text: mainChart.yLabel, font: { size: 11, color: "#A5A6BE" } } },
                          }}
                        />
                      )}
                    </div>

                    {/* CONCEPT 02: 3 Horizontal KPI Glass Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      <Link to={`/results/${runRecord.run_id}`} className="kpi-card p-4 block group">
                        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#A5A6BE]">
                          <span>Coefficient Error</span>
                          <ArrowRight className="h-3.5 w-3.5 text-[#A5A6BE] group-hover:text-[#A78BFA] transition-colors" />
                        </div>
                        <div className="mt-2.5 flex items-baseline justify-between gap-2 font-mono text-sm font-semibold tabular-nums">
                          <span className="text-[#7775FF]">
                            NE:{" "}
                            {neRes?.status === "stopped"
                              ? "Stopped"
                              : neRes?.coefficient_error_status === "not_uniquely_identifiable"
                                ? "N/A"
                                : fmtPercentFromRatio(neRes?.metrics?.relative_coefficient_error)}
                          </span>
                          <span className="text-[#B18BFF]">
                            GD:{" "}
                            {gdRes?.status === "stopped"
                              ? "Stopped"
                              : gdRes?.coefficient_error_status === "not_uniquely_identifiable"
                                ? "N/A"
                                : fmtPercentFromRatio(gdRes?.metrics?.relative_coefficient_error)}
                          </span>
                        </div>
                      </Link>

                      <Link to={`/results/${runRecord.run_id}`} className="kpi-card p-4 block group">
                        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#A5A6BE]">
                          <span>Test RMSE</span>
                          <ArrowRight className="h-3.5 w-3.5 text-[#A5A6BE] group-hover:text-[#A78BFA] transition-colors" />
                        </div>
                        <div className="mt-2.5 flex items-baseline justify-between gap-2 font-mono text-sm font-semibold tabular-nums">
                          <span className="text-[#7775FF]">
                            NE: {neRes?.status === "completed" ? fmtNum(neRes.metrics?.test_rmse, 5) : "Stopped"}
                          </span>
                          <span className="text-[#B18BFF]">
                            GD: {gdRes?.status === "completed" ? fmtNum(gdRes.metrics?.test_rmse, 5) : "Stopped"}
                          </span>
                        </div>
                      </Link>

                      <Link to={`/results/${runRecord.run_id}`} className="kpi-card p-4 block group">
                        <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#A5A6BE]">
                          <span>Median Runtime</span>
                          <ArrowRight className="h-3.5 w-3.5 text-[#A5A6BE] group-hover:text-[#A78BFA] transition-colors" />
                        </div>
                        <div className="mt-2.5 flex items-baseline justify-between gap-2 font-mono text-sm font-semibold tabular-nums">
                          <span className="text-[#7775FF]">
                            NE: {neRes ? fmtMs(neRes.timing.median_ms) : "—"}
                          </span>
                          <span className="text-[#B18BFF]">
                            GD: {gdRes ? fmtMs(gdRes.timing.median_ms) : "—"}
                          </span>
                        </div>
                      </Link>
                    </div>

                    {runRecord.interpretation?.different_coefficients_similar_predictions && (
                      <div className="rounded-xl border border-[#8055F6]/50 bg-[#8055F6]/12 px-4 py-3 text-xs text-[#F5F3FF]">
                        <strong>Central phenomenon observed:</strong> NE and GD coefficient vectors
                        differ by{" "}
                        <span className="font-mono font-semibold text-[#D6C7FF]">
                          {fmtPercentFromRatio(runRecord.interpretation.coefficient_gap_relative)}
                        </span>
                        , while held-out test predictions differ by only{" "}
                        <span className="font-mono font-semibold text-[#D6C7FF]">
                          {fmtNum(runRecord.interpretation.prediction_gap_rmse, 5)}
                        </span>{" "}
                        RMSE.
                      </div>
                    )}
                  </>
                ) : (
                  <div className="lab-panel-accent p-8 flex flex-col items-center justify-center text-center min-h-[430px] space-y-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#8055F6]/45 bg-[#8055F6]/15 text-[#A78BFA] shadow-[0_0_24px_-6px_rgba(128,85,246,0.8)]">
                      <FlaskConical className="h-6 w-6" />
                    </div>
                    <div className="max-w-md space-y-1.5">
                      <h3 className="text-base font-semibold text-[#F5F3FF]">
                        Ready to Execute Shared Comparison
                      </h3>
                      <p className="text-xs text-[#A5A6BE] leading-relaxed">
                        Tune parameters on the left dock and click{" "}
                        <strong className="text-[#F5F3FF]">Run Experiment</strong> to compute real
                        Normal Equations and Batch Gradient Descent metrics on the backend.
                      </p>
                    </div>
                    <InfoNote>
                      Quick synthetic presets to observe numerical behavior immediately:
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={quickGenBusy}
                          onClick={() => handleQuickSynthetic("near_dependent")}
                          className="rounded-md border border-[#8055F6]/50 bg-[#8055F6]/15 px-2.5 py-1 text-[11px] text-[#F5F3FF] hover:bg-[#8055F6]/25"
                        >
                          + Near-Dependent (ρ=0.999999)
                        </button>
                        <button
                          type="button"
                          disabled={quickGenBusy}
                          onClick={() => handleQuickSynthetic("large_offset")}
                          className="rounded-md border border-[#292642] bg-[#141833] px-2.5 py-1 text-[11px] text-[#D6C7FF] hover:border-[#8055F6]"
                        >
                          + Large Offset (1e6)
                        </button>
                      </div>
                    </InfoNote>
                  </div>
                )}

                {/* Truthful execution stage tracker */}
                {job && (
                  <div className="lab-panel p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono uppercase tracking-wider text-[#A78BFA]">
                        Backend Execution Stages ({job.status})
                      </span>
                      {runRecord && (
                        <span className="font-mono text-[11px] text-[#A5A6BE]">
                          κ(X) = {fmtNum(runRecord.conditioning.condition_X, 2)} ·{" "}
                          {runRecord.identifiability.unique ? "Unique" : "Nonunique"}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                      {job.stages.map((st) => (
                        <div
                          key={st.key}
                          className={`rounded-lg border px-3 py-2 text-xs ${
                            st.status === "running"
                              ? "border-[#8055F6] bg-[#8055F6]/15"
                              : st.status === "failed"
                                ? "border-rose-500/40 bg-rose-950/25"
                                : "border-[#292642] bg-[#070918]"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-medium text-[#F5F3FF]">
                            {st.status === "done" && (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            )}
                            {st.status === "running" && (
                              <Loader2 className="h-3.5 w-3.5 text-[#A78BFA] animate-spin shrink-0" />
                            )}
                            {st.status === "failed" && (
                              <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                            )}
                            {(st.status === "pending" || st.status === "skipped") && (
                              <Circle className="h-3.5 w-3.5 text-[#A5A6BE]/40 shrink-0" />
                            )}
                            <span className="truncate">{st.label}</span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] font-mono text-[#A5A6BE]">
                            <span className="truncate">{st.detail ?? st.status}</span>
                            {st.duration_ms !== null && (
                              <span className="shrink-0">{fmtMs(st.duration_ms)}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
