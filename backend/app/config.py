"""Filesystem locations and safety limits."""
from __future__ import annotations

import os
from pathlib import Path

PROJECT_ROOT = Path(os.environ.get("PROJECT_LINEAR_ROOT", Path(__file__).resolve().parents[2]))

_IS_VERCEL = bool(os.environ.get("VERCEL"))
_DEFAULT_DATA = Path("/tmp/project_linear/data") if _IS_VERCEL else PROJECT_ROOT / "data"
_DEFAULT_RECORDS = Path("/tmp/project_linear/records") if _IS_VERCEL else PROJECT_ROOT / "records"

DATA_DIR = Path(os.environ.get("PROJECT_LINEAR_DATA_DIR", _DEFAULT_DATA))
RECORDS_DIR = Path(os.environ.get("PROJECT_LINEAR_RECORDS_DIR", _DEFAULT_RECORDS))

ORIGINAL_DIR = DATA_DIR / "original"
SYNTHETIC_DIR = DATA_DIR / "synthetic"
UPLOADS_DIR = DATA_DIR / "uploads"
PUBLIC_DIR = DATA_DIR / "public"
HISTORICAL_RECORDS_DIR = RECORDS_DIR / "historical"
NEW_EXPERIMENTS_DIR = RECORDS_DIR / "new_experiments"

# Upload limits.
MAX_UPLOAD_BYTES = int(os.environ.get("PROJECT_LINEAR_MAX_UPLOAD_BYTES", 15 * 1024 * 1024))
MAX_ROWS = int(os.environ.get("PROJECT_LINEAR_MAX_ROWS", 200_000))
MAX_COLUMNS = int(os.environ.get("PROJECT_LINEAR_MAX_COLUMNS", 200))
MIN_ROWS = 10  # The report's shared runner skipped files with fewer than ten rows.

# Experiment limits (bounded compute: rows * coefficients * updates).
MAX_GD_UPDATES = 100_000
MAX_GD_WORK = 2_500_000_000
MAX_EXTENDED_UPDATES = 200_000

# Chart payload limit; metrics always use every row.
MAX_CHART_POINTS = 4_000

CORS_ORIGINS = [
    origin.strip()
    for origin in os.environ.get(
        "PROJECT_LINEAR_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]


def ensure_directories() -> None:
    for directory in (
        ORIGINAL_DIR,
        SYNTHETIC_DIR,
        UPLOADS_DIR,
        PUBLIC_DIR,
        HISTORICAL_RECORDS_DIR,
        NEW_EXPERIMENTS_DIR,
    ):
        directory.mkdir(parents=True, exist_ok=True)
