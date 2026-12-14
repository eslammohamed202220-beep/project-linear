import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Eye,
  FlaskConical,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MathBlock } from "../components/MathBlock";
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
  DatasetMetadata,
  DatasetPreviewResponse,
  DatasetsResponse,
  SyntheticRequest,
  VerifySyntheticResponse,
} from "../types/api";
import { fmtDate, fmtNum } from "../utils/format";

type TabKey = "library" | "synthetic" | "upload" | "public" | "historical";

const SYNTHETIC_PRESETS: Array<{ label: string; desc: string; params: SyntheticRequest }> = [
  {
    label: "Ordinary (ρ = 0)",
    desc: "Well-conditioned 2-feature baseline",
    params: { name: "Synthetic Ordinary", n_rows: 1000, n_features: 2, rho: 0, noise_sd: 0.5, scale: 1, offset: 0, seed: 42 },
  },
  {
    label: "Near-dependent (ρ = 0.999999)",
    desc: "Tests large coefficient error with tiny RMSE gap",
    params: { name: "Synthetic Near-Dependent", n_rows: 1000, n_features: 2, rho: 0.999999, noise_sd: 0.5, scale: 1, offset: 0, seed: 42 },
  },
  {
    label: "Large Offset (offset = 1e6)",
    desc: "Exposes raw numerical failure vs. standardization",
    params: { name: "Synthetic Large Offset", n_rows: 1000, n_features: 2, rho: 0, noise_sd: 0.5, scale: 1, offset: 1e6, seed: 42 },
  },
  {
    label: "Exact Duplicate (ρ = 1.0)",
    desc: "Rank-deficient: NE zero pivot, nonunique GD",
    params: { name: "Synthetic Exact Duplicate", n_rows: 500, n_features: 2, rho: 1, noise_sd: 0.5, scale: 1, offset: 0, seed: 42 },
  },
  {
    label: "Underdetermined (20 rows, 30 features)",
    desc: "More coefficients than training observations",
    params: { name: "Synthetic Underdetermined", n_rows: 20, n_features: 30, rho: 0, noise_sd: 0.5, scale: 1, offset: 0, seed: 42 },
  },
];

export function DatasetsPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabKey>("library");
  const [data, setData] = useState<DatasetsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; details?: string[] } | null>(null);

  // Preview state
  const [preview, setPreview] = useState<DatasetPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifySyntheticResponse | null>(null);

  // Synthetic form state
  const [synForm, setSynForm] = useState<SyntheticRequest>(SYNTHETIC_PRESETS[0].params);
  const [synBusy, setSynBusy] = useState(false);

  // Upload state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadName, setUploadName] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);

  // Public import state
  const [importingKey, setImportingKey] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    api
      .listDatasets()
      .then(setData)
      .catch((e: Error) =>
        setError({
          message: e.message,
          details: e instanceof ApiError ? e.details : undefined,
        })
      )
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const openPreview = (id: string) => {
    setPreviewLoading(true);
    setVerifyResult(null);
    setError(null);
    api
      .previewDataset(id, 40)
      .then(setPreview)
      .catch((e: Error) => setError({ message: e.message }))
      .finally(() => setPreviewLoading(false));
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSynBusy(true);
    setError(null);
    setActionMsg(null);
    try {
      const created = await api.createSynthetic(synForm);
      setActionMsg(`Generated "${created.name}" (${created.rows.toLocaleString()} rows, seed ${synForm.seed}).`);
      load();
      openPreview(created.id);
      setTab("library");
    } catch (err) {
      const e2 = err as ApiError;
      setError({ message: e2.message, details: e2.details });
    } finally {
      setSynBusy(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    setUploadBusy(true);
    setError(null);
    setActionMsg(null);
    try {
      const created = await api.uploadCsv(uploadFile, uploadName);
      setActionMsg(`Uploaded "${created.name}" (${created.rows.toLocaleString()} rows).`);
      setUploadFile(null);
      setUploadName("");
      load();
      openPreview(created.id);
      setTab("library");
    } catch (err) {
      const e2 = err as ApiError;
      setError({ message: e2.message, details: e2.details });
    } finally {
      setUploadBusy(false);
    }
  };

  const handleImportPublic = async (key: string) => {
    setImportingKey(key);
    setError(null);
    setActionMsg(null);
    try {
      const created = await api.importPublic(key);
      setActionMsg(`Imported "${created.name}" (${created.rows.toLocaleString()} rows) with verified provenance.`);
      load();
      openPreview(created.id);
    } catch (err) {
      const e2 = err as ApiError;
      setError({ message: e2.message, details: e2.details });
    } finally {
      setImportingKey(null);
    }
  };

  const handleDelete = async (ds: DatasetMetadata) => {
    setError(null);
    try {
      await api.deleteDataset(ds.id);
      if (preview?.dataset.id === ds.id) setPreview(null);
      load();
    } catch (err) {
      setError({ message: (err as Error).message });
    }
  };

  const handleVerifySynthetic = async (id: string) => {
    setError(null);
    try {
      const res = await api.verifySynthetic(id);
      setVerifyResult(res);
    } catch (err) {
      setError({ message: (err as Error).message });
    }
  };

  const useInLab = (id: string) => {
    navigate(`/experiment?dataset=${encodeURIComponent(id)}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#292642] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A78BFA]">
            Dataset Manager
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#F5F3FF]">
            Datasets &amp; Controlled Generation
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#A5A6BE]">
            Generate reproducible synthetic systems, upload validated numeric CSVs, import documented
            public UCI benchmarks, or inspect the original 17-file archive status.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["library", `Installed (${data?.datasets.length ?? 0})`],
              ["synthetic", "Synthetic Generator"],
              ["upload", "Upload CSV"],
              ["public", "Public UCI"],
              ["historical", "Original Archive (17)"],
            ] as Array<[TabKey, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                tab === key
                  ? "border-[#8055F6] bg-[#8055F6]/20 text-[#F5F3FF]"
                  : "border-[#292642] bg-[#101329] text-[#A5A6BE] hover:text-[#F5F3FF]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorBanner message={error.message} details={error.details} onRetry={load} />}
      {actionMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/25 px-4 py-3 text-xs text-emerald-100">
          <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
          <span>{actionMsg}</span>
        </div>
      )}

      {/* TAB: LIBRARY */}
      {tab === "library" && (
        <div className="space-y-4">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <SkeletonBlock className="h-36" />
              <SkeletonBlock className="h-36" />
            </div>
          ) : !data || data.datasets.length === 0 ? (
            <EmptyState
              title="No runnable datasets installed yet"
              description="Generate a deterministic synthetic dataset, upload your own numeric CSV, or import a public UCI dataset to run experiments."
              action={
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTab("synthetic")}
                    className="neon-btn inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Generate Synthetic Dataset
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("upload")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#292642] bg-[#141833] px-4 py-2 text-xs font-medium text-[#F5F3FF]"
                  >
                    <Upload className="h-3.5 w-3.5" /> Upload CSV
                  </button>
                </div>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {data.datasets.map((ds) => {
                const usableCols = ds.columns.filter((c) => c.usable).length;
                return (
                  <div key={ds.id} className="lab-panel p-4 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#F5F3FF] break-words">
                          {ds.name}
                        </h3>
                        <Badge tone={ds.source_type === "synthetic" ? "purple" : "neutral"}>
                          {ds.label ?? ds.source_type}
                        </Badge>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[#A5A6BE]">
                        {ds.id} · {fmtDate(ds.created_at)}
                      </p>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                        <div className="rounded bg-[#0B0E20] px-2.5 py-1.5 border border-[#292642]/70">
                          <span className="block text-[10px] text-[#A5A6BE]">Rows</span>
                          <span className="font-mono font-semibold text-[#F5F3FF] tabular-nums">
                            {ds.rows.toLocaleString()}
                          </span>
                        </div>
                        <div className="rounded bg-[#0B0E20] px-2.5 py-1.5 border border-[#292642]/70">
                          <span className="block text-[10px] text-[#A5A6BE]">Columns</span>
                          <span className="font-mono font-semibold text-[#F5F3FF] tabular-nums">
                            {usableCols}/{ds.columns.length}
                          </span>
                        </div>
                        <div className="rounded bg-[#0B0E20] px-2.5 py-1.5 border border-[#292642]/70">
                          <span className="block text-[10px] text-[#A5A6BE]">Target</span>
                          <span className="font-mono text-[#D6C7FF] truncate block">
                            {ds.default_target ?? "—"}
                          </span>
                        </div>
                      </div>
                      {ds.warnings.length > 0 && (
                        <p className="mt-2.5 text-[11px] text-amber-200/90 line-clamp-2">
                          ⚠ {ds.warnings[0]}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-[#292642]/70">
                      <button
                        type="button"
                        onClick={() => useInLab(ds.id)}
                        className="neon-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <FlaskConical className="h-3.5 w-3.5" /> Run in Lab
                      </button>
                      <button
                        type="button"
                        onClick={() => openPreview(ds.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#292642] bg-[#141833] px-2.5 py-1.5 text-xs text-[#F5F3FF] hover:border-[#8055F6]/50"
                      >
                        <Eye className="h-3.5 w-3.5" /> Preview
                      </button>
                      {ds.source_type !== "historical" && (
                        <button
                          type="button"
                          aria-label={`Delete ${ds.name}`}
                          onClick={() => handleDelete(ds)}
                          className="rounded-md border border-[#292642] bg-[#141833] p-1.5 text-[#A5A6BE] hover:text-rose-300 hover:border-rose-400/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: SYNTHETIC GENERATOR */}
      {tab === "synthetic" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleGenerate} className="lg:col-span-7 lab-panel-accent p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-[#F5F3FF]">
                Deterministic Synthetic Dataset Generator
              </h2>
              <p className="mt-1 text-xs text-[#A5A6BE]">
                Reproduces the report&apos;s controlled construction. Saved datasets are labelled{" "}
                <span className="text-[#D6C7FF] font-medium">New synthetic dataset</span> and never
                claimed to equal an archived CSV.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SYNTHETIC_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setSynForm(p.params)}
                  className="rounded-md border border-[#292642] bg-[#0B0E20] px-2.5 py-1 text-[11px] text-[#D6C7FF] hover:border-[#8055F6]"
                  title={p.desc}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="sm:col-span-2 space-y-1">
                <span className="text-[#A5A6BE]">Dataset name (optional)</span>
                <input
                  type="text"
                  maxLength={80}
                  value={synForm.name ?? ""}
                  onChange={(e) => setSynForm({ ...synForm, name: e.target.value })}
                  placeholder="e.g. Controlled dependence rho=0.9999"
                  className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 text-[#F5F3FF]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#A5A6BE]">Observations (N: 10 – 100,000)</span>
                <input
                  type="number"
                  min={10}
                  max={100000}
                  required
                  value={synForm.n_rows}
                  onChange={(e) => setSynForm({ ...synForm, n_rows: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 font-mono text-[#F5F3FF]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#A5A6BE]">Features (p: 1 – 100)</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={synForm.n_features}
                  onChange={(e) => setSynForm({ ...synForm, n_features: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 font-mono text-[#F5F3FF]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#A5A6BE]">Dependence ρ (-1 to 1, applies when p ≥ 2)</span>
                <input
                  type="number"
                  step="any"
                  min={-1}
                  max={1}
                  required
                  value={synForm.rho}
                  onChange={(e) => setSynForm({ ...synForm, rho: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 font-mono text-[#F5F3FF]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#A5A6BE]">Noise std dev (report default: 0.5)</span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  required
                  value={synForm.noise_sd}
                  onChange={(e) => setSynForm({ ...synForm, noise_sd: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 font-mono text-[#F5F3FF]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#A5A6BE]">Feature scale (nonzero)</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={synForm.scale}
                  onChange={(e) => setSynForm({ ...synForm, scale: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 font-mono text-[#F5F3FF]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[#A5A6BE]">Feature offset</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={synForm.offset}
                  onChange={(e) => setSynForm({ ...synForm, offset: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 font-mono text-[#F5F3FF]"
                />
              </label>

              <label className="sm:col-span-2 space-y-1">
                <span className="text-[#A5A6BE]">Random seed (deterministic)</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={synForm.seed}
                  onChange={(e) => setSynForm({ ...synForm, seed: Number(e.target.value) })}
                  className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 font-mono text-[#F5F3FF]"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={synBusy}
              className="neon-btn inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {synBusy ? "Generating..." : "Generate & Save Dataset"}
            </button>
          </form>

          <div className="lg:col-span-5 lab-panel p-5 space-y-4">
            <h3 className="text-sm font-semibold text-[#F5F3FF]">Controlled Data Construction</h3>
            <p className="text-xs text-[#A5A6BE] leading-relaxed">
              For two features, baseline columns <MathBlock tex="x_1" /> and <MathBlock tex="z" />{" "}
              are centered, scaled to unit spread, and explicitly orthogonalized so the full-data
              correlation equals <MathBlock tex="\rho" />:
            </p>
            <MathBlock display tex="x_2 = \rho x_1 + \sqrt{1 - \rho^2}\, z" />
            <MathBlock display tex="y = 5 + 2 x_1 + 3 x_2 + \epsilon, \qquad \epsilon \sim \mathcal{N}(0, \sigma^2)" />
            <InfoNote>
              Every synthetic dataset stores its exact seed, parameters, NumPy version, and SHA-256
              checksum. You can verify deterministic regeneration anytime inside the Dataset Preview.
            </InfoNote>
          </div>
        </div>
      )}

      {/* TAB: CSV UPLOAD */}
      {tab === "upload" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleUpload} className="lg:col-span-7 lab-panel-accent p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-[#F5F3FF]">Upload Numeric CSV</h2>
              <p className="mt-1 text-xs text-[#A5A6BE]">
                UTF-8 CSV, semicolon-separated, or tab-separated files up to 15 MiB and 200,000 rows.
                Missing values, non-numeric columns, duplicate headers, ragged rows, and non-finite
                entries are flagged explicitly—rows are never silently modified.
              </p>
            </div>

            <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#8055F6]/50 bg-[#080A18]/80 px-6 py-10 text-center cursor-pointer hover:border-[#A78BFA] transition-colors">
              <Upload className="h-7 w-7 text-[#A78BFA]" />
              <span className="mt-3 text-sm font-medium text-[#F5F3FF]">
                {uploadFile ? uploadFile.name : "Choose a .csv file to inspect & upload"}
              </span>
              <span className="mt-1 text-xs text-[#A5A6BE]">
                {uploadFile
                  ? `${(uploadFile.size / 1024).toFixed(1)} KiB selected`
                  : "Minimum 10 rows and 2 columns required"}
              </span>
              <input
                type="file"
                accept=".csv,.txt,.data,text/csv"
                className="sr-only"
                onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-[#A5A6BE]">Display name (optional)</span>
              <input
                type="text"
                maxLength={80}
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                placeholder="Defaults to sanitized filename"
                className="w-full rounded-lg border border-[#292642] bg-[#080A18] px-3 py-2 text-[#F5F3FF]"
              />
            </label>

            <button
              type="submit"
              disabled={!uploadFile || uploadBusy}
              className="neon-btn inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-45"
            >
              <Upload className="h-4 w-4" />
              {uploadBusy ? "Validating & Saving..." : "Upload & Profile CSV"}
            </button>
          </form>

          <div className="lg:col-span-5 lab-panel p-5 space-y-3 text-xs text-[#A5A6BE]">
            <h3 className="text-sm font-semibold text-[#F5F3FF]">Validation &amp; Security Rules</h3>
            <ul className="space-y-2 leading-relaxed">
              <li>• Uploaded files are parsed as plain text only and stored under server-generated IDs.</li>
              <li>• Duplicate headers, empty headers, or ragged rows are rejected with line numbers.</li>
              <li>• Columns containing text, missing cells, NaN, or ±Inf are profiled and locked from selection rather than silently dropped or coerced.</li>
              <li>• Constant columns (zero variance) are warned explicitly and handled safely during standardization.</li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB: PUBLIC UCI */}
      {tab === "public" && (
        <div className="space-y-4">
          <InfoNote>
            Public datasets referenced in the research report are only selectable after being
            fetched through this documented UCI importer with SHA-256 provenance tracking.
          </InfoNote>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data?.public_catalog.map((entry) => (
              <div key={entry.key} className="lab-panel p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#F5F3FF]">{entry.title}</h3>
                    <Badge tone={entry.installed ? "success" : "neutral"}>
                      {entry.installed ? "Installed" : "Not installed"}
                    </Badge>
                  </div>
                  <p className="text-xs text-[#A5A6BE] leading-relaxed">{entry.notes}</p>
                  <p className="text-[11px] text-[#A5A6BE]">
                    Default features:{" "}
                    <code className="text-[#D6C7FF]">{entry.default_features.join(", ")}</code> →{" "}
                    <code className="text-[#D6C7FF]">{entry.default_target}</code>
                  </p>
                  <a
                    href={entry.doi}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-[#A78BFA] hover:underline"
                  >
                    {entry.doi} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                {entry.installed && entry.dataset_id ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => useInLab(entry.dataset_id!)}
                      className="neon-btn flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <FlaskConical className="h-3.5 w-3.5" /> Run in Lab
                    </button>
                    <button
                      type="button"
                      onClick={() => openPreview(entry.dataset_id!)}
                      className="rounded-md border border-[#292642] bg-[#141833] px-3 py-1.5 text-xs text-[#F5F3FF]"
                    >
                      Preview
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={importingKey === entry.key}
                    onClick={() => handleImportPublic(entry.key)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#8055F6]/50 bg-[#8055F6]/15 px-3 py-2 text-xs font-medium text-[#F5F3FF] hover:bg-[#8055F6]/25 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {importingKey === entry.key ? "Fetching from UCI..." : "Import from UCI Repository"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: ORIGINAL 17-FILE ARCHIVE */}
      {tab === "historical" && data && (
        <div className="space-y-4">
          <div className="lab-panel p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-amber-300" />
                <h2 className="text-base font-semibold text-[#F5F3FF]">
                  Original Project Archive (17 Numeric Files)
                </h2>
              </div>
              <Badge tone={data.historical.available ? "success" : "warning"}>
                {data.historical.available
                  ? "Verified & Installed"
                  : "Historical archive not installed"}
              </Badge>
            </div>
            <p className="text-xs text-[#A5A6BE] leading-relaxed">{data.historical.message}</p>
            {data.historical.problems.length > 0 && (
              <WarningBanner title="Missing archive prerequisites" items={data.historical.problems} />
            )}
          </div>

          <div className="lab-panel overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#292642] bg-[#0B0E20] text-[#A5A6BE]">
                <tr>
                  <th className="py-2.5 px-4 font-mono">#</th>
                  <th className="py-2.5 px-4">Archived Dataset Label</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292642]/60">
                {data.historical.labels.map((label, i) => {
                  const isDupWine = label === "10_real_wine" || label === "real_high_correlation";
                  return (
                    <tr key={label} className="hover:bg-[#141833]/50">
                      <td className="py-2.5 px-4 font-mono text-[#A5A6BE]">
                        {String(i + 1).padStart(2, "0")}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#F5F3FF]">{label}</td>
                      <td className="py-2.5 px-4">
                        <Badge tone={data.historical.available ? "success" : "warning"}>
                          {data.historical.available ? "Verified" : "Historical archive not installed"}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-4 text-[#A5A6BE]">
                        {isDupWine
                          ? "Named separately in the report; related Wine view (not independent evidence)."
                          : "Read strictly from original CSV once archive + manifest are supplied."}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PREVIEW PANEL */}
      {(previewLoading || preview) && (
        <section className="lab-panel-accent p-5 space-y-4">
          {previewLoading ? (
            <SkeletonBlock className="h-48" />
          ) : preview ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Database className="h-4 w-4 text-[#A78BFA]" />
                    <h2 className="text-base font-semibold text-[#F5F3FF]">
                      Preview: {preview.dataset.name}
                    </h2>
                    <Badge tone="purple">{preview.dataset.label ?? preview.dataset.source_type}</Badge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[#A5A6BE]">
                    {preview.total_rows.toLocaleString()} rows · {preview.header.length} columns ·
                    SHA-256: {preview.dataset.sha256?.slice(0, 16) ?? "—"}…
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {preview.dataset.source_type === "synthetic" && (
                    <button
                      type="button"
                      onClick={() => handleVerifySynthetic(preview.dataset.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#292642] bg-[#141833] px-3 py-1.5 text-xs text-[#D6C7FF] hover:border-[#8055F6]"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" /> Verify Deterministic Seed
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => useInLab(preview.dataset.id)}
                    className="neon-btn inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    <FlaskConical className="h-3.5 w-3.5" /> Configure Experiment
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="rounded-md border border-[#292642] px-2.5 py-1.5 text-xs text-[#A5A6BE] hover:text-[#F5F3FF]"
                  >
                    Close
                  </button>
                </div>
              </div>

              {verifyResult && (
                <div className="rounded-lg border border-emerald-400/35 bg-emerald-950/25 px-3.5 py-2.5 text-xs text-emerald-100 font-mono">
                  {verifyResult.identical
                    ? `✓ Exact match! Regenerated SHA-256 (${verifyResult.regenerated_sha256.slice(0, 16)}…) equals stored file.`
                    : "Mismatch detected between stored file and regenerated seed."}
                </div>
              )}

              {preview.dataset.warnings.length > 0 && (
                <WarningBanner title="Dataset notices" items={preview.dataset.warnings} />
              )}

              {/* Column profiles */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-[#292642] text-[#A5A6BE]">
                    <tr>
                      <th className="py-2 pr-3">Column</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Min</th>
                      <th className="py-2 px-3 text-right">Max</th>
                      <th className="py-2 px-3 text-right">Mean</th>
                      <th className="py-2 px-3 text-right">Std</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#292642]/50 font-mono">
                    {preview.dataset.columns.map((c) => (
                      <tr key={c.name}>
                        <td className="py-1.5 pr-3 text-[#F5F3FF]">{c.name}</td>
                        <td className="py-1.5 px-3 font-sans">
                          {c.usable ? (
                            c.constant ? (
                              <Badge tone="warning">Constant</Badge>
                            ) : (
                              <Badge tone="success">Numeric</Badge>
                            )
                          ) : (
                            <Badge tone="danger">
                              {c.missing > 0 ? `${c.missing} missing` : ""}
                              {c.non_numeric > 0 ? ` ${c.non_numeric} text` : ""}
                              {c.non_finite > 0 ? ` ${c.non_finite} non-finite` : ""}
                            </Badge>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-right text-[#A5A6BE]">{fmtNum(c.min, 3)}</td>
                        <td className="py-1.5 px-3 text-right text-[#A5A6BE]">{fmtNum(c.max, 3)}</td>
                        <td className="py-1.5 px-3 text-right text-[#A5A6BE]">{fmtNum(c.mean, 3)}</td>
                        <td className="py-1.5 px-3 text-right text-[#A5A6BE]">{fmtNum(c.std, 3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* First rows */}
              <div>
                <p className="text-[11px] font-mono uppercase text-[#A5A6BE] mb-2">
                  First {preview.rows.length} rows
                </p>
                <div className="max-h-60 overflow-auto rounded-lg border border-[#292642] bg-[#080A18]">
                  <table className="w-full text-left font-mono text-[11px] tabular-nums">
                    <thead className="sticky top-0 bg-[#101329] border-b border-[#292642] text-[#A5A6BE]">
                      <tr>
                        <th className="py-1.5 px-2.5">#</th>
                        {preview.header.map((h) => (
                          <th key={h} className="py-1.5 px-2.5 whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#292642]/40">
                      {preview.rows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-1 px-2.5 text-[#A5A6BE]">{idx}</td>
                          {row.map((cell, ci) => (
                            <td key={ci} className="py-1 px-2.5 text-[#D4D2E8] whitespace-nowrap">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </section>
      )}
    </div>
  );
}
