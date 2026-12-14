"""Historical research values (static, from the report) and archive verification.

Everything in this module is copied from *Linear Regression: Two Routes, One
Experiment - Complete Scientific Report* (11 December 2026). These are
historical records, never newly computed values. Coefficient errors are
percentages; ``None`` means the report shows a dash (stopped or nonunique),
never zero error.
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

from .. import config

REPORT_TITLE = "Linear Regression: Two Routes, One Experiment - Complete Scientific Report"
REPORT_DATE = "11 December 2026"

HISTORICAL_FILES = [
    "06_identical_features",
    "10_real_wine",
    "baseline_uncorrelated",
    "real_high_correlation",
    "01_ordinary",
    "03_first_sampled_miss",
    "05_large_offset",
    "06_large_row_count",
    "07_many_features",
    "08_identical_features",
    "09_more_features_than_samples",
    "02_before_accuracy_loss",
    "02_before_one",
    "03_accuracy_loss_3_percent",
    "04_accuracy_loss_51_percent",
    "04_large_coefficient_error",
    "05_after_two",
]


def _row(file, mode, ne_err, gd_err, ne_rmse, gd_rmse):
    return {
        "file": file,
        "mode": mode,
        "ne_error_pct": ne_err,
        "gd_error_pct": gd_err,
        "ne_rmse": ne_rmse,
        "gd_rmse": gd_rmse,
    }


# Appendix A - complete common-benchmark results (68 runs = 34 rows x 2 methods).
APPENDIX_A = [
    _row("06_identical_features", "raw", None, None, None, 0.5368),
    _row("06_identical_features", "standardized", None, None, None, 0.5368),
    _row("10_real_wine", "raw", 1.069e-08, 99.99, 0.8128, 0.9231),
    _row("10_real_wine", "standardized", 3.862e-14, 2.17, 0.8128, 0.8224),
    _row("baseline_uncorrelated", "raw", 1.777e-12, 32.62, 0.9169, 0.9234),
    _row("baseline_uncorrelated", "standardized", 1.992e-15, 0.004494, 0.9169, 0.9169),
    _row("real_high_correlation", "raw", 1.069e-08, 99.99, 0.8128, 0.9231),
    _row("real_high_correlation", "standardized", 3.862e-14, 2.17, 0.8128, 0.8224),
    _row("01_ordinary", "raw", 5.668e-14, 0.003546, 0.5368, 0.5368),
    _row("01_ordinary", "standardized", 4.984e-14, 0.004281, 0.5368, 0.5368),
    _row("03_first_sampled_miss", "raw", 0.1149, 100, 0.5368, 0.5368),
    _row("03_first_sampled_miss", "standardized", 0.0188, 100, 0.5368, 0.5368),
    _row("05_large_offset", "raw", 100.1, None, 1.417, None),
    _row("05_large_offset", "standardized", 7.086e-13, 4.079, 0.5368, 0.5444),
    _row("06_large_row_count", "raw", 11.18, 100, 0.4982, 0.4982),
    _row("06_large_row_count", "standardized", 0.7322, 100, 0.4982, 0.4982),
    _row("07_many_features", "raw", 2.37e-13, 0.0162, 0.5158, 0.5157),
    _row("07_many_features", "standardized", 1.968e-13, 0.01612, 0.5158, 0.5157),
    _row("08_identical_features", "raw", None, None, None, 0.5368),
    _row("08_identical_features", "standardized", None, None, None, 0.5368),
    _row("09_more_features_than_samples", "raw", None, None, None, 9.181),
    _row("09_more_features_than_samples", "standardized", None, None, None, 13.63),
    _row("02_before_accuracy_loss", "raw", 0.003871, 100, 0.5368, 0.5368),
    _row("02_before_accuracy_loss", "standardized", 0.009929, 100, 0.5368, 0.5368),
    _row("02_before_one", "raw", 0.0912, 100, 0.5387, 0.5368),
    _row("02_before_one", "standardized", 0.06846, 100, 0.5387, 0.5368),
    _row("03_accuracy_loss_3_percent", "raw", 2.973, 100, 0.5387, 0.5368),
    _row("03_accuracy_loss_3_percent", "standardized", 0.8408, 100, 0.5387, 0.5368),
    _row("04_accuracy_loss_51_percent", "raw", 51.03, 100, 0.5401, 0.5368),
    _row("04_accuracy_loss_51_percent", "standardized", 15.13, 100, 0.5391, 0.5368),
    _row("04_large_coefficient_error", "raw", 17, 100, 0.5369, 0.5368),
    _row("04_large_coefficient_error", "standardized", 5.657, 100, 0.5368, 0.5368),
    _row("05_after_two", "raw", 62.24, 100, 0.5373, 0.5368),
    _row("05_after_two", "standardized", 48.83, 100, 0.5376, 0.5368),
]

# Table 1 - unified standardized comparison (5000 GD updates).
TABLE_1 = [
    {"case": "Ordinary", "ne_error_pct": "< 1e-9", "gd_error_pct": 0.004281, "ne_rmse": 0.53682, "gd_rmse": 0.53683},
    {"case": "Wine", "ne_error_pct": "< 1e-9", "gd_error_pct": 2.17, "ne_rmse": 0.81275, "gd_rmse": 0.82240},
    {"case": "Near-dependent (first sampled miss)", "ne_error_pct": 0.0188, "gd_error_pct": 100, "ne_rmse": 0.53682, "gd_rmse": 0.53679},
    {"case": "Extreme dependence (51% file)", "ne_error_pct": 15.13, "gd_error_pct": 100, "ne_rmse": 0.53907, "gd_rmse": 0.53676},
    {"case": "Large offset", "ne_error_pct": "< 1e-9", "gd_error_pct": 4.079, "ne_rmse": 0.53682, "gd_rmse": 0.54440},
    {"case": "100 features", "ne_error_pct": "< 1e-9", "gd_error_pct": 0.01612, "ne_rmse": 0.51577, "gd_rmse": 0.51572},
]

# Section 9 - archived standardized timing / traced-allocation measurements.
PERFORMANCE = {
    "environment": "Windows 11, Python 3.13.5, NumPy 2.5.5; BLAS threads = 1; 1 untimed + 3 timed calls; median reported",
    "rows": [
        {"case": "1,000 rows (2 features)", "ne_ms": 0.0464, "gd_ms": 118.03, "ne_mib": 0.001305, "gd_mib": 0.1717},
        {"case": "100,000 rows (2 features)", "ne_ms": 0.5659, "gd_ms": 4092.5, "ne_mib": 0.001305, "gd_mib": 1.984},
        {"case": "100 features (5,000 rows)", "ne_ms": 21.73, "gd_ms": 1167.6, "ne_mib": 0.2363, "gd_mib": 0.2464},
    ],
}

# Section 7.2 - untimed 50,000-update diagnostic (standardized).
CONVERGENCE_50K = [
    {"case": "Wine", "gd_error_pct_5000": 2.17, "gd_error_pct_50000": 4.75e-7},
    {"case": "Large offset", "gd_error_pct_5000": 4.079, "gd_error_pct_50000": 0.000549},
    {"case": "Ordinary", "gd_error_pct_5000": 0.004281, "gd_error_pct_50000": None, "note": "approached the reference (value not tabulated in the report)"},
    {"case": "Extreme dependence", "gd_error_pct_5000": 100, "gd_error_pct_50000": 100, "note": "remained approximately 100%"},
]

FINDINGS = [
    {
        "title": "Standardization fixed the large-offset direct solve",
        "body": "Raw Normal Equations had 100.062% coefficient error (RMSE 1.41746) and raw Gradient Descent reached non-finite parameters. After standardization Normal Equations matched the reference (RMSE 0.53682).",
    },
    {
        "title": "Near dependence makes coefficient recovery sensitive",
        "body": "In the 51% file, standardization reduced the Normal Equations coefficient error from 51.027% to 15.126%, while RMSE stayed near 0.54. Scaling helped but did not cure dependence.",
    },
    {
        "title": "More updates helped less extreme cases",
        "body": "With 50,000 untimed updates, Wine GD error fell from 2.17% to about 4.75e-7% and large offset from 4.079% to 0.000549%; extreme dependence stayed near 100%.",
    },
    {
        "title": "Large coefficient error need not mean poor prediction",
        "body": "Near-dependent standardized data: NE 0.0188% vs GD 100% coefficient error, yet test RMSE 0.53682 vs 0.53679 on the same rows.",
    },
    {
        "title": "Correlation alone does not prove numerical failure",
        "body": "The starting hypothesis (correlation breaks NE, GD succeeds) was revised: correlation does not automatically imply exact dependence, numerical failure, or poor prediction.",
    },
]

RANK_DEFICIENT_NOTES = [
    "Exact duplicate features: Normal Equations stopped on a zero computed pivot; standardized GD returned predictions with RMSE 0.53676 vs the reference 0.53675. No unique coefficient accuracy was assigned.",
    "20 rows / 30 features: only 16 training rows for 31 coefficients. The direct solver rejected the dimensions; standardized GD test RMSE 13.63163 vs the least-squares reference 13.85573 on four test rows.",
]


def benchmark_payload() -> dict:
    return {
        "label": "Historical report values - not recomputed",
        "source": {"title": REPORT_TITLE, "date": REPORT_DATE},
        "runs_described": 68,
        "files_described": len(HISTORICAL_FILES),
        "appendix_a": APPENDIX_A,
        "table_1": TABLE_1,
        "performance": PERFORMANCE,
        "convergence_50000": CONVERGENCE_50K,
        "findings": FINDINGS,
        "rank_deficient_notes": RANK_DEFICIENT_NOTES,
    }


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def archive_status() -> dict:
    """Verify the original archive before enabling historical replay.

    Requirements: ``data/original/manifest.json`` listing each of the 17 labels
    with ``filename``, ``sha256``, ``rows`` and ``columns``; every file present
    with a matching hash; and ``records/historical/results.json`` present.
    """
    manifest_path = config.ORIGINAL_DIR / "manifest.json"
    records_path = config.HISTORICAL_RECORDS_DIR / "results.json"
    problems: list[str] = []
    verified: list[dict] = []
    files_present = sorted(p.name for p in config.ORIGINAL_DIR.glob("*.csv")) if config.ORIGINAL_DIR.exists() else []

    if not manifest_path.exists():
        problems.append("data/original/manifest.json is missing (file names, SHA-256 hashes, shapes).")
    if not records_path.exists():
        problems.append("records/historical/results.json is missing (saved benchmark records).")

    if manifest_path.exists():
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            entries = {entry["label"]: entry for entry in manifest.get("files", [])}
        except (ValueError, KeyError, TypeError):
            entries = {}
            problems.append("manifest.json is not valid.")
        missing_labels = [label for label in HISTORICAL_FILES if label not in entries]
        if missing_labels:
            problems.append("Manifest lacks labels: " + ", ".join(missing_labels) + ".")
        for label, entry in entries.items():
            if label not in HISTORICAL_FILES:
                continue
            filename = Path(str(entry.get("filename", ""))).name
            path = config.ORIGINAL_DIR / filename
            if not filename or not path.exists():
                problems.append(f"{label}: file '{filename}' not found.")
                continue
            if _sha256(path) != str(entry.get("sha256", "")).lower():
                problems.append(f"{label}: SHA-256 does not match the manifest.")
                continue
            verified.append({"label": label, "filename": filename, "rows": entry.get("rows"), "columns": entry.get("columns")})

    available = not problems and len(verified) == len(HISTORICAL_FILES)
    return {
        "available": available,
        "status": "verified" if available else "not_installed",
        "message": (
            "Original archive verified. Historical replay is enabled."
            if available
            else "Historical archive not installed. The 17 original CSV files and records/historical/results.json "
            "were not supplied with this package, so the 68 historical runs cannot be replayed."
        ),
        "problems": problems,
        "labels": HISTORICAL_FILES,
        "verified_files": verified,
        "csv_files_found": files_present,
    }
