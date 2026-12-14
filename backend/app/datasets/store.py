"""Dataset registry: synthetic, uploaded, public and (verified) historical datasets.

Each stored dataset is a CSV file plus a JSON metadata file with the same id.
Identifiers are generated server-side; client filenames are never used as paths.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import re
import threading
import uuid
import zipfile
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

import numpy as np

from .. import config
from . import historical
from .csv_validation import CsvValidationError, ParsedCsv, decode_bytes, parse_csv_text
from .synthetic import SyntheticParams, generate_synthetic

_lock = threading.Lock()
_ID_PATTERN = re.compile(r"^[a-z0-9_]{1,64}$")
_cache: dict[str, tuple[float, ParsedCsv]] = {}


class DatasetNotFound(LookupError):
    pass


class DatasetInputError(ValueError):
    def __init__(self, message: str, details: list[str] | None = None):
        super().__init__(message)
        self.details = details or []


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _safe_display_name(name: str, fallback: str) -> str:
    base = Path((name or "").replace("\\", "/")).name
    cleaned = re.sub(r"[^A-Za-z0-9 _.\-()]", "", base).strip()
    cleaned = re.sub(r"\.csv$", "", cleaned, flags=re.IGNORECASE)
    cleaned = cleaned.replace("..", "").strip(" .")
    return cleaned[:80] or fallback


def _directory_for(source_type: str) -> Path:
    return {
        "synthetic": config.SYNTHETIC_DIR,
        "upload": config.UPLOADS_DIR,
        "public": config.PUBLIC_DIR,
    }[source_type]


def _write_dataset(source_type: str, dataset_id: str, csv_text: str, metadata: dict) -> dict:
    directory = _directory_for(source_type)
    directory.mkdir(parents=True, exist_ok=True)
    csv_path = directory / f"{dataset_id}.csv"
    meta_path = directory / f"{dataset_id}.json"
    data = csv_text.encode("utf-8")
    metadata["sha256"] = hashlib.sha256(data).hexdigest()
    metadata["bytes"] = len(data)
    with _lock:
        csv_path.write_bytes(data)
        tmp = meta_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
        tmp.replace(meta_path)
    return metadata


def _base_metadata(dataset_id: str, name: str, source_type: str, parsed: ParsedCsv) -> dict:
    usable = [p.name for p in parsed.profiles if p.usable]
    target = usable[-1] if usable else None
    features = [c for c in usable if c != target]
    return {
        "id": dataset_id,
        "name": name,
        "source_type": source_type,
        "created_at": _now(),
        "rows": len(parsed.rows),
        "columns": [p.to_dict() for p in parsed.profiles],
        "delimiter": parsed.delimiter,
        "default_target": target,
        "default_features": features[:2] if source_type == "public" else features,
        "warnings": parsed.warnings,
    }


# ---------------------------------------------------------------- uploads

def save_upload(filename: str, data: bytes, display_name: str | None = None) -> dict:
    if len(data) > config.MAX_UPLOAD_BYTES:
        raise DatasetInputError(
            f"File too large: {len(data) / 2**20:.1f} MiB (limit {config.MAX_UPLOAD_BYTES / 2**20:.0f} MiB)."
        )
    if not data:
        raise DatasetInputError("The uploaded file is empty.")
    try:
        text = decode_bytes(data)
        parsed = parse_csv_text(text)
    except CsvValidationError as exc:
        raise DatasetInputError(str(exc), exc.details) from None
    dataset_id = "up_" + uuid.uuid4().hex[:12]
    name = _safe_display_name(display_name or filename, "Uploaded dataset")
    metadata = _base_metadata(dataset_id, name, "upload", parsed)
    metadata["label"] = "Uploaded dataset"
    # Store the decoded original text unchanged (normalised to UTF-8 without BOM).
    return _write_dataset("upload", dataset_id, text, metadata)


# ---------------------------------------------------------------- synthetic

def synthetic_csv(params: SyntheticParams) -> tuple[str, list[float]]:
    data = generate_synthetic(params)
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(data.column_names)
    for features, target in zip(data.features, data.target):
        writer.writerow([repr(float(v)) for v in features] + [repr(float(target))])
    return buffer.getvalue(), data.generating_coefficients


def save_synthetic(params: SyntheticParams, display_name: str | None = None) -> dict:
    text, coefficients = synthetic_csv(params)
    parsed = parse_csv_text(text)
    dataset_id = "syn_" + uuid.uuid4().hex[:12]
    default = f"Synthetic p={params.n_features} rho={params.rho:g} n={params.n_rows} seed={params.seed}"
    metadata = _base_metadata(dataset_id, _safe_display_name(display_name or "", default), "synthetic", parsed)
    metadata["label"] = "New synthetic dataset"
    metadata["default_target"] = "target"
    metadata["default_features"] = [f"feature_{i + 1}" for i in range(params.n_features)]
    metadata["generation"] = {
        "generator": "report Appendix B.7 construction (numpy.random.default_rng)",
        "numpy_version": np.__version__,
        "parameters": asdict(params),
        "generating_coefficients": coefficients,
        "formula": "x2 = rho*x1 + sqrt(1-rho^2)*z;  y = 5 + sum_j w_j x_j + eps,  w = linspace(2,3,p)",
        "scale_offset_applied_to": "feature_2" if params.n_features >= 2 else "feature_1",
        "note": "Not a reproduction of any archived historical CSV.",
    }
    return _write_dataset("synthetic", dataset_id, text, metadata)


def verify_synthetic(dataset_id: str) -> dict:
    meta = get_metadata(dataset_id)
    if meta["source_type"] != "synthetic":
        raise DatasetInputError("Only synthetic datasets can be regenerated.")
    params = SyntheticParams(**meta["generation"]["parameters"])
    text, _ = synthetic_csv(params)
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    return {"dataset_id": dataset_id, "stored_sha256": meta["sha256"], "regenerated_sha256": digest, "identical": digest == meta["sha256"]}


# ---------------------------------------------------------------- public datasets

PUBLIC_CATALOG = {
    "wine_quality_red": {
        "title": "Wine Quality (red)",
        "citation": "P. Cortez, A. Cerdeira, F. Almeida, T. Matos, J. Reis. Wine Quality. UCI Machine Learning Repository.",
        "doi": "https://doi.org/10.24432/C56S3T",
        "url": "https://archive.ics.uci.edu/static/public/186/wine+quality.zip",
        "member": "winequality-red.csv",
        "default_target": "quality",
        "default_features": ["residual sugar", "sulphates"],
        "notes": "The report's examples used residual sugar with sulphates or density, target quality.",
    },
    "wine_quality_white": {
        "title": "Wine Quality (white)",
        "citation": "P. Cortez, A. Cerdeira, F. Almeida, T. Matos, J. Reis. Wine Quality. UCI Machine Learning Repository.",
        "doi": "https://doi.org/10.24432/C56S3T",
        "url": "https://archive.ics.uci.edu/static/public/186/wine+quality.zip",
        "member": "winequality-white.csv",
        "default_target": "quality",
        "default_features": ["residual sugar", "density"],
        "notes": "Second colour variant of the same UCI dataset.",
    },
    "parkinsons_telemonitoring": {
        "title": "Parkinsons Telemonitoring",
        "citation": "A. Tsanas, M. Little. Parkinsons Telemonitoring. UCI Machine Learning Repository.",
        "doi": "https://doi.org/10.24432/C5ZS3N",
        "url": "https://archive.ics.uci.edu/static/public/189/parkinsons+telemonitoring.zip",
        "member": "parkinsons_updrs.data",
        "default_target": "total_UPDRS",
        "default_features": ["Shimmer", "Shimmer(dB)"],
        "notes": "Repeated subjects and interpolated clinical scores: a row-level split does not justify clinical claims.",
    },
}


def public_catalog() -> list[dict]:
    installed = {m.get("public_key"): m for m in _iter_metadata(config.PUBLIC_DIR)}
    out = []
    for key, entry in PUBLIC_CATALOG.items():
        meta = installed.get(key)
        out.append({"key": key, **entry, "installed": meta is not None, "dataset_id": meta["id"] if meta else None})
    return out


def import_public(key: str) -> dict:
    entry = PUBLIC_CATALOG.get(key)
    if entry is None:
        raise DatasetInputError("Unknown public dataset.")
    for meta in _iter_metadata(config.PUBLIC_DIR):
        if meta.get("public_key") == key:
            return meta
    try:
        request = Request(entry["url"], headers={"User-Agent": "project-linear/1.0"})
        with urlopen(request, timeout=60) as response:  # noqa: S310 - fixed https URL from catalog
            archive = response.read(60 * 2**20 + 1)
    except (URLError, TimeoutError, OSError) as exc:
        raise DatasetInputError(
            "Could not download the dataset from the UCI repository. Check the network connection and retry.",
            [type(exc).__name__],
        ) from None
    if len(archive) > 60 * 2**20:
        raise DatasetInputError("Downloaded archive exceeds the 60 MiB safety limit.")
    try:
        with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
            member = next((n for n in bundle.namelist() if Path(n).name == entry["member"]), None)
            if member is None:
                raise DatasetInputError(f"Archive does not contain {entry['member']}.")
            raw = bundle.read(member)
    except zipfile.BadZipFile:
        raise DatasetInputError("The downloaded file is not a valid ZIP archive.") from None
    try:
        text = decode_bytes(raw)
        parsed = parse_csv_text(text)
    except CsvValidationError as exc:
        raise DatasetInputError(str(exc), exc.details) from None
    dataset_id = "pub_" + key
    metadata = _base_metadata(dataset_id, entry["title"], "public", parsed)
    names = {p.name for p in parsed.profiles if p.usable}
    if entry["default_target"] in names:
        metadata["default_target"] = entry["default_target"]
    defaults = [f for f in entry["default_features"] if f in names]
    if defaults:
        metadata["default_features"] = defaults
    metadata.update(
        {
            "label": "Public real-world dataset",
            "public_key": key,
            "provenance": {
                "url": entry["url"],
                "member": entry["member"],
                "archive_sha256": hashlib.sha256(archive).hexdigest(),
                "member_sha256": hashlib.sha256(raw).hexdigest(),
                "retrieved_at": _now(),
                "citation": entry["citation"],
                "doi": entry["doi"],
                "notes": entry["notes"],
            },
        }
    )
    return _write_dataset("public", dataset_id, text, metadata)


# ---------------------------------------------------------------- registry

def _iter_metadata(directory: Path):
    if not directory.exists():
        return
    for path in sorted(directory.glob("*.json")):
        try:
            yield json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue


def _historical_metadata() -> list[dict]:
    status = historical.archive_status()
    if not status["available"]:
        return []
    out = []
    for entry in status["verified_files"]:
        path = config.ORIGINAL_DIR / entry["filename"]
        parsed = parse_csv_text(decode_bytes(path.read_bytes()))
        meta = _base_metadata("hist_" + entry["label"], entry["label"], "historical", parsed)
        # The report's runner used every column except the last as features.
        meta["default_target"] = parsed.header[-1]
        meta["default_features"] = parsed.header[:-1]
        meta["label"] = "Original project dataset (verified archive)"
        meta["filename"] = entry["filename"]
        out.append(meta)
    return out


def list_datasets() -> list[dict]:
    items: list[dict] = []
    for source in ("synthetic", "upload", "public"):
        items.extend(_iter_metadata(_directory_for(source)))
    items.extend(_historical_metadata())
    items.sort(key=lambda m: m.get("created_at", ""), reverse=True)
    return items


def get_metadata(dataset_id: str) -> dict:
    if dataset_id.startswith("hist_"):
        for meta in _historical_metadata():
            if meta["id"] == dataset_id:
                return meta
        raise DatasetNotFound(dataset_id)
    if not _ID_PATTERN.match(dataset_id):
        raise DatasetNotFound(dataset_id)
    for source in ("synthetic", "upload", "public"):
        path = _directory_for(source) / f"{dataset_id}.json"
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    raise DatasetNotFound(dataset_id)


def _csv_path(meta: dict) -> Path:
    if meta["source_type"] == "historical":
        return config.ORIGINAL_DIR / meta["filename"]
    return _directory_for(meta["source_type"]) / f"{meta['id']}.csv"


def load_parsed(dataset_id: str) -> tuple[dict, ParsedCsv]:
    meta = get_metadata(dataset_id)
    path = _csv_path(meta)
    if not path.exists():
        raise DatasetNotFound(dataset_id)
    mtime = path.stat().st_mtime
    cached = _cache.get(dataset_id)
    if cached and cached[0] == mtime:
        return meta, cached[1]
    parsed = parse_csv_text(decode_bytes(path.read_bytes()))
    if len(_cache) > 16:
        _cache.clear()
    _cache[dataset_id] = (mtime, parsed)
    return meta, parsed


def preview(dataset_id: str, limit: int = 50) -> dict:
    meta, parsed = load_parsed(dataset_id)
    return {"dataset": meta, "header": parsed.header, "rows": parsed.rows[: max(1, min(limit, 500))], "total_rows": len(parsed.rows)}


def numeric_matrix(dataset_id: str, features: list[str], target: str) -> tuple[dict, np.ndarray, np.ndarray]:
    """Return float64 (features, target) for the selected columns, refusing bad data."""
    meta, parsed = load_parsed(dataset_id)
    problems: list[str] = []
    if not features:
        problems.append("Select at least one feature column.")
    if len(set(features)) != len(features):
        problems.append("A feature column was selected more than once.")
    if target in features:
        problems.append("The target column cannot also be a feature.")
    index = {name: i for i, name in enumerate(parsed.header)}
    profiles = {p.name: p for p in parsed.profiles}
    for name in [*features, target]:
        if name not in index:
            problems.append(f"Column '{name}' does not exist.")
            continue
        p = profiles[name]
        if p.missing:
            problems.append(f"Column '{name}' has {p.missing} missing value(s).")
        if p.non_numeric:
            problems.append(f"Column '{name}' has {p.non_numeric} non-numeric value(s); categorical data are not converted.")
        if p.non_finite:
            problems.append(f"Column '{name}' has {p.non_finite} infinite or NaN value(s).")
    if problems:
        raise DatasetInputError("The selected columns cannot be used.", problems)
    cols = [index[f] for f in features]
    t = index[target]
    F = np.array([[float(row[c]) for c in cols] for row in parsed.rows], dtype=np.float64)
    y = np.array([float(row[t]) for row in parsed.rows], dtype=np.float64)
    return meta, F, y


def delete_dataset(dataset_id: str) -> None:
    meta = get_metadata(dataset_id)
    if meta["source_type"] == "historical":
        raise DatasetInputError("Historical archive files cannot be deleted from the application.")
    directory = _directory_for(meta["source_type"])
    with _lock:
        for suffix in (".csv", ".json"):
            path = directory / f"{dataset_id}{suffix}"
            if path.exists():
                path.unlink()
    _cache.pop(dataset_id, None)
