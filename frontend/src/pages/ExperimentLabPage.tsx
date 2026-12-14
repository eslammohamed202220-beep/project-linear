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
  StatusPill,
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
    const defFeatures =
      ds.default_features.filter((f) => usable.includes(f) && f !== defTarget);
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

  // Main lab chart based on real dimensionality of the completed run
  const mainChart = useMemo(() => {
    if (!runRecord) return null;
    const p = runRecord.feature_columns.length;
    const ne = runRecord.methods.normal_equations;
    const gd = runRecord.methods.gradient_descent;

    // 1 feature: true 2D regression scatter + both lines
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
          name: "Training rows",
          x: tx,
          y: ty,
          marker: { color: DATA_TRAIN_COLOR, size: 5.5 },
        },
        {
          type: "scatter",
          mode: "markers",
          name: "Test rows",
          x: tex,
          y: tey,
          marker: { color: DATA_TEST_COLOR, size: 6.5, line: { color: "#8055F6", width: 1 } },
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
          line: { color: NE_COLOR, width: 2.6, dash: "solid" },
        });
      }
      if (gd?.status === "completed" && gd.coefficients_raw_units) {
        const [b, w] = gd.coefficients_raw_units;
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Gradient Descent",
          x: lineX,
          y: lineX.map((v) => b + w * v),
          line: { color: GD_COLOR, width: 2.4, dash: "dash" },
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

    // 2+ features: predicted vs actual on train and test rows (honest high-D view; never pretends p>=2 is a 1D line)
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
      line: { color: "rgba(165,166,190,0.45)", width: 1.5, dash: "dot" },
    });

    const nePreds = runRecord.charts.predictions.normal_equations;
    if (nePreds) {
      traces.push({
        type: "scatter",
        mode: "markers",
        name: "NE (train)",
        x: actualTrain,
        y: nePreds.train,
        marker: { color: "rgba(119,117,255,0.28)", size: 5, symbol: "circle" },
      });
      traces.push({
        type: "scatter",
        mode: "markers",
        name: "NE (test)",
        x: actualTest,
        y: nePreds.test,
        marker: { color: NE_COLOR, size: 7, symbol: "circle", line: { color: "#080A18", width: 0.7 } },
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
        marker: { color: GD_COLOR, size: 7, symbol: "diamond-open", line: { color: GD_COLOR, width: 1.6 } },
      });
    }

    return {
      title: `Predicted vs. Actual (${p} features)`,
      subtitle:
        p === 2
          ? "Two-feature model: comparing test and training predictions against actual targets (switch to 3D surface below if desired)."
          : "High-dimensional model: predicted vs. actual targets on the shared train/test split.",
      traces,
      xLabel: `Actual ${runRecord.target_column}`,
      yLabel: `Predicted ${runRecord.target_column}`,
    };
  }, [runRecord]);

  // Optional 3D surface view for exactly 2 features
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
        opacity: 0.32,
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

  return (
    <div className="space-y-6">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#292642] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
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

        <div className="inline-flex rounded-lg border border-[#292642] bg-[#101329] p-1 self-start">
          <button
            type="button"
            onClick={() => setLabMode("new")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              labMode === "new"
                ? "bg-[#8055F6] text-white"
                : "text-[#A5A6BE] hover:text-[#F5F3FF]"
            }`}
          >
            Mode B · New Experiment
          </button>
          <button
            type="button"
            onClick={() => setLabMode("reproduce")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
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
            {historical?.message ??
              "Checking original archive status..."}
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

      {/* MODE B: NEW EXPERIMENT */}
      {labMode === "new" && (
        <>
          {loadError && <ErrorBanner message={loadError} onRetry={() => loadDatasets()} />}

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <SkeletonBlock className="lg:col-span-4 h-[520px]" />
              <SkeletonBlock className="lg:col-span-8 h-[520px]" />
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
                    onClick={() => handleQuickSynthetic("ordinary")}
                    className="neon-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {quickGenBusy ? "Creating..." : "Create Ordinary Synthetic (N=1,000)"}
                  </button>
                  <button
                    type="button"
                    disabled={quickGenBusy}
                    onClick={() => handleQuickSynthetic("near_dependent")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#8055F6]/50 bg-[#8055F6]/15 px-4 py-2 text-xs font-medium text-[#F5F3FF]"
                  >
                    Create Near-Dependent (ρ=0.999999)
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
              {/* LEFT PANEL: CONTROLS */}
              <form
                onSubmit={handleRun}
                className="lg:col-span-4 lab-panel p-5 space-y-5"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#F5F3FF] flex items-center gap-2">
                    <FlaskConical className="h-4 w-4 text-[#A78BFA]" />
                    Experiment Configuration
                  </h2>
                  <Badge tone="purple">New Experiment</Badge>
                </div>

                {/* Dataset selection */}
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
                    className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 text-[#F5F3FF]"
                  >
                    {datasets.map((ds) => (
                      <option key={ds.id} value={ds.id}>
                        {ds.name} ({ds.rows.toLocaleString()} rows · {ds.source_type})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Target + Features */}
                {selectedDataset && (
                  <div className="space-y-3 text-xs">
                    <label className="block space-y-1">
                      <span className="text-[#A5A6BE]">Target column (y, never scaled)</span>
                      <select
                        value={target}
                        onChange={(e) => handleTargetChange(e.target.value)}
                        className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 font-mono text-[#F5F3FF]"
                      >
                        {usableColumns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[#A5A6BE]">
                          Feature columns ({features.length} selected)
                        </span>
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
                      <div className="max-h-36 overflow-y-auto rounded-lg border border-[#292642] bg-[#080A18] p-2 space-y-1">
                        {usableColumns
                          .filter((c) => c.name !== target)
                          .map((col) => (
                            <label
                              key={col.name}
                              className="flex items-center gap-2 rounded px-2 py-1 hover:bg-[#141833] cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={features.includes(col.name)}
                                onChange={() => toggleFeature(col.name)}
                                className="accent-[#8055F6]"
                              />
                              <span className="font-mono text-[#F5F3FF] truncate">{col.name}</span>
                              {col.constant && (
                                <span className="ml-auto text-[10px] text-amber-300">constant</span>
                              )}
                            </label>
                          ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Feature scaling toggle */}
                <div className="space-y-1.5 text-xs">
                  <span className="text-[#A5A6BE]">Feature scaling (fit on training only)</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(["raw", "standardized"] as ScalingMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setScaling(m)}
                        className={`rounded-lg border py-2 font-medium capitalize transition-colors ${
                          scaling === m
                            ? "border-[#8055F6] bg-[#8055F6]/25 text-[#F5F3FF]"
                            : "border-[#292642] bg-[#080A18] text-[#A5A6BE] hover:text-[#F5F3FF]"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Algorithms */}
                <div className="space-y-1.5 text-xs">
                  <span className="text-[#A5A6BE]">Algorithms</span>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useNe}
                        onChange={(e) => setUseNe(e.target.checked)}
                        className="accent-[#7775FF]"
                      />
                      <span className="text-[#C6C5FF]">Normal Eq.</span>
                    </label>
                    <label className="flex items-center gap-2 rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useGd}
                        onChange={(e) => setUseGd(e.target.checked)}
                        className="accent-[#B18BFF]"
                      />
                      <span className="text-[#E5D6FF]">Batch GD</span>
                    </label>
                  </div>
                </div>

                {/* Core hyperparameters */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-[#A5A6BE]">GD Updates</span>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={updates}
                      onChange={(e) => setUpdates(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-2.5 py-1.5 font-mono text-[#F5F3FF]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A5A6BE]">Learning rate α</span>
                    <input
                      type="number"
                      step="any"
                      min={1e-8}
                      max={10}
                      value={learningRate}
                      onChange={(e) => setLearningRate(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-2.5 py-1.5 font-mono text-[#F5F3FF]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A5A6BE]">Train split ({Math.round(trainRatio * 100)}%)</span>
                    <input
                      type="number"
                      step={0.05}
                      min={0.1}
                      max={0.9}
                      value={trainRatio}
                      onChange={(e) => setTrainRatio(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-2.5 py-1.5 font-mono text-[#F5F3FF]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#A5A6BE]">Split seed</span>
                    <input
                      type="number"
                      min={0}
                      value={seed}
                      onChange={(e) => setSeed(Number(e.target.value))}
                      className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-2.5 py-1.5 font-mono text-[#F5F3FF]"
                    />
                  </label>
                </div>

                {/* Advanced options */}
                <div className="pt-1 border-t border-[#292642]/70">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs text-[#A78BFA] hover:underline"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {showAdvanced ? "Hide extended diagnostic options" : "Extended convergence diagnostic"}
                  </button>
                  {showAdvanced && (
                    <div className="mt-3 space-y-2 rounded-lg border border-[#292642] bg-[#080A18] p-3 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={runExtended}
                          onChange={(e) => setRunExtended(e.target.checked)}
                          className="accent-[#8055F6]"
                        />
                        <span className="text-[#F5F3FF]">
                          Also run untimed extended GD diagnostic
                        </span>
                      </label>
                      {runExtended && (
                        <label className="block space-y-1">
                          <span className="text-[#A5A6BE]">Extended updates (separate from benchmark)</span>
                          <input
                            type="number"
                            min={1000}
                            max={200000}
                            value={extendedUpdates}
                            onChange={(e) => setExtendedUpdates(Number(e.target.value))}
                            className="w-full rounded border border-[#292642] bg-[#101329] px-2.5 py-1.5 font-mono text-[#F5F3FF]"
                          />
                        </label>
                      )}
                    </div>
                  )}
                </div>

                {/* Pre-run summary */}
                {selectedDataset && (
                  <div className="rounded-lg border border-[#292642] bg-[#0B0E20] p-3 text-[11px] font-mono space-y-1 text-[#A5A6BE]">
                    <p className="text-[#D6C7FF] font-sans font-medium text-xs mb-1">
                      Pre-run summary
                    </p>
                    <div className="flex justify-between">
                      <span>Source</span>
                      <span className="text-[#F5F3FF]">{selectedDataset.source_type}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Rows (train / test)</span>
                      <span className="text-[#F5F3FF] tabular-nums">
                        {selectedDataset.rows.toLocaleString()} ({nTrainEst.toLocaleString()} /{" "}
                        {nTestEst.toLocaleString()})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Features / Scaling</span>
                      <span className="text-[#F5F3FF]">
                        {features.length} · {scaling}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Split / GD budget</span>
                      <span className="text-[#F5F3FF]">
                        seed {seed} · α={learningRate} · {updates.toLocaleString()}
                      </span>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={running || !selectedDataset}
                  className="neon-btn w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {running ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Running on Backend…
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" /> Run Experiment
                    </>
                  )}
                </button>
              </form>

              {/* RIGHT PANEL: EXECUTION STAGES & MAIN VISUALIZATION */}
              <div className="lg:col-span-8 space-y-5">
                {runError && (
                  <ErrorBanner
                    title="Experiment could not complete"
                    message={runError.message}
                    details={runError.details}
                  />
                )}

                {/* Truthful execution stage list */}
                {job && (
                  <div className="lab-panel p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-mono uppercase tracking-wider text-[#A78BFA]">
                        Backend Execution Stages ({job.status})
                      </h3>
                      {runRecord && (
                        <button
                          type="button"
                          onClick={() => navigate(`/results/${runRecord.run_id}`)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#8055F6]/50 bg-[#8055F6]/20 px-3 py-1 text-xs font-medium text-[#F5F3FF] hover:bg-[#8055F6]/30"
                        >
                          Open Full Run Results <ExternalLink className="h-3 w-3" />
                        </button>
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
                                : "border-[#292642] bg-[#0B0E20]"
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

                {/* Result visualization */}
                {runRecord && mainChart ? (
                  <div className="space-y-4">
                    {/* Quick comparison cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {(["normal_equations", "gradient_descent"] as AlgorithmKey[]).map((key) => {
                        const m = runRecord.methods[key];
                        if (!m) return null;
                        const label =
                          key === "normal_equations" ? "Normal Equations" : "Batch Gradient Descent";
                        return (
                          <div key={key} className="lab-panel p-4 space-y-2.5">
                            <div className="flex items-center justify-between">
                              <span
                                className={`text-sm font-semibold ${
                                  key === "normal_equations" ? "text-[#C6C5FF]" : "text-[#E5D6FF]"
                                }`}
                              >
                                {label}
                              </span>
                              <StatusPill status={m.status} />
                            </div>
                            {m.status === "stopped" ? (
                              <p className="text-xs text-rose-200">{m.reason}</p>
                            ) : (
                              <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                                <div>
                                  <span className="block text-[10px] text-[#A5A6BE]">Coeff. Error</span>
                                  <span className="text-[#F5F3FF] font-semibold">
                                    {m.coefficient_error_status === "not_uniquely_identifiable"
                                      ? "Nonunique"
                                      : fmtPercentFromRatio(m.metrics?.relative_coefficient_error)}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[10px] text-[#A5A6BE]">Test RMSE</span>
                                  <span className="text-[#F5F3FF] font-semibold">
                                    {fmtNum(m.metrics?.test_rmse, 5)}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[10px] text-[#A5A6BE]">Median Time</span>
                                  <span className="text-[#F5F3FF] font-semibold">
                                    {fmtMs(m.timing.median_ms)}
                                  </span>
                                </div>
                              </div>
                            )}
                            {m.warnings.length > 0 && (
                              <p className="text-[11px] text-amber-200">⚠ {m.warnings[0]}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {runRecord.interpretation?.different_coefficients_similar_predictions && (
                      <div className="rounded-xl border border-[#8055F6]/50 bg-[#8055F6]/15 px-4 py-3 text-xs text-[#F5F3FF]">
                        <strong>Central phenomenon observed in this run:</strong> NE and GD
                        coefficient vectors differ by{" "}
                        <span className="font-mono font-semibold text-[#D6C7FF]">
                          {fmtPercentFromRatio(runRecord.interpretation.coefficient_gap_relative)}
                        </span>
                        , while their test predictions differ by only{" "}
                        <span className="font-mono font-semibold text-[#D6C7FF]">
                          {fmtNum(runRecord.interpretation.prediction_gap_rmse, 5)}
                        </span>{" "}
                        RMSE.
                      </div>
                    )}

                    <div className="lab-panel-accent p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div>
                          <h3 className="text-sm font-semibold text-[#F5F3FF]">
                            {view3D ? "3D Fitted Planes (2 features)" : mainChart.title}
                          </h3>
                          <p className="text-xs text-[#A5A6BE]">{mainChart.subtitle}</p>
                        </div>
                        {surface3D && (
                          <button
                            type="button"
                            onClick={() => setView3D((v) => !v)}
                            className="rounded-md border border-[#292642] bg-[#101329] px-2.5 py-1 text-xs text-[#D6C7FF] hover:border-[#8055F6]"
                          >
                            {view3D ? "Show Predicted vs. Actual" : "Show 3D Fitted Surfaces"}
                          </button>
                        )}
                      </div>

                      {view3D && surface3D ? (
                        <PlotlyChart
                          data={surface3D}
                          height={400}
                          layout={{
                            margin: { l: 0, r: 0, t: 20, b: 0 },
                            scene: {
                              bgcolor: "#080A18",
                              xaxis: { title: { text: runRecord.feature_columns[0] } },
                              yaxis: { title: { text: runRecord.feature_columns[1] } },
                              zaxis: { title: { text: runRecord.target_column } },
                            },
                          }}
                        />
                      ) : (
                        <PlotlyChart
                          data={mainChart.traces}
                          height={390}
                          layout={{
                            xaxis: { title: { text: mainChart.xLabel, font: { size: 11, color: "#A5A6BE" } } },
                            yaxis: { title: { text: mainChart.yLabel, font: { size: 11, color: "#A5A6BE" } } },
                          }}
                        />
                      )}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-[11px] text-[#A5A6BE]">
                          Run ID: {runRecord.run_id} · κ(X) ={" "}
                          {fmtNum(runRecord.conditioning.condition_X, 2)} ·{" "}
                          {runRecord.identifiability.unique ? "Unique solution" : "Nonunique system"}
                        </span>
                        <Link
                          to={`/results/${runRecord.run_id}`}
                          className="inline-flex items-center gap-1 text-[#A78BFA] font-medium hover:underline"
                        >
                          Inspect Coefficients, Loss Curve &amp; Residuals{" "}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="lab-panel p-8 flex flex-col items-center justify-center text-center min-h-[420px] space-y-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#8055F6]/40 bg-[#8055F6]/15 text-[#A78BFA]">
                      <FlaskConical className="h-6 w-6" />
                    </div>
                    <div className="max-w-md space-y-1.5">
                      <h3 className="text-base font-semibold text-[#F5F3FF]">
                        Ready to Execute Shared Comparison
                      </h3>
                      <p className="text-xs text-[#A5A6BE] leading-relaxed">
                        Configure the dataset, columns, scaling, and hyperparameters on the left,
                        then click <strong className="text-[#F5F3FF]">Run Experiment</strong>. Real
                        backend stages, timings, metrics, and interactive charts will appear here.
                      </p>
                    </div>
                    <InfoNote>
                      Want to test the central research finding immediately? Create a near-dependent
                      dataset (ρ = 0.999999) or large-offset dataset below:
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={quickGenBusy}
                          onClick={() => handleQuickSynthetic("near_dependent")}
                          className="rounded border border-[#8055F6]/50 bg-[#8055F6]/15 px-2.5 py-1 text-[11px] text-[#F5F3FF] hover:bg-[#8055F6]/25"
                        >
                          + Near-Dependent (ρ=0.999999)
                        </button>
                        <button
                          type="button"
                          disabled={quickGenBusy}
                          onClick={() => handleQuickSynthetic("large_offset")}
                          className="rounded border border-[#292642] bg-[#141833] px-2.5 py-1 text-[11px] text-[#D6C7FF] hover:border-[#8055F6]"
                        >
                          + Large Offset (1e6)
                        </button>
                      </div>
                    </InfoNote>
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
