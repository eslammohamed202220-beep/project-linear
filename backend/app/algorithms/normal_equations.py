"""Normal Equations solved by the project's manual Gaussian Elimination.

This is a faithful port of the report's final kernel (Appendix B.5, "V3"):

* form X^T X and X^T y from the training design matrix (intercept included);
* reject fewer training rows than coefficients (no unique solution);
* Gaussian Elimination with Partial Pivoting on the augmented matrix;
* warn on small nonzero pivots (|pivot| <= eps * n * max|X^T X|) - a heuristic,
  not a rank test or an accuracy certificate;
* stop on a computed pivot that is exactly zero;
* Back Substitution.

No library solver is substituted for the elimination.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np


class NormalEquationsStopped(ValueError):
    """Raised when the documented solver refuses or cannot continue."""


@dataclass
class NormalEquationsResult:
    theta: np.ndarray
    warnings: list[str] = field(default_factory=list)
    pivot_tolerance: float = 0.0
    pivots: list[float] = field(default_factory=list)
    row_swaps: int = 0
    trace: list[dict[str, Any]] | None = None


def _snapshot(matrix: np.ndarray) -> list[list[float]]:
    return [[float(value) for value in row] for row in matrix]


def solve_normal_equations(
    X: np.ndarray, y: np.ndarray, *, record_trace: bool = False
) -> NormalEquationsResult:
    """Solve X^T X theta = X^T y with the manual elimination kernel.

    ``X`` must already contain the intercept column. ``y`` may be 1-D or a
    column vector. When ``record_trace`` is true every elimination stage is
    recorded for the teaching visual (only sensible for small systems).
    """
    X = np.asarray(X, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64).reshape(-1, 1)

    if X.ndim != 2 or X.shape[0] != y.shape[0]:
        raise NormalEquationsStopped("Design matrix and target have incompatible shapes.")

    # A unique coefficient solution needs at least as many samples as coefficients.
    if X.shape[0] < X.shape[1]:
        raise NormalEquationsStopped(
            "Fewer training samples than coefficients: no unique solution. "
            f"Samples: {X.shape[0]}; coefficients: {X.shape[1]}."
        )

    X_T = X.T
    XTX = X_T @ X
    XTY = X_T @ y

    augmented = np.hstack((XTX, XTY)).astype(np.float64)
    n = len(XTX)

    # Relative small-pivot warning threshold, not a definitive rank test.
    epsilon = np.finfo(XTX.dtype).eps
    scale = float(np.max(np.abs(XTX))) if XTX.size else 0.0
    pivot_tolerance = float(epsilon * n * scale)

    collected_warnings: list[str] = []
    pivots: list[float] = []
    row_swaps = 0
    trace: list[dict[str, Any]] | None = None
    if record_trace:
        trace = [{"stage": "augmented", "column": None, "matrix": _snapshot(augmented)}]

    # Gaussian Elimination with Partial Pivoting.
    for column in range(n):
        pivot_row = column
        for row in range(column + 1, n):
            if abs(augmented[row, column]) > abs(augmented[pivot_row, column]):
                pivot_row = row

        pivot_magnitude = float(abs(augmented[pivot_row, column]))
        if trace is not None:
            trace.append(
                {
                    "stage": "pivot",
                    "column": column,
                    "pivot_row": pivot_row,
                    "pivot_value": float(augmented[pivot_row, column]),
                    "matrix": _snapshot(augmented),
                }
            )

        if pivot_magnitude == 0:
            raise NormalEquationsStopped(
                "Zero pivot: this solver cannot compute unique coefficients."
            )

        if pivot_magnitude <= pivot_tolerance:
            collected_warnings.append(
                "Small pivot: continuing, but coefficient accuracy is uncertain. "
                f"Pivot magnitude: {pivot_magnitude:.6e}; tolerance: {pivot_tolerance:.6e}."
            )

        if pivot_row != column:
            augmented[[column, pivot_row]] = augmented[[pivot_row, column]]
            row_swaps += 1
            if trace is not None:
                trace.append(
                    {
                        "stage": "swap",
                        "column": column,
                        "rows": [column, pivot_row],
                        "matrix": _snapshot(augmented),
                    }
                )

        pivots.append(float(augmented[column, column]))

        for row in range(column + 1, n):
            factor = augmented[row, column] / augmented[column, column]
            augmented[row, column:] -= factor * augmented[column, column:]
            augmented[row, column] = 0.0

        if trace is not None:
            trace.append(
                {"stage": "eliminate", "column": column, "matrix": _snapshot(augmented)}
            )

    # Back Substitution.
    theta = np.zeros(n)
    for row in range(n - 1, -1, -1):
        known_sum = 0.0
        for column in range(row + 1, n):
            known_sum += augmented[row, column] * theta[column]
        theta[row] = (augmented[row, n] - known_sum) / augmented[row, row]
        if trace is not None:
            trace.append(
                {
                    "stage": "back_substitution",
                    "row": row,
                    "value": float(theta[row]),
                    "theta": [float(v) for v in theta],
                }
            )

    if not np.all(np.isfinite(theta)):
        raise NormalEquationsStopped("Back Substitution produced non-finite coefficients.")

    return NormalEquationsResult(
        theta=theta,
        warnings=collected_warnings,
        pivot_tolerance=pivot_tolerance,
        pivots=pivots,
        row_swaps=row_swaps,
        trace=trace,
    )
