"""Shared split, training-only preprocessing and evaluation metrics."""
from __future__ import annotations

import random
from dataclasses import dataclass, field

import numpy as np


@dataclass(frozen=True)
class Split:
    train_indices: list[int]
    test_indices: list[int]
    seed: int
    train_ratio: float


def shared_split(n_rows: int, *, train_ratio: float = 0.8, seed: int = 42) -> Split:
    """The report's protocol: shuffle zero-based indices with ``random.Random(seed)``
    and take the first floor(train_ratio * N) for training, the rest for testing.

    This is deliberately *not* scikit-learn's splitter; the two random-number
    implementations do not yield the same rows for the same seed.
    """
    if not 0 < train_ratio < 1:
        raise ValueError("train_ratio must be between 0 and 1.")
    indices = list(range(n_rows))
    random.Random(seed).shuffle(indices)
    cut = int(train_ratio * n_rows)
    if cut < 1 or cut >= n_rows:
        raise ValueError(
            f"A {train_ratio:.0%} split of {n_rows} rows leaves an empty training or test set."
        )
    return Split(indices[:cut], indices[cut:], seed, train_ratio)


@dataclass
class Preprocessing:
    mode: str  # "raw" | "standardized"
    means: np.ndarray
    stds: np.ndarray
    warnings: list[str] = field(default_factory=list)
    zero_variance_features: list[int] = field(default_factory=list)


def fit_preprocessing(train_features: np.ndarray, mode: str) -> Preprocessing:
    """Fit scaling statistics on *training features only*.

    Standardization uses the population standard deviation (ddof=0). A feature
    with zero training variance keeps divisor 1 (it is centred to zero) and the
    decision is recorded; the target and intercept are never scaled.
    """
    p = train_features.shape[1]
    if mode == "raw":
        return Preprocessing("raw", np.zeros(p), np.ones(p))
    if mode != "standardized":
        raise ValueError("Scaling must be 'raw' or 'standardized'.")
    means = train_features.mean(axis=0)
    stds = train_features.std(axis=0)
    zero = [int(i) for i in np.flatnonzero(stds == 0)]
    warnings: list[str] = []
    if zero:
        stds = stds.copy()
        stds[stds == 0] = 1.0
        warnings.append(
            "Zero training standard deviation for feature(s) "
            + ", ".join(str(i + 1) for i in zero)
            + ": divisor set to 1 (column centred only) to avoid division by zero."
        )
    return Preprocessing("standardized", means, stds, warnings, zero)


def design_matrix(features: np.ndarray, prep: Preprocessing) -> np.ndarray:
    transformed = (features - prep.means) / prep.stds
    return np.ascontiguousarray(
        np.column_stack([np.ones(len(features)), transformed]), dtype=np.float64
    )


def to_raw_coordinates(theta: np.ndarray, prep: Preprocessing) -> np.ndarray:
    """Express standardized-coordinate coefficients in original feature units."""
    weights = theta[1:] / prep.stds
    intercept = theta[0] - float(np.sum(theta[1:] * prep.means / prep.stds))
    return np.r_[intercept, weights]


def relative_coefficient_error(theta: np.ndarray, reference: np.ndarray) -> float | None:
    norm = float(np.linalg.norm(reference))
    if norm == 0.0:
        return None
    return float(np.linalg.norm(theta - reference) / norm)


def regression_metrics(
    X: np.ndarray,
    T: np.ndarray,
    y: np.ndarray,
    yt: np.ndarray,
    theta: np.ndarray,
    reference: np.ndarray,
    score_coefficients: bool,
) -> dict:
    """Metrics recomputed from the final parameters on fixed rows."""
    train_residual = X @ theta - y
    predictions = T @ theta
    test_error = predictions - yt
    test_mse = float(np.mean(test_error**2))
    ss_tot = float(np.sum((yt - yt.mean()) ** 2))
    r2 = None if ss_tot == 0 else float(1 - np.sum(test_error**2) / ss_tot)
    coef_error = relative_coefficient_error(theta, reference) if score_coefficients else None
    return {
        "train_mse": float(np.mean(train_residual**2)),
        "gradient_norm": float(np.linalg.norm(2 / len(y) * (X.T @ train_residual))),
        "test_mse": test_mse,
        "test_rmse": float(np.sqrt(test_mse)),
        "test_mae": float(np.mean(np.abs(test_error))),
        "test_r2": r2,
        "relative_coefficient_error": coef_error,
        "prediction_difference_rmse": float(np.sqrt(np.mean((predictions - T @ reference) ** 2))),
    }
