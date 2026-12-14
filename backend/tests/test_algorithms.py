import random
import warnings

import numpy as np
import pytest

from app.algorithms.gradient_descent import GradientDescentStopped, batch_gradient_descent
from app.algorithms.normal_equations import NormalEquationsStopped, solve_normal_equations
from app.algorithms.reference import assess_identifiability, compute_reference, decimal_reference
from app.core.protocol import (
    design_matrix,
    fit_preprocessing,
    regression_metrics,
    relative_coefficient_error,
    shared_split,
    to_raw_coordinates,
)
from app.datasets.synthetic import SyntheticParams, generate_synthetic


def test_known_answer_example():
    X = np.array([[1.0, 1.0], [1.0, 2.0], [1.0, 3.0]])
    y = np.array([[2.0], [3.0], [5.0]])
    theta = solve_normal_equations(X, y).theta
    assert np.allclose(theta, [1 / 3, 1.5], atol=1e-14)


def test_partial_pivoting_swaps_rows_and_traces():
    X = np.array([[1.0, 10.0], [1.0, 20.0], [1.0, 30.0]])
    y = np.array([1.0, 2.0, 3.5])
    result = solve_normal_equations(X, y, record_trace=True)
    assert result.row_swaps == 1  # X^T X = [[3,60],[60,1400]] -> 60 > 3 pivots
    assert any(step["stage"] == "swap" for step in result.trace)
    assert np.allclose(result.theta, np.linalg.lstsq(X, y, rcond=None)[0])


def test_zero_pivot_stops_for_exact_duplicates():
    x = np.arange(10, dtype=float)
    X = np.column_stack([np.ones(10), x, x])
    with pytest.raises(NormalEquationsStopped, match="Zero pivot"):
        solve_normal_equations(X, 2 * x + 1)


def test_fewer_rows_than_coefficients_rejected():
    X = np.column_stack([np.ones(3), np.random.default_rng(0).normal(size=(3, 4))])
    with pytest.raises(NormalEquationsStopped, match="Fewer training samples"):
        solve_normal_equations(X, np.ones(3))


def test_small_pivot_warns_but_returns():
    # X^T X has scale ~ 2 and exact second pivot 5e-17, strictly between 0 and eps*2*2 (~8.88e-16).
    X = np.array([[1.0, 0.0], [1.0, 1e-8]])
    y = np.array([1.0, 2.0])
    result = solve_normal_equations(X, y)
    assert result.warnings and "Small pivot" in result.warnings[0]
    assert np.all(np.isfinite(result.theta))


def test_gradient_descent_update_order_matches_manual_loop():
    rng = np.random.default_rng(2)
    F = rng.normal(size=(50, 2))
    y = 1 + F @ np.array([2.0, -1.0]) + rng.normal(0, 0.1, 50)
    X = np.column_stack([np.ones(50), F])
    res = batch_gradient_descent(X, y, learning_rate=0.01, updates=300)
    w, b = np.zeros(2), 0.0
    for _ in range(300):
        r = F @ w + b - y
        gw, gb = (2 / 50) * F.T @ r, 2 * r.mean()
        w, b = w - 0.01 * gw, b - 0.01 * gb
    assert np.allclose(res.theta, np.r_[b, w], rtol=0, atol=1e-15)
    assert len(res.history) == 300
    assert res.history[0] == pytest.approx(np.mean(y**2))  # w=b=0 initially


def test_gradient_descent_converges_to_normal_equations():
    X = np.array([[1.0, 1.0], [1.0, 2.0], [1.0, 3.0]])
    y = np.array([2.0, 3.0, 5.0])
    res = batch_gradient_descent(X, y, learning_rate=0.05, updates=20000)
    assert np.allclose(res.theta, [1 / 3, 1.5], atol=1e-8)


def test_gradient_descent_nonfinite_stops():
    X = np.column_stack([np.ones(20), np.linspace(0, 1e6, 20)])
    with pytest.raises(GradientDescentStopped, match="Nonfinite"):
        batch_gradient_descent(X, np.ones(20), learning_rate=0.001, updates=5000)


def test_shared_split_matches_python_random():
    split = shared_split(100, train_ratio=0.8, seed=42)
    expected = list(range(100))
    random.Random(42).shuffle(expected)
    assert split.train_indices == expected[:80]
    assert split.test_indices == expected[80:]
    assert sorted(split.train_indices + split.test_indices) == list(range(100))


def test_split_floor_and_empty_sets():
    assert len(shared_split(11, train_ratio=0.8).train_indices) == 8  # floor(8.8)
    with pytest.raises(ValueError):
        shared_split(1, train_ratio=0.8)


def test_standardization_uses_training_rows_only():
    F = np.array([[1.0], [2.0], [3.0], [1000.0]])
    train = F[:3]
    prep = fit_preprocessing(train, "standardized")
    assert prep.means[0] == pytest.approx(2.0)
    assert prep.stds[0] == pytest.approx(np.std([1, 2, 3]))  # population std, no test leakage
    T = design_matrix(F[3:], prep)
    assert T[0, 0] == 1.0  # intercept not scaled
    assert T[0, 1] == pytest.approx((1000 - 2) / np.std([1, 2, 3]))


def test_zero_variance_feature_handled_explicitly():
    F = np.column_stack([np.ones(10), np.arange(10.0)])
    prep = fit_preprocessing(F, "standardized")
    assert prep.stds[0] == 1.0 and prep.zero_variance_features == [0]
    assert prep.warnings


def test_raw_coordinate_conversion_preserves_predictions():
    rng = np.random.default_rng(3)
    F = rng.normal(5, 3, size=(30, 2))
    prep = fit_preprocessing(F, "standardized")
    theta = np.array([1.0, 2.0, -0.5])
    raw = to_raw_coordinates(theta, prep)
    assert np.allclose(design_matrix(F, prep) @ theta, np.column_stack([np.ones(30), F]) @ raw)


def test_decimal_reference_precision_check():
    rng = np.random.default_rng(4)
    X = np.column_stack([np.ones(40), rng.normal(size=(40, 2))])
    y = X @ np.array([5.0, 2.0, 3.0]) + rng.normal(0, 0.5, 40)
    a, b = decimal_reference(X, y, 80), decimal_reference(X, y, 110)
    assert np.array_equal(a, b)
    assert np.allclose(a, np.linalg.lstsq(X, y, rcond=None)[0])


def test_nonunique_systems_receive_no_coefficient_error():
    x = np.arange(20, dtype=float)
    F = np.column_stack([x, x])
    X = np.column_stack([np.ones(20), F])
    ident = assess_identifiability(X, F)
    assert not ident.unique and "exact duplicates" in ident.reasons[0]
    ref = compute_reference(X, 3 * x, ident)
    assert "minimum-norm" in ref.kind
    m = regression_metrics(X, X, 3 * x, 3 * x, np.array([0, 1.5, 1.5]), ref.theta, ident.unique)
    assert m["relative_coefficient_error"] is None


def test_zero_reference_norm_is_safe():
    assert relative_coefficient_error(np.ones(2), np.zeros(2)) is None


def test_r2_undefined_for_constant_target():
    X = np.column_stack([np.ones(5), np.arange(5.0)])
    m = regression_metrics(X, X, np.full(5, 2.0), np.full(5, 2.0), np.array([2.0, 0.0]), np.array([2.0, 0.0]), True)
    assert m["test_r2"] is None


def test_synthetic_is_reproducible_and_matches_report_construction():
    params = SyntheticParams(n_rows=1000, n_features=2, rho=0.9, noise_sd=0.5, seed=7)
    a, b = generate_synthetic(params), generate_synthetic(params)
    assert np.array_equal(a.features, b.features) and np.array_equal(a.target, b.target)
    corr = np.corrcoef(a.features[:, 0], a.features[:, 1])[0, 1]
    assert corr == pytest.approx(0.9, abs=1e-12)  # exact full-data correlation
    assert a.generating_coefficients == [5.0, 2.0, 3.0]


def test_synthetic_offset_coefficients():
    data = generate_synthetic(SyntheticParams(n_rows=500, n_features=2, noise_sd=0.0, scale=10.0, offset=1000.0))
    X = np.column_stack([np.ones(500), data.features])
    assert np.allclose(X @ np.array(data.generating_coefficients), data.target)


def test_unique_problem_end_to_end_metrics():
    data = generate_synthetic(SyntheticParams(n_rows=400, n_features=2, rho=0.3))
    split = shared_split(400)
    tr, te = np.array(split.train_indices), np.array(split.test_indices)
    prep = fit_preprocessing(data.features[tr], "standardized")
    X, T = design_matrix(data.features[tr], prep), design_matrix(data.features[te], prep)
    y, yt = data.target[tr], data.target[te]
    ident = assess_identifiability(X, data.features[tr])
    ref = compute_reference(X, y, ident)
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        theta = solve_normal_equations(X, y).theta
    m = regression_metrics(X, T, y, yt, theta, ref.theta, True)
    assert m["relative_coefficient_error"] < 1e-12
    assert m["gradient_norm"] < 1e-9
