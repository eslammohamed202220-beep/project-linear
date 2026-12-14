"""Reference solutions: diagnostics, not a third competing algorithm.

* Unique problems with at most two features: the Normal Equations are formed
  and solved in Decimal arithmetic at 80 digits and checked at 110 digits
  (report B.6). ``Decimal.from_float`` preserves the stored binary inputs.
* Wider or nonunique systems: ``numpy.linalg.lstsq`` directly on X with its
  numerical rank cutoff. For nonunique systems this minimum-norm vector is one
  possible solution and is never used to score coefficient accuracy.

References are fitted on training rows only.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, localcontext

import numpy as np


class ReferenceError_(ValueError):
    pass


def decimal_reference(X: np.ndarray, y: np.ndarray, precision: int = 80) -> np.ndarray:
    with localcontext() as context:
        context.prec = precision
        size = X.shape[1]
        gram = [[Decimal(0) for _ in range(size + 1)] for _ in range(size)]
        for values, target in zip(X, np.asarray(y).reshape(-1)):
            row = [Decimal.from_float(float(value)) for value in values]
            target_d = Decimal.from_float(float(target))
            for i in range(size):
                row_i = row[i]
                gram_i = gram[i]
                for j in range(size):
                    gram_i[j] += row_i * row[j]
                gram_i[size] += row_i * target_d
        for column in range(size):
            pivot = max(range(column, size), key=lambda r: abs(gram[r][column]))
            if gram[pivot][column] == 0:
                raise ReferenceError_("Reference system is singular.")
            gram[column], gram[pivot] = gram[pivot], gram[column]
            for row in range(column + 1, size):
                factor = gram[row][column] / gram[column][column]
                for j in range(column, size + 1):
                    gram[row][j] -= factor * gram[column][j]
        theta = [Decimal(0)] * size
        for row in range(size - 1, -1, -1):
            known = sum((gram[row][j] * theta[j] for j in range(row + 1, size)), Decimal(0))
            theta[row] = (gram[row][size] - known) / gram[row][row]
        return np.array([float(value) for value in theta])


@dataclass
class Reference:
    theta: np.ndarray
    kind: str
    unique: bool
    precision_check_passed: bool | None
    numerical_rank: int


@dataclass
class Identifiability:
    unique: bool
    reasons: list[str]
    numerical_rank: int
    coefficients: int


def assess_identifiability(X: np.ndarray, raw_features: np.ndarray) -> Identifiability:
    """Decide whether the training problem has a unique coefficient vector.

    ``X`` is the transformed training design matrix (intercept first);
    ``raw_features`` are the untransformed training feature columns.
    """
    m, p = X.shape
    reasons: list[str] = []
    if m < p:
        reasons.append(
            f"Fewer training rows ({m}) than coefficients ({p}): infinitely many solutions."
        )
    n_features = raw_features.shape[1]
    for i in range(n_features):
        column = raw_features[:, i]
        if m > 0 and np.all(column == column[0]):
            reasons.append(
                f"Feature {i + 1} is constant on the training rows and duplicates the intercept direction."
            )
        for j in range(i + 1, n_features):
            if np.array_equal(column, raw_features[:, j]):
                reasons.append(f"Features {i + 1} and {j + 1} are exact duplicates.")
    rank = int(np.linalg.matrix_rank(X)) if m and p else 0
    if rank < p and not reasons:
        reasons.append(
            f"Numerical rank {rank} is below the {p} coefficients (NumPy SVD rank cutoff)."
        )
    return Identifiability(unique=not reasons, reasons=reasons, numerical_rank=rank, coefficients=p)


def compute_reference(X: np.ndarray, y: np.ndarray, identifiability: Identifiability) -> Reference:
    if identifiability.unique and X.shape[1] <= 3:
        try:
            ref = decimal_reference(X, y, 80)
            check = decimal_reference(X, y, 110)
            return Reference(
                theta=ref,
                kind="Decimal Normal Equations at 80 digits, checked at 110 digits, on stored float64 training data",
                unique=True,
                precision_check_passed=bool(np.array_equal(ref, check)),
                numerical_rank=identifiability.numerical_rank,
            )
        except ReferenceError_:
            pass  # Exactly singular in high precision; fall back to least squares below.
    theta = np.linalg.lstsq(X, np.asarray(y).reshape(-1), rcond=None)[0]
    return Reference(
        theta=theta,
        kind=(
            "NumPy direct least squares on X (numerical rank cutoff)"
            if identifiability.unique
            else "NumPy minimum-norm least squares on X - one possible solution, not a unique truth"
        ),
        unique=identifiability.unique,
        precision_check_passed=None,
        numerical_rank=identifiability.numerical_rank,
    )
