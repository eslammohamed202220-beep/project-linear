import type {
  ApiErrorBody,
  BenchmarkResponse,
  DatasetMetadata,
  DatasetPreviewResponse,
  DatasetsResponse,
  DependenceAnalysisResponse,
  EliminationTraceResponse,
  ExperimentRecord,
  ExperimentRequest,
  GradientTraceResponse,
  HealthResponse,
  HistoricalArchiveStatus,
  JobState,
  OverviewDemoResponse,
  RunSummary,
  ScalingMode,
  SyntheticRequest,
  VerifySyntheticResponse,
} from "../types/api";

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? "";

export class ApiError extends Error {
  status: number;
  details: string[];

  constructor(status: number, message: string, details: string[] = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    const body = parsed as ApiErrorBody | null;
    throw new ApiError(
      res.status,
      body?.error?.message ?? `Request failed (${res.status})`,
      body?.error?.details ?? []
    );
  }
  return parsed as T;
}

export const api = {
  health: () => request<HealthResponse>("/api/health"),

  getOverviewDemo: () => request<OverviewDemoResponse>("/api/overview/demo"),

  listDatasets: () => request<DatasetsResponse>("/api/datasets"),

  previewDataset: (id: string, limit = 50) =>
    request<DatasetPreviewResponse>(`/api/datasets/${encodeURIComponent(id)}/preview?limit=${limit}`),

  uploadCsv: (file: File, name?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (name && name.trim()) form.append("name", name.trim());
    return request<DatasetMetadata>("/api/datasets/upload", { method: "POST", body: form });
  },

  createSynthetic: (body: SyntheticRequest) =>
    request<DatasetMetadata>("/api/datasets/synthetic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  verifySynthetic: (id: string) =>
    request<VerifySyntheticResponse>(`/api/datasets/${encodeURIComponent(id)}/verify`, {
      method: "POST",
    }),

  importPublic: (key: string) =>
    request<DatasetMetadata>(`/api/datasets/public/${encodeURIComponent(key)}/import`, {
      method: "POST",
    }),

  deleteDataset: (id: string) =>
    request<void>(`/api/datasets/${encodeURIComponent(id)}`, { method: "DELETE" }),

  submitExperiment: (body: ExperimentRequest) =>
    request<JobState>("/api/experiments/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),

  getJob: (jobId: string) =>
    request<JobState>(`/api/experiments/jobs/${encodeURIComponent(jobId)}`),

  listExperiments: () => request<{ runs: RunSummary[] }>("/api/experiments"),

  getExperiment: (runId: string) =>
    request<ExperimentRecord>(`/api/experiments/${encodeURIComponent(runId)}`),

  deleteExperiment: (runId: string) =>
    request<void>(`/api/experiments/${encodeURIComponent(runId)}`, { method: "DELETE" }),

  predictionsCsvUrl: (runId: string) =>
    `${API_BASE}/api/experiments/${encodeURIComponent(runId)}/predictions.csv`,

  getBenchmark: () => request<BenchmarkResponse>("/api/results/benchmark"),

  compareResults: (params?: { dataset_id?: string; scaling?: ScalingMode }) => {
    const q = new URLSearchParams();
    if (params?.dataset_id) q.set("dataset_id", params.dataset_id);
    if (params?.scaling) q.set("scaling", params.scaling);
    const qs = q.toString();
    return request<{ label: string; runs: RunSummary[] }>(`/api/results/compare${qs ? `?${qs}` : ""}`);
  },

  historicalStatus: () => request<HistoricalArchiveStatus>("/api/historical/status"),

  teachElimination: (points: Array<{ x: number; y: number }>) =>
    request<EliminationTraceResponse>("/api/teach/elimination", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ points }),
    }),

  teachGradientDescent: (points: Array<{ x: number; y: number }>, learning_rate: number, updates: number) =>
    request<GradientTraceResponse>("/api/teach/gradient-descent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ points, learning_rate, updates }),
    }),

  runDependenceAnalysis: (body: {
    rhos: number[];
    n_rows: number;
    noise_sd: number;
    seed: number;
    scaling: ScalingMode;
    learning_rate: number;
    updates: number;
  }) =>
    request<DependenceAnalysisResponse>("/api/analysis/dependence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
};
