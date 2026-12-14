"""True Batch Gradient Descent, ported from the report's shared runner (B.11).

For every update the residual r = F w + b 1 - y is computed from the current
parameters, then both gradients

    g_w = (2/m) F^T r,     g_b = 2 mean(r)

are evaluated before either parameter changes:

    w <- w - alpha g_w,    b <- b - alpha g_b.

The scalar training loss stored in the history is the mean squared error
*before* each update (exactly as in the report). Non-finite parameters stop
the run and are reported; they are never silently replaced.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np


class GradientDescentStopped(FloatingPointError):
    """Raised when the parameters become non-finite."""

    def __init__(self, message: str, iteration: int, history: list[float]):
        super().__init__(message)
        self.iteration = iteration
        self.history = history


@dataclass
class GradientDescentResult:
    theta: np.ndarray  # [b, w_1, ..., w_p]
    history: list[float]
    updates: int
    snapshots: list[dict] = field(default_factory=list)


def _snapshot_iterations(updates: int, count: int = 60) -> set[int]:
    if updates <= 0:
        return {0}
    points = np.unique(np.round(np.geomspace(1, updates, num=min(count, updates))).astype(int))
    return {0, *(int(p) for p in points), updates}


def batch_gradient_descent(
    X: np.ndarray,
    y: np.ndarray,
    *,
    learning_rate: float = 0.001,
    updates: int = 5000,
    record_history: bool = True,
    record_snapshots: bool = False,
) -> GradientDescentResult:
    """Run Batch Gradient Descent. ``X`` contains the intercept column first."""
    X = np.asarray(X, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64).reshape(-1)
    m, p = X.shape
    if m == 0:
        raise ValueError("Gradient Descent needs at least one training row.")

    F = X[:, 1:]
    w = np.zeros(p - 1)
    b = 0.0
    history: list[float] = []
    snapshot_at = _snapshot_iterations(updates) if record_snapshots else set()
    snapshots: list[dict] = []

    with np.errstate(over="ignore", invalid="ignore"):
        for i in range(updates):
            e = F @ w + b - y
            if record_history:
                history.append(float(np.mean(e**2)))
            if record_snapshots and i in snapshot_at:
                snapshots.append(
                    {"iteration": i, "intercept": float(b), "weights": [float(v) for v in w]}
                )
            dw = (2 / m) * (F.T @ e)
            db = 2 * np.mean(e)
            w = w - learning_rate * dw
            b = b - learning_rate * db
            if not np.isfinite(b) or not np.all(np.isfinite(w)):
                raise GradientDescentStopped(
                    f"Nonfinite parameters at iteration {i + 1}", i + 1, history
                )

    if record_snapshots:
        snapshots.append(
            {"iteration": updates, "intercept": float(b), "weights": [float(v) for v in w]}
        )

    return GradientDescentResult(
        theta=np.r_[b, w], history=history, updates=updates, snapshots=snapshots
    )
