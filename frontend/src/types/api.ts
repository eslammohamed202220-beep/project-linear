export type ScalingMode = "raw" | "standardized";
export type AlgorithmKey = "normal_equations" | "gradient_descent";
export type SourceType = "synthetic" | "upload" | "public" | "historical";

export interface ApiErrorBody {
  error?: {
    message: string;
    details?: string[];
  };
}

export interface EnvironmentInfo {
  python: string;
  numpy: string;
  platform: string;
  processor: string;
  blas_threads: number;
  app_version: string;
}

export interface HealthResponse {
  status: string;
  version: string;
  environment: EnvironmentInfo;
}

export interface ColumnProfile {
  name: string;
  numeric: number;
  missing: number;
  non_numeric: number;
  non_finite: number;
  constant: boolean;
  min: number | null;
  max: number | null;
  mean: number | null;
  std: number | null;
  usable: boolean;
  examples_non_numeric: string[];
}

export interface DatasetMetadata {
  id: string;
  name: string;
  source_type: SourceType;
  label?: string;
  created_at: string;
  rows: number;
  columns: ColumnProfile[];
  delimiter: string;
  default_target: string | null;
  default_features: string[];
  warnings: string[];
  sha256?: string;
  bytes?: number;
  generation?: {
    generator: string;
    numpy_version: string;
    parameters: SyntheticRequest;
    generating_coefficients: number[];
    formula: string;
    scale_offset_applied_to: string;
    note: string;
  };
  provenance?: {
    url: string;
    member: string;
    archive_sha256: string;
    member_sha256: string;
    retrieved_at: string;
    citation: string;
    doi: string;
    notes: string;
  };
}

export interface PublicCatalogEntry {
  key: string;
  title: string;
  citation: string;
  doi: string;
  url: string;
  member: string;
  default_target: string;
  default_features: string[];
  notes: string;
  installed: boolean;
  dataset_id: string | null;
}

export interface HistoricalArchiveStatus {
  available: boolean;
  status: "verified" | "not_installed";
  message: string;
  problems: string[];
  labels: string[];
  verified_files: Array<{ label: string; filename: string; rows?: number; columns?: number }>;
  csv_files_found: string[];
}

export interface DatasetsResponse {
  datasets: DatasetMetadata[];
  public_catalog: PublicCatalogEntry[];
  historical: HistoricalArchiveStatus;
}

export interface DatasetPreviewResponse {
  dataset: DatasetMetadata;
  header: string[];
  rows: string[][];
  total_rows: number;
}

export interface SyntheticRequest {
  name?: string;
  n_rows: number;
  n_features: number;
  rho: number;
  noise_sd: number;
  scale: number;
  offset: number;
  seed: number;
}

export interface VerifySyntheticResponse {
  dataset_id: string;
  stored_sha256: string;
  regenerated_sha256: string;
  identical: boolean;
}

export interface ExperimentRequest {
  dataset_id: string;
  feature_columns: string[];
  target_column: string;
  scaling: ScalingMode;
  train_ratio: number;
  seed: number;
  learning_rate: number;
  updates: number;
  algorithms: AlgorithmKey[];
  timing_repeats: number;
  extended_updates: number | null;
}

export interface JobStage {
  key: string;
  label: string;
  status: "pending" | "running" | "done" | "failed" | "skipped";
  detail: string | null;
  started_at: string | null;
  duration_ms: number | null;
}

export interface JobState {
  job_id: string;
  status: "queued" | "running" | "completed" | "failed";
  run_id: string | null;
  error: { message: string; details: string[] } | null;
  stages: JobStage[];
  record?: ExperimentRecord;
}

export interface TimingMetrics {
  median_ms: number;
  min_ms: number;
  max_ms: number;
  samples_ms: number[];
  repeats: number;
  extra_traced_peak_mib: number;
  timed_call_failed: boolean;
}

export interface RegressionMetrics {
  train_mse: number;
  gradient_norm: number;
  test_mse: number;
  test_rmse: number;
  test_mae: number;
  test_r2: number | null;
  relative_coefficient_error: number | null;
  prediction_difference_rmse: number;
}

export interface MethodResult {
  status: "completed" | "stopped";
  reason: string | null;
  warnings: string[];
  timing: TimingMetrics;
  coefficients: number[] | null;
  coefficients_raw_units: number[] | null;
  metrics: RegressionMetrics | null;
  coefficient_error_status: "scored" | "not_uniquely_identifiable" | "reference_norm_zero" | "not_available";
  predictions_test?: number[];
  diagnostics?: {
    pivot_tolerance: number;
    pivots: number[];
    row_swaps: number;
  };
  updates?: number;
  learning_rate?: number;
  loss_history?: { iterations: number[]; loss: number[] };
  history_length?: number;
  snapshots?: Array<{ iteration: number; intercept: number; weights: number[] }>;
  convergence?: {
    final_loss: number;
    loss_at_90pct: number;
    relative_loss_change_last_10pct: number | null;
    note: string;
  };
  extended?: {
    status: "completed" | "stopped";
    updates: number;
    reason?: string | null;
    label: string;
    coefficients?: number[];
    metrics?: RegressionMetrics;
    loss_history?: { iterations: number[]; loss: number[] };
  };
}

export interface ExperimentRecord {
  run_id: string;
  label: string;
  mode: string;
  created_at: string;
  dataset: {
    id: string;
    name: string;
    source_type: SourceType;
    label?: string;
    sha256?: string;
    rows: number;
  };
  feature_columns: string[];
  target_column: string;
  config: {
    scaling: ScalingMode;
    train_ratio: number;
    seed: number;
    learning_rate: number;
    updates: number;
    algorithms: AlgorithmKey[];
    timing_repeats: number;
    extended_updates: number | null;
    split_method: string;
  };
  split: {
    n_train: number;
    n_test: number;
    train_indices: number[];
    test_indices: number[];
  };
  preprocessing: {
    mode: ScalingMode;
    means: number[];
    stds: number[];
    warnings: string[];
    fitted_on: string;
  };
  identifiability: {
    unique: boolean;
    reasons: string[];
    numerical_rank: number;
    coefficients: number;
  };
  conditioning: {
    condition_X: number | null;
    condition_XTX: number | null;
  };
  coefficient_names: string[];
  coordinate_system: ScalingMode;
  reference: {
    kind: string;
    unique: boolean;
    precision_check_passed: boolean | null;
    coefficients: number[];
    coefficients_raw_units: number[];
    train_mse: number;
    test_rmse: number;
    note: string;
  };
  baseline_rmse: number;
  methods: Partial<Record<AlgorithmKey, MethodResult>>;
  interpretation: {
    coefficient_gap_relative: number;
    prediction_gap_rmse: number;
    prediction_gap_relative_to_ne_rmse: number;
    different_coefficients_similar_predictions: boolean;
    rule: string;
  } | null;
  y_test: number[];
  charts: {
    sampled: boolean;
    test: {
      row_index: number[];
      features_raw: number[][] | null;
      actual: number[];
      reference: number[];
    };
    train: {
      row_index: number[];
      features_raw: number[][] | null;
      actual: number[];
    };
    predictions: Partial<Record<AlgorithmKey, { test: number[]; train: number[] }>>;
  };
  environment: EnvironmentInfo;
}

export interface RunMethodSummary {
  status: "completed" | "stopped";
  coefficient_error_status: string;
  relative_coefficient_error: number | null;
  test_rmse: number | null;
  train_mse: number | null;
  test_r2: number | null;
  median_ms: number;
  extra_traced_peak_mib: number;
}

export interface RunSummary {
  run_id: string;
  label: string;
  created_at: string;
  dataset_id: string;
  dataset_name: string;
  source_type: SourceType;
  rows: number;
  features: number;
  scaling: ScalingMode;
  updates: number;
  learning_rate: number;
  seed: number;
  unique: boolean;
  normal_equations: RunMethodSummary | null;
  gradient_descent: RunMethodSummary | null;
}

export interface BenchmarkAppendixRow {
  file: string;
  mode: ScalingMode;
  ne_error_pct: number | null;
  gd_error_pct: number | null;
  ne_rmse: number | null;
  gd_rmse: number | null;
}

export interface BenchmarkResponse {
  label: string;
  source: { title: string; date: string };
  runs_described: number;
  files_described: number;
  appendix_a: BenchmarkAppendixRow[];
  table_1: Array<{
    case: string;
    ne_error_pct: number | string;
    gd_error_pct: number;
    ne_rmse: number;
    gd_rmse: number;
  }>;
  performance: {
    environment: string;
    rows: Array<{
      case: string;
      ne_ms: number;
      gd_ms: number;
      ne_mib: number;
      gd_mib: number;
    }>;
  };
  convergence_50000: Array<{
    case: string;
    gd_error_pct_5000: number;
    gd_error_pct_50000: number | null;
    note?: string;
  }>;
  findings: Array<{ title: string; body: string }>;
  rank_deficient_notes: string[];
}

export interface OverviewDemoResponse {
  label: string;
  x: number[];
  y: number[];
  train_indices: number[];
  normal_equations_raw_units: [number, number];
  gradient_descent_raw_units: [number, number];
  gradient_descent_updates: number;
}

export interface EliminationStep {
  stage: "augmented" | "pivot" | "swap" | "eliminate" | "back_substitution";
  column?: number | null;
  pivot_row?: number;
  pivot_value?: number;
  rows?: [number, number];
  row?: number;
  value?: number;
  matrix?: number[][];
  theta?: number[];
}

export interface EliminationTraceResponse {
  status: "completed" | "stopped";
  reason?: string;
  theta: number[] | null;
  trace: EliminationStep[];
  warnings: string[];
  XTX: number[][];
  XTy: number[];
}

export interface GradientTraceResponse {
  status: "completed" | "stopped";
  reason: string | null;
  theta: number[] | null;
  loss: number[];
  snapshots: Array<{ iteration: number; intercept: number; weights: number[] }>;
  normal_equations_theta: number[] | null;
  learning_rate: number;
  updates: number;
}

export interface DependenceRow {
  rho: number;
  one_minus_rho: number;
  unique: boolean;
  condition_X: number | null;
  reference_kind: string;
  normal_equations: {
    status: "completed" | "stopped";
    reason?: string;
    relative_coefficient_error: number | null;
    test_rmse: number | null;
  };
  gradient_descent: {
    status: "completed" | "stopped";
    reason?: string;
    relative_coefficient_error: number | null;
    test_rmse: number | null;
  };
}

export interface DependenceAnalysisResponse {
  label: string;
  parameters: {
    n_rows: number;
    noise_sd: number;
    seed: number;
    scaling: ScalingMode;
    learning_rate: number;
    updates: number;
    split_seed: number;
  };
  rows: DependenceRow[];
}
