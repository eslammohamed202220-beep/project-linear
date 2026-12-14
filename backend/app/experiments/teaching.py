"""Teaching visuals and the controlled synthetic dependence analysis.

These endpoints reuse the same backend algorithms as the Experiment Lab; no
calculation is simulated in the browser.
"""
from __future__ import annotations

import numpy as np

from ..algorithms.gradient_descent import GradientDescentStopped, batch_gradient_descent
from ..algorithms.normal_equations import NormalEquationsStopped, solve_normal_equations
from ..algorithms.reference import assess_identifiability, compute_reference
from ..core.protocol import design_matrix, fit_preprocessing, regression_metrics, shared_split
from ..datasets.synthetic import SyntheticParams, generate_synthetic


def elimination_trace(points: list[tuple[float, float]]) -> dict:
    x = np.array([p[0] for p in points], dtype=np.float64)
    y = np.array([p[1] for p in points], dtype=np.float64)
    X = np.column_stack([np.ones(len(x)), x])
    try:
        result = solve_normal_equations(X, y, record_trace=True)
        return {
            "status": "completed",
            "theta": [float(v) for v in result.theta],
            "trace": result.trace,
            "warnings": result.warnings,
            "XTX": (X.T @ X).tolist(),
            "XTy": (X.T @ y).tolist(),
        }
    except Exception as exc:  # NormalEquationsStopped or shape errors
        return {"status": "stopped", "reason": str(exc), "theta": None, "trace": [], "warnings": [], "XTX": (X.T @ X).tolist(), "XTy": (X.T @ y).tolist()}


def gradient_descent_trace(points: list[tuple[float, float]], learning_rate: float, updates: int) -> dict:
    x = np.array([p[0] for p in points], dtype=np.float64)
    y = np.array([p[1] for p in points], dtype=np.float64)
    X = np.column_stack([np.ones(len(x)), x])
    try:
        res = batch_gradient_descent(X, y, learning_rate=learning_rate, updates=updates, record_snapshots=True)
        status, reason, history, snapshots, theta = "completed", None, res.history, res.snapshots, [float(v) for v in res.theta]
    except GradientDescentStopped as exc:
        status, reason, history, snapshots, theta = "stopped", str(exc), exc.history, [], None
    exact = None
    try:
        exact = [float(v) for v in solve_normal_equations(X, y).theta]
    except NormalEquationsStopped:
        pass
    return {
        "status": status,
        "reason": reason,
        "theta": theta,
        "loss": history,
        "snapshots": snapshots,
        "normal_equations_theta": exact,
        "learning_rate": learning_rate,
        "updates": updates,
    }


def dependence_analysis(
    rhos: list[float],
    *,
    n_rows: int,
    noise_sd: float,
    seed: int,
    scaling: str,
    learning_rate: float,
    updates: int,
) -> dict:
    rows = []
    for rho in rhos:
        data = generate_synthetic(SyntheticParams(n_rows=n_rows, n_features=2, rho=rho, noise_sd=noise_sd, seed=seed))
        split = shared_split(n_rows, train_ratio=0.8, seed=42)
        tr, te = np.array(split.train_indices), np.array(split.test_indices)
        prep = fit_preprocessing(data.features[tr], scaling)
        X = design_matrix(data.features[tr], prep)
        T = design_matrix(data.features[te], prep)
        y, yt = data.target[tr], data.target[te]
        ident = assess_identifiability(X, data.features[tr])
        ref = compute_reference(X, y, ident)
        with np.errstate(all="ignore"):
            cond = float(np.linalg.cond(X))
        row: dict = {"rho": rho, "one_minus_rho": 1 - rho, "unique": ident.unique, "condition_X": cond if np.isfinite(cond) else None, "reference_kind": ref.kind}
        for key in ("normal_equations", "gradient_descent"):
            try:
                if key == "normal_equations":
                    theta = solve_normal_equations(X, y).theta
                else:
                    theta = batch_gradient_descent(X, y, learning_rate=learning_rate, updates=updates, record_history=False).theta
                m = regression_metrics(X, T, y, yt, theta, ref.theta, ident.unique)
                row[key] = {"status": "completed", "relative_coefficient_error": m["relative_coefficient_error"], "test_rmse": m["test_rmse"]}
            except (NormalEquationsStopped, GradientDescentStopped) as exc:
                row[key] = {"status": "stopped", "reason": str(exc), "relative_coefficient_error": None, "test_rmse": None}
        rows.append(row)
    return {
        "label": "Controlled synthetic experiment (new data, not archived results)",
        "parameters": {"n_rows": n_rows, "noise_sd": noise_sd, "seed": seed, "scaling": scaling, "learning_rate": learning_rate, "updates": updates, "split_seed": 42},
        "rows": rows,
    }
