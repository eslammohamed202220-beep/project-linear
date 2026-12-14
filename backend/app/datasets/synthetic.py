"""Deterministic synthetic data generator (report Appendix B.7 ``generate``).

Construction for the controlled dependence experiment:

    x2 = rho * x1 + sqrt(1 - rho^2) * z,     y = 5 + 2 x1 + 3 x2 + eps

where x1 and z are zero-mean, unit-spread, exactly orthogonal columns and
eps ~ N(0, noise_sd^2). For p features the generating weights are
linspace(2, 3, p) (so p = 2 gives 2 and 3). Optional scale/offset are applied
to the second feature exactly as in the report's generator (the only feature
when p = 1). The draw order follows the report so that a seed and parameter
set reproduce the same matrix.

Generated data are labelled "New synthetic dataset". They are not claimed to
reproduce any archived historical CSV.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass
class SyntheticParams:
    n_rows: int = 1000
    n_features: int = 2
    rho: float = 0.0
    noise_sd: float = 0.5
    scale: float = 1.0
    offset: float = 0.0
    seed: int = 42


@dataclass
class SyntheticData:
    features: np.ndarray  # (n, p)
    target: np.ndarray  # (n,)
    generating_coefficients: list[float]  # [intercept, w...] in stored (scaled/offset) units
    column_names: list[str]


def generate_synthetic(params: SyntheticParams) -> SyntheticData:
    n, p = params.n_rows, params.n_features
    if n < 10:
        raise ValueError("At least 10 rows are required.")
    if p < 1:
        raise ValueError("At least one feature is required.")
    if not -1.0 <= params.rho <= 1.0:
        raise ValueError("Dependence rho must lie in [-1, 1].")
    if params.noise_sd < 0:
        raise ValueError("Noise standard deviation must be non-negative.")
    if params.scale == 0:
        raise ValueError("Feature scale must be nonzero.")

    rng = np.random.default_rng(params.seed)
    features = rng.normal(size=(n, p))
    features -= features.mean(0)
    features /= features.std(0)
    if p >= 2:
        # Orthogonalize the second baseline column for exact full-data correlation.
        features[:, 1] -= features[:, 0] * (features[:, 0] @ features[:, 1]) / (
            features[:, 0] @ features[:, 0]
        )
        features[:, 1] /= features[:, 1].std()
        features[:, 1] = params.rho * features[:, 0] + np.sqrt(1 - params.rho**2) * features[:, 1]
    weights = np.linspace(2.0, 3.0, p)
    target = 5 + features @ weights + rng.normal(0, params.noise_sd, n)

    k = 1 if p >= 2 else 0
    features[:, k] = features[:, k] * params.scale + params.offset
    true = np.r_[5 - weights[k] * params.offset / params.scale, weights]
    true[k + 1] /= params.scale

    names = [f"feature_{i + 1}" for i in range(p)]
    return SyntheticData(features, target, [float(v) for v in true], names + ["target"])
