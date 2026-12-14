"""Experiment orchestration: one shared protocol, both methods, honest stages."""
from __future__ import annotations

import json
import platform
import threading
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Callable

import numpy as np

from .. import __version__, config
from ..algorithms.gradient_descent import GradientDescentStopped, batch_gradient_descent
from ..algorithms.normal_equations import NormalEquationsStopped, solve_normal_equations
from ..algorithms.reference import assess_identifiability, compute_reference
from ..core.performance import measure
from ..core.protocol import (
    design_matrix,
    fit_preprocessing,
    regression_metrics,
    shared_split,
    to_raw_coordinates,
)
from ..datasets import store

STAGES = [
    ("validate", "Loading and validating data"),
    ("split", "Preparing shared split"),
    ("preprocess", "Applying preprocessing"),
    ("normal_equations", "Running Normal Equations"),
    ("gradient_descent", "Running Gradient Descent"),
    ("metrics", "Calculating metrics"),
    ("save", "Preparing charts and saving the run"),
]

ALGORITHMS = ("normal_equations", "gradient_descent")


@dataclass
class ExperimentConfig:
    dataset_id: str
    feature_columns: list[str]
    target_column: str
    scaling: str = "standardized"
    train_ratio: float = 0.8
    seed: int = 42
    learning_rate: float = 0.001
    updates: int = 5000
    algorithms: list[str] = field(default_factory=lambda: list(ALGORITHMS))
    timing_repeats: int = 3
    extended_updates: int | None = None
    mode: str = "new_experiment"


class ExperimentInputError(ValueError):
    def __init__(self, message: str, details: list[str] | None = None):
        super().__init__(message)
        self.details = details or []


StageCallback = Callable[[str, str, str | None], None]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def environment() -> dict:
    return {
        "python": platform.python_version(),
        "numpy": np.__version__,
        "platform": platform.platform(),
        "processor": platform.processor(),
        "blas_threads": 1,
        "app_version": __version__,
    }


def _downsample_positions(n: int, limit: int) -> list[int]:
    if n <= limit:
        return list(range(n))
    return sorted({int(round(i)) for i in np.linspace(0, n - 1, limit)})


def _history_series(history: list[float], limit: int = 1500) -> dict:
    n = len(history)
    if n == 0:
        return {"iterations": [], "loss": []}
    if n <= limit:
        positions = list(range(n))
    else:
        positions = sorted(
            {0, n - 1, *np.unique(np.round(np.geomspace(1, n - 1, limit)).astype(int)).tolist()}
        )
    return {"iterations": positions, "loss": [history[i] for i in positions]}


def _floats(values) -> list[float]:
    return [float(v) for v in values]


def run_experiment(cfg: ExperimentConfig, on_stage: StageCallback | None = None) -> dict:
    def stage(key: str, status: str, detail: str | None = None) -> None:
        if on_stage:
            on_stage(key, status, detail)

    run_id = "run_" + datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S") + "_" + uuid.uuid4().hex[:6]

    # 1. Load and validate ---------------------------------------------------
    stage("validate", "running")
    algorithms = [a for a in ALGORITHMS if a in cfg.algorithms]
    if not algorithms:
        raise ExperimentInputError("Select at least one algorithm.")
    if cfg.scaling not in ("raw", "standardized"):
        raise ExperimentInputError("Scaling must be 'raw' or 'standardized'.")
    try:
        meta, F, target = store.numeric_matrix(cfg.dataset_id, cfg.feature_columns, cfg.target_column)
    except store.DatasetInputError as exc:
        raise ExperimentInputError(str(exc), exc.details) from None
    n_rows, n_features = F.shape
    if "gradient_descent" in algorithms:
        work = int(n_rows * cfg.train_ratio) * (n_features + 1) * cfg.updates
        if work > config.MAX_GD_WORK:
            raise ExperimentInputError(
                "Gradient Descent budget too large for an interactive run.",
                [f"rows x coefficients x updates = {work:.3g} exceeds {config.MAX_GD_WORK:.3g}. Reduce updates or rows."],
            )
    stage("validate", "done", f"{n_rows:,} rows, {n_features} feature(s)")

    # 2. Shared split ---------------------------------------------------------
    stage("split", "running")
    try:
        split = shared_split(n_rows, train_ratio=cfg.train_ratio, seed=cfg.seed)
    except ValueError as exc:
        raise ExperimentInputError(str(exc)) from None
    tr = np.array(split.train_indices)
    te = np.array(split.test_indices)
    stage("split", "done", f"{len(tr)} train / {len(te)} test rows, random.Random({cfg.seed})")

    # 3. Preprocessing (training statistics only) ----------------------------
    stage("preprocess", "running")
    prep = fit_preprocessing(F[tr], cfg.scaling)
    X = design_matrix(F[tr], prep)
    T = design_matrix(F[te], prep)
    y = np.ascontiguousarray(target[tr], dtype=np.float64)
    yt = np.ascontiguousarray(target[te], dtype=np.float64)
    identifiability = assess_identifiability(X, F[tr])
    reference = compute_reference(X, y, identifiability)
    with np.errstate(all="ignore"):
        try:
            condition_X = float(np.linalg.cond(X))
            condition_XTX = float(np.linalg.cond(X.T @ X))
        except np.linalg.LinAlgError:
            condition_X = condition_XTX = float("inf")
    stage("preprocess", "done", "Standardized with training means / population std" if cfg.scaling == "standardized" else "Raw features")

    methods: dict[str, dict] = {}

    # 4. Normal Equations ----------------------------------------------------
    if "normal_equations" in algorithms:
        stage("normal_equations", "running")
        entry: dict = {"status": "completed", "reason": None, "warnings": []}
        try:
            result = solve_normal_equations(X, y)
            entry["theta"] = result.theta
            entry["warnings"] = result.warnings
            entry["diagnostics"] = {
                "pivot_tolerance": result.pivot_tolerance,
                "pivots": result.pivots,
                "row_swaps": result.row_swaps,
            }
        except NormalEquationsStopped as exc:
            entry.update(status="stopped", reason=str(exc))
        entry["timing"] = measure(lambda: solve_normal_equations(X, y), cfg.timing_repeats)
        methods["normal_equations"] = entry
        stage("normal_equations", "done" if entry["status"] == "completed" else "failed", entry["reason"])
    else:
        stage("normal_equations", "skipped")

    # 5. Gradient Descent ----------------------------------------------------
    if "gradient_descent" in algorithms:
        stage("gradient_descent", "running")
        entry = {"status": "completed", "reason": None, "warnings": []}
        try:
            gd = batch_gradient_descent(
                X, y, learning_rate=cfg.learning_rate, updates=cfg.updates, record_snapshots=True
            )
            entry["theta"] = gd.theta
            entry["history"] = gd.history
            entry["snapshots"] = gd.snapshots
        except GradientDescentStopped as exc:
            entry.update(status="stopped", reason=str(exc), history=exc.history, snapshots=[])
        entry["timing"] = measure(
            lambda: batch_gradient_descent(X, y, learning_rate=cfg.learning_rate, updates=cfg.updates),
            cfg.timing_repeats,
        )
        if cfg.extended_updates:
            try:
                ext = batch_gradient_descent(
                    X, y, learning_rate=cfg.learning_rate, updates=cfg.extended_updates, record_history=True
                )
                entry["extended"] = {
                    "status": "completed",
                    "updates": cfg.extended_updates,
                    "theta": ext.theta,
                    "history": ext.history,
                }
            except GradientDescentStopped as exc:
                entry["extended"] = {"status": "stopped", "updates": cfg.extended_updates, "reason": str(exc)}
        methods["gradient_descent"] = entry
        stage("gradient_descent", "done" if entry["status"] == "completed" else "failed", entry["reason"])
    else:
        stage("gradient_descent", "skipped")

    # 6. Metrics -------------------------------------------------------------
    stage("metrics", "running")
    ref_theta = reference.theta
    reference_summary = {
        "kind": reference.kind,
        "unique": reference.unique,
        "precision_check_passed": reference.precision_check_passed,
        "coefficients": _floats(ref_theta),
        "coefficients_raw_units": _floats(to_raw_coordinates(ref_theta, prep)),
        "train_mse": float(np.mean((X @ ref_theta - y) ** 2)),
        "test_rmse": float(np.sqrt(np.mean((T @ ref_theta - yt) ** 2))),
        "note": "Diagnostic reference fitted on training rows only; not a competing algorithm.",
    }
    baseline_rmse = float(np.sqrt(np.mean((yt - y.mean()) ** 2)))

    out_methods: dict[str, dict] = {}
    for key, entry in methods.items():
        record: dict = {
            "status": entry["status"],
            "reason": entry["reason"],
            "warnings": entry["warnings"],
            "timing": entry["timing"],
            "coefficients": None,
            "coefficients_raw_units": None,
            "metrics": None,
            "coefficient_error_status": "not_available",
        }
        if key == "normal_equations":
            record["diagnostics"] = entry.get("diagnostics")
        if entry["status"] == "completed":
            theta = entry["theta"]
            record["coefficients"] = _floats(theta)
            record["coefficients_raw_units"] = _floats(to_raw_coordinates(theta, prep))
            record["metrics"] = regression_metrics(X, T, y, yt, theta, ref_theta, identifiability.unique)
            if not identifiability.unique:
                record["coefficient_error_status"] = "not_uniquely_identifiable"
            elif record["metrics"]["relative_coefficient_error"] is None:
                record["coefficient_error_status"] = "reference_norm_zero"
            else:
                record["coefficient_error_status"] = "scored"
            record["predictions_test"] = _floats(T @ theta)
            record["predictions_train"] = _floats(X @ theta)
        if key == "gradient_descent":
            history = entry.get("history", [])
            record["updates"] = cfg.updates
            record["learning_rate"] = cfg.learning_rate
            record["loss_history"] = _history_series(history)
            record["history_length"] = len(history)
            record["snapshots"] = entry.get("snapshots", [])
            if entry["status"] == "completed" and history:
                k = max(1, len(history) // 10)
                final_loss = record["metrics"]["train_mse"]
                record["convergence"] = {
                    "final_loss": final_loss,
                    "loss_at_90pct": history[-k],
                    "relative_loss_change_last_10pct": (history[-k] - final_loss) / final_loss if final_loss else None,
                    "note": "Reaching the update budget does not prove convergence.",
                }
            ext = entry.get("extended")
            if ext:
                ext_record = {"status": ext["status"], "updates": ext["updates"], "reason": ext.get("reason"), "label": "Extended convergence diagnostic (untimed, separate from the main benchmark)"}
                if ext["status"] == "completed":
                    ext_record["coefficients"] = _floats(ext["theta"])
                    ext_record["metrics"] = regression_metrics(X, T, y, yt, ext["theta"], ref_theta, identifiability.unique)
                    ext_record["loss_history"] = _history_series(ext["history"])
                record["extended"] = ext_record
        out_methods[key] = record

    interpretation = None
    ne, gdm = out_methods.get("normal_equations"), out_methods.get("gradient_descent")
    if ne and gdm and ne["status"] == gdm["status"] == "completed":
        a, b = np.array(ne["coefficients"]), np.array(gdm["coefficients"])
        coef_gap = float(np.linalg.norm(a - b) / max(np.linalg.norm(a), np.finfo(float).tiny))
        pred_gap_rmse = float(np.sqrt(np.mean((np.array(ne["predictions_test"]) - np.array(gdm["predictions_test"])) ** 2)))
        rmse_scale = max(ne["metrics"]["test_rmse"], np.finfo(float).tiny)
        flagged = coef_gap > 0.01 and pred_gap_rmse / rmse_scale < 0.05
        interpretation = {
            "coefficient_gap_relative": coef_gap,
            "prediction_gap_rmse": pred_gap_rmse,
            "prediction_gap_relative_to_ne_rmse": pred_gap_rmse / rmse_scale,
            "different_coefficients_similar_predictions": bool(flagged),
            "rule": "Flagged when NE and GD coefficient vectors differ by more than 1% (relative) while their test predictions differ by less than 5% of the NE test RMSE.",
        }
    stage("metrics", "done")

    # 7. Charts and persistence ----------------------------------------------
    stage("save", "running")
    test_pos = _downsample_positions(len(te), config.MAX_CHART_POINTS)
    train_pos = _downsample_positions(len(tr), config.MAX_CHART_POINTS)
    chart_methods = {}
    for key, rec in out_methods.items():
        if rec.get("predictions_test") is not None:
            chart_methods[key] = {
                "test": [rec["predictions_test"][i] for i in test_pos],
                "train": [rec["predictions_train"][i] for i in train_pos],
            }
        rec.pop("predictions_train", None)
    charts = {
        "sampled": len(test_pos) < len(te) or len(train_pos) < len(tr),
        "test": {
            "row_index": [int(te[i]) for i in test_pos],
            "features_raw": [_floats(F[te[i]]) for i in test_pos] if n_features <= 2 else None,
            "actual": [float(yt[i]) for i in test_pos],
            "reference": _floats((T @ ref_theta)[test_pos]),
        },
        "train": {
            "row_index": [int(tr[i]) for i in train_pos],
            "features_raw": [_floats(F[tr[i]]) for i in train_pos] if n_features <= 2 else None,
            "actual": [float(y[i]) for i in train_pos],
        },
        "predictions": chart_methods,
    }

    record = {
        "run_id": run_id,
        "label": "New Experiment" if cfg.mode == "new_experiment" else "Historical replay",
        "mode": cfg.mode,
        "created_at": _now(),
        "dataset": {
            "id": meta["id"],
            "name": meta["name"],
            "source_type": meta["source_type"],
            "label": meta.get("label"),
            "sha256": meta.get("sha256"),
            "rows": n_rows,
        },
        "feature_columns": cfg.feature_columns,
        "target_column": cfg.target_column,
        "config": {
            "scaling": cfg.scaling,
            "train_ratio": cfg.train_ratio,
            "seed": cfg.seed,
            "learning_rate": cfg.learning_rate,
            "updates": cfg.updates,
            "algorithms": algorithms,
            "timing_repeats": cfg.timing_repeats,
            "extended_updates": cfg.extended_updates,
            "split_method": "random.Random(seed).shuffle(list(range(N))); first floor(ratio*N) rows train",
        },
        "split": {
            "n_train": len(tr),
            "n_test": len(te),
            "train_indices": split.train_indices,
            "test_indices": split.test_indices,
        },
        "preprocessing": {
            "mode": prep.mode,
            "means": _floats(prep.means),
            "stds": _floats(prep.stds),
            "warnings": prep.warnings,
            "fitted_on": "training features only (population std); target and intercept not scaled",
        },
        "identifiability": {
            "unique": identifiability.unique,
            "reasons": identifiability.reasons,
            "numerical_rank": identifiability.numerical_rank,
            "coefficients": identifiability.coefficients,
        },
        "conditioning": {"condition_X": condition_X, "condition_XTX": condition_XTX},
        "coefficient_names": ["intercept", *cfg.feature_columns],
        "coordinate_system": prep.mode,
        "reference": reference_summary,
        "baseline_rmse": baseline_rmse,
        "methods": out_methods,
        "interpretation": interpretation,
        "y_test": [float(v) for v in yt],
        "charts": charts,
        "environment": environment(),
    }
    save_record(record)
    stage("save", "done")
    return record


# ---------------------------------------------------------------- persistence

_records_lock = threading.Lock()


def _json_default(value):
    if isinstance(value, (np.floating,)):
        return float(value)
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, np.ndarray):
        return value.tolist()
    raise TypeError(type(value).__name__)


def _sanitize(value):
    """Replace non-finite floats with None so the JSON stays standard."""
    if isinstance(value, float):
        return value if np.isfinite(value) else None
    if isinstance(value, dict):
        return {k: _sanitize(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_sanitize(v) for v in value]
    return value


def summarize(record: dict) -> dict:
    def method_summary(key):
        m = record["methods"].get(key)
        if not m:
            return None
        metrics = m.get("metrics") or {}
        return {
            "status": m["status"],
            "coefficient_error_status": m.get("coefficient_error_status"),
            "relative_coefficient_error": metrics.get("relative_coefficient_error"),
            "test_rmse": metrics.get("test_rmse"),
            "train_mse": metrics.get("train_mse"),
            "test_r2": metrics.get("test_r2"),
            "median_ms": m["timing"]["median_ms"],
            "extra_traced_peak_mib": m["timing"]["extra_traced_peak_mib"],
        }

    return {
        "run_id": record["run_id"],
        "label": record["label"],
        "created_at": record["created_at"],
        "dataset_id": record["dataset"]["id"],
        "dataset_name": record["dataset"]["name"],
        "source_type": record["dataset"]["source_type"],
        "rows": record["dataset"]["rows"],
        "features": len(record["feature_columns"]),
        "scaling": record["config"]["scaling"],
        "updates": record["config"]["updates"],
        "learning_rate": record["config"]["learning_rate"],
        "seed": record["config"]["seed"],
        "unique": record["identifiability"]["unique"],
        "normal_equations": method_summary("normal_equations"),
        "gradient_descent": method_summary("gradient_descent"),
    }


def save_record(record: dict) -> None:
    config.NEW_EXPERIMENTS_DIR.mkdir(parents=True, exist_ok=True)
    clean = _sanitize(json.loads(json.dumps(record, default=_json_default)))
    record.clear()
    record.update(clean)
    path = config.NEW_EXPERIMENTS_DIR / f"{clean['run_id']}.json"
    summary_path = config.NEW_EXPERIMENTS_DIR / f"{clean['run_id']}.summary.json"
    with _records_lock:
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(clean, allow_nan=False), encoding="utf-8")
        tmp.replace(path)
        summary_path.write_text(json.dumps(summarize(clean), allow_nan=False), encoding="utf-8")


def load_record(run_id: str) -> dict:
    if not run_id.replace("_", "").isalnum():
        raise FileNotFoundError(run_id)
    path = config.NEW_EXPERIMENTS_DIR / f"{run_id}.json"
    if not path.exists():
        raise FileNotFoundError(run_id)
    return json.loads(path.read_text(encoding="utf-8"))


def list_summaries() -> list[dict]:
    if not config.NEW_EXPERIMENTS_DIR.exists():
        return []
    out = []
    for path in config.NEW_EXPERIMENTS_DIR.glob("*.summary.json"):
        try:
            out.append(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            continue
    out.sort(key=lambda s: s["created_at"], reverse=True)
    return out


def delete_record(run_id: str) -> None:
    load_record(run_id)
    with _records_lock:
        for suffix in (".json", ".summary.json"):
            path = config.NEW_EXPERIMENTS_DIR / f"{run_id}{suffix}"
            if path.exists():
                path.unlink()


# ---------------------------------------------------------------- jobs

@dataclass
class Job:
    job_id: str
    stages: list[dict]
    status: str = "queued"  # queued | running | completed | failed
    run_id: str | None = None
    error: dict | None = None
    created: float = field(default_factory=time.time)


class JobManager:
    """Runs experiments one at a time in a background thread so timing runs are
    not disturbed by concurrent experiments, and exposes the *actual* stage."""

    def __init__(self) -> None:
        from concurrent.futures import ThreadPoolExecutor

        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="experiment")
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()

    def submit(self, cfg: ExperimentConfig) -> Job:
        job = Job(
            job_id="job_" + uuid.uuid4().hex[:12],
            stages=[{"key": k, "label": label, "status": "pending", "detail": None, "started_at": None, "duration_ms": None} for k, label in STAGES],
        )
        with self._lock:
            self._jobs[job.job_id] = job
            if len(self._jobs) > 200:
                oldest = sorted(self._jobs.values(), key=lambda j: j.created)[:50]
                for old in oldest:
                    if old.status in ("completed", "failed"):
                        self._jobs.pop(old.job_id, None)
        self._executor.submit(self._run, job, cfg)
        return job

    def _run(self, job: Job, cfg: ExperimentConfig) -> None:
        starts: dict[str, float] = {}

        def on_stage(key: str, status: str, detail: str | None) -> None:
            with self._lock:
                for s in job.stages:
                    if s["key"] == key:
                        s["status"] = status
                        if detail is not None:
                            s["detail"] = detail
                        if status == "running":
                            starts[key] = time.perf_counter()
                            s["started_at"] = _now()
                        elif key in starts:
                            s["duration_ms"] = (time.perf_counter() - starts[key]) * 1000

        with self._lock:
            job.status = "running"
        try:
            record = run_experiment(cfg, on_stage)
            with self._lock:
                job.run_id = record["run_id"]
                job.status = "completed"
        except ExperimentInputError as exc:
            self._fail(job, str(exc), exc.details)
        except Exception as exc:  # noqa: BLE001 - surface unexpected errors to the UI
            self._fail(job, "Unexpected server error while running the experiment.", [type(exc).__name__ + ": " + str(exc)[:300]])

    def _fail(self, job: Job, message: str, details: list[str]) -> None:
        with self._lock:
            for s in job.stages:
                if s["status"] == "running":
                    s["status"] = "failed"
            job.status = "failed"
            job.error = {"message": message, "details": details}

    def get(self, job_id: str) -> dict | None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return None
            return {
                "job_id": job.job_id,
                "status": job.status,
                "run_id": job.run_id,
                "error": job.error,
                "stages": [dict(s) for s in job.stages],
            }
