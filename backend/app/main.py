"""FastAPI application exposing the PROJECT LINEAR scientific backend."""
from __future__ import annotations

import csv
import io
import os
import time
from contextlib import asynccontextmanager
from functools import lru_cache

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from . import __version__, config
from .algorithms.gradient_descent import batch_gradient_descent
from .algorithms.normal_equations import solve_normal_equations
from .core.protocol import design_matrix, fit_preprocessing, shared_split, to_raw_coordinates
from .datasets import historical, store
from .datasets.synthetic import SyntheticParams, generate_synthetic
from .experiments import runner, teaching
from .schemas import (
    DependenceRequest,
    EliminationRequest,
    ExperimentRequest,
    GradientTraceRequest,
    SyntheticRequest,
)

jobs = runner.JobManager()


@asynccontextmanager
async def lifespan(_: FastAPI):
    config.ensure_directories()
    yield


config.ensure_directories()

app = FastAPI(title="PROJECT LINEAR API", version=__version__, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)


def error(status: int, message: str, details: list[str] | None = None) -> HTTPException:
    return HTTPException(status_code=status, detail={"message": message, "details": details or []})


@app.exception_handler(HTTPException)
async def http_error_handler(_: Request, exc: HTTPException):
    detail = exc.detail if isinstance(exc.detail, dict) else {"message": str(exc.detail), "details": []}
    return JSONResponse(status_code=exc.status_code, content={"error": detail})


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    details = []
    for e in exc.errors():
        loc = ".".join(str(p) for p in e.get("loc", []) if p != "body")
        details.append(f"{loc}: {e.get('msg')}" if loc else str(e.get("msg")))
    return JSONResponse(status_code=422, content={"error": {"message": "Invalid request.", "details": details}})


# ---------------------------------------------------------------- health

@app.get("/api/health")
def health():
    return {"status": "ok", "version": __version__, "environment": runner.environment()}


# ---------------------------------------------------------------- datasets

@app.get("/api/datasets")
def datasets():
    return {
        "datasets": store.list_datasets(),
        "public_catalog": store.public_catalog(),
        "historical": historical.archive_status(),
    }


@app.get("/api/datasets/{dataset_id}/preview")
def dataset_preview(dataset_id: str, limit: int = Query(50, ge=1, le=500)):
    try:
        return store.preview(dataset_id, limit)
    except store.DatasetNotFound:
        raise error(404, "Dataset not found.") from None


@app.post("/api/datasets/upload", status_code=201)
async def upload_dataset(file: UploadFile = File(...), name: str | None = Form(default=None)):
    data = await file.read(config.MAX_UPLOAD_BYTES + 1)
    try:
        return store.save_upload(file.filename or "upload.csv", data, name)
    except store.DatasetInputError as exc:
        raise error(422, str(exc), exc.details) from None


@app.post("/api/datasets/synthetic", status_code=201)
def create_synthetic(req: SyntheticRequest):
    params = SyntheticParams(**req.model_dump(exclude={"name"}))
    try:
        return store.save_synthetic(params, req.name)
    except ValueError as exc:
        raise error(422, str(exc)) from None


@app.post("/api/datasets/{dataset_id}/verify")
def verify_synthetic(dataset_id: str):
    try:
        return store.verify_synthetic(dataset_id)
    except store.DatasetNotFound:
        raise error(404, "Dataset not found.") from None
    except store.DatasetInputError as exc:
        raise error(422, str(exc)) from None


@app.post("/api/datasets/public/{key}/import", status_code=201)
def import_public(key: str):
    try:
        return store.import_public(key)
    except store.DatasetInputError as exc:
        raise error(502 if "download" in str(exc).lower() else 422, str(exc), exc.details) from None


@app.delete("/api/datasets/{dataset_id}", status_code=204)
def delete_dataset(dataset_id: str):
    try:
        store.delete_dataset(dataset_id)
    except store.DatasetNotFound:
        raise error(404, "Dataset not found.") from None
    except store.DatasetInputError as exc:
        raise error(422, str(exc)) from None
    return Response(status_code=204)


# ---------------------------------------------------------------- experiments

def _config(req: ExperimentRequest) -> runner.ExperimentConfig:
    return runner.ExperimentConfig(**req.model_dump())


@app.post("/api/experiments/run", status_code=202)
def run_experiment(req: ExperimentRequest, wait: bool = Query(False)):
    try:
        store.get_metadata(req.dataset_id)
    except store.DatasetNotFound:
        raise error(404, "Dataset not found.") from None
    if wait:
        try:
            return runner.run_experiment(_config(req))
        except runner.ExperimentInputError as exc:
            raise error(422, str(exc), exc.details) from None
    if os.environ.get("VERCEL"):
        stages = [
            {"key": k, "label": label, "status": "pending", "detail": None, "started_at": None, "duration_ms": None}
            for k, label in runner.STAGES
        ]
        starts: dict[str, float] = {}

        def on_stage(key: str, status: str, detail: str | None = None) -> None:
            for s in stages:
                if s["key"] == key:
                    s["status"] = status
                    if detail is not None:
                        s["detail"] = detail
                    if status == "running":
                        starts[key] = time.perf_counter()
                    elif key in starts:
                        s["duration_ms"] = (time.perf_counter() - starts[key]) * 1000

        try:
            record = runner.run_experiment(_config(req), on_stage)
            return {
                "job_id": "sync_" + record["run_id"],
                "status": "completed",
                "run_id": record["run_id"],
                "error": None,
                "stages": stages,
                "record": record,
            }
        except runner.ExperimentInputError as exc:
            raise error(422, str(exc), exc.details) from None
    job = jobs.submit(_config(req))
    return jobs.get(job.job_id)


@app.get("/api/experiments/jobs/{job_id}")
def job_status(job_id: str):
    state = jobs.get(job_id)
    if state is None:
        raise error(404, "Job not found.")
    return state


@app.get("/api/experiments")
def experiments():
    return {"runs": runner.list_summaries()}


@app.get("/api/experiments/{run_id}")
def experiment(run_id: str):
    try:
        return runner.load_record(run_id)
    except FileNotFoundError:
        raise error(404, "Run not found.") from None


@app.delete("/api/experiments/{run_id}", status_code=204)
def delete_experiment(run_id: str):
    try:
        runner.delete_record(run_id)
    except FileNotFoundError:
        raise error(404, "Run not found.") from None
    return Response(status_code=204)


@app.get("/api/experiments/{run_id}/predictions.csv")
def export_predictions(run_id: str):
    try:
        record = runner.load_record(run_id)
    except FileNotFoundError:
        raise error(404, "Run not found.") from None
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    methods = [k for k, m in record["methods"].items() if m.get("predictions_test") is not None]
    writer.writerow(["row_index", "actual", *[f"{m}_prediction" for m in methods], *[f"{m}_residual" for m in methods]])
    for i, row_index in enumerate(record["split"]["test_indices"]):
        actual = record["y_test"][i]
        preds = [record["methods"][m]["predictions_test"][i] for m in methods]
        writer.writerow([row_index, repr(actual), *[repr(p) for p in preds], *[repr(p - actual) for p in preds]])
    return Response(
        buffer.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{run_id}_predictions.csv"'},
    )


# ---------------------------------------------------------------- results

@app.get("/api/results/benchmark")
def benchmark():
    return historical.benchmark_payload()


@app.get("/api/results/compare")
def compare(
    dataset_id: str | None = None,
    scaling: str | None = Query(None, pattern="^(raw|standardized)$"),
):
    runs = runner.list_summaries()
    if dataset_id:
        runs = [r for r in runs if r["dataset_id"] == dataset_id]
    if scaling:
        runs = [r for r in runs if r["scaling"] == scaling]
    return {"label": "New Experiment results (computed by this application)", "runs": runs}


# ---------------------------------------------------------------- historical archive

@app.get("/api/historical/status")
def historical_status():
    return historical.archive_status()


@app.post("/api/historical/replay")
def historical_replay():
    status = historical.archive_status()
    if not status["available"]:
        raise error(409, status["message"], status["problems"])
    results = []
    for entry in status["verified_files"]:
        dataset_id = "hist_" + entry["label"]
        meta = store.get_metadata(dataset_id)
        for scaling in ("raw", "standardized"):
            cfg = runner.ExperimentConfig(
                dataset_id=dataset_id,
                feature_columns=meta["default_features"],
                target_column=meta["default_target"],
                scaling=scaling,
                mode="historical_replay",
            )
            try:
                record = runner.run_experiment(cfg)
                results.append(runner.summarize(record))
            except runner.ExperimentInputError as exc:
                results.append({"dataset_name": entry["label"], "scaling": scaling, "error": str(exc)})
    return {"label": "Historical replay with locked original settings", "runs": results}


# ---------------------------------------------------------------- teaching & analysis

@app.post("/api/teach/elimination")
def teach_elimination(req: EliminationRequest):
    return teaching.elimination_trace([(p.x, p.y) for p in req.points])


@app.post("/api/teach/gradient-descent")
def teach_gradient_descent(req: GradientTraceRequest):
    return teaching.gradient_descent_trace([(p.x, p.y) for p in req.points], req.learning_rate, req.updates)


@app.post("/api/analysis/dependence")
def dependence(req: DependenceRequest):
    try:
        return teaching.dependence_analysis(
            req.rhos,
            n_rows=req.n_rows,
            noise_sd=req.noise_sd,
            seed=req.seed,
            scaling=req.scaling,
            learning_rate=req.learning_rate,
            updates=req.updates,
        )
    except ValueError as exc:
        raise error(422, str(exc)) from None


@lru_cache(maxsize=1)
def _overview_demo() -> dict:
    params = SyntheticParams(n_rows=160, n_features=1, noise_sd=0.9, scale=1.5, offset=4.0, seed=42)
    data = generate_synthetic(params)
    split = shared_split(params.n_rows, train_ratio=0.8, seed=42)
    tr = np.array(split.train_indices)
    prep = fit_preprocessing(data.features[tr], "standardized")
    X = design_matrix(data.features[tr], prep)
    y = data.target[tr]
    ne = solve_normal_equations(X, y).theta
    gd = batch_gradient_descent(X, y, learning_rate=0.001, updates=1000, record_history=False).theta
    return {
        "label": "Live demo computed by the backend: deterministic synthetic data (seed 42), standardized; GD stopped at 1,000 updates to make the gap visible",
        "x": data.features[:, 0].tolist(),
        "y": data.target.tolist(),
        "train_indices": split.train_indices,
        "normal_equations_raw_units": to_raw_coordinates(ne, prep).tolist(),
        "gradient_descent_raw_units": to_raw_coordinates(gd, prep).tolist(),
        "gradient_descent_updates": 1000,
    }


@app.get("/api/overview/demo")
def overview_demo():
    return _overview_demo()
