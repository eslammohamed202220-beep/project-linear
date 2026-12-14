"""CSV parsing and validation. Uploaded content is only parsed as text, never executed."""
from __future__ import annotations

import csv
import io
import math
from dataclasses import dataclass, field

from .. import config

MISSING_TOKENS = {"", "na", "n/a", "null", "none", "?"}


class CsvValidationError(ValueError):
    def __init__(self, message: str, details: list[str] | None = None):
        super().__init__(message)
        self.details = details or []


@dataclass
class ColumnProfile:
    name: str
    numeric: int = 0
    missing: int = 0
    non_numeric: int = 0
    non_finite: int = 0
    constant: bool = False
    minimum: float | None = None
    maximum: float | None = None
    mean: float | None = None
    std: float | None = None
    examples_non_numeric: list[str] = field(default_factory=list)

    @property
    def usable(self) -> bool:
        return self.numeric > 0 and self.missing == 0 and self.non_numeric == 0 and self.non_finite == 0

    def to_dict(self) -> dict:
        return {
            "name": self.name,
            "numeric": self.numeric,
            "missing": self.missing,
            "non_numeric": self.non_numeric,
            "non_finite": self.non_finite,
            "constant": self.constant,
            "min": self.minimum,
            "max": self.maximum,
            "mean": self.mean,
            "std": self.std,
            "usable": self.usable,
            "examples_non_numeric": self.examples_non_numeric,
        }


@dataclass
class ParsedCsv:
    header: list[str]
    rows: list[list[str]]
    delimiter: str
    profiles: list[ColumnProfile]
    warnings: list[str]


def classify_cell(raw: str) -> tuple[str, float | None]:
    """Return ("numeric"|"missing"|"non_finite"|"non_numeric", value)."""
    text = raw.strip()
    if text.lower() in MISSING_TOKENS:
        return "missing", None
    try:
        value = float(text)
    except ValueError:
        return "non_numeric", None
    if not math.isfinite(value):
        return "non_finite", None
    return "numeric", value


def decode_bytes(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise CsvValidationError(
            "The file is not valid UTF-8 text. Please export the CSV with UTF-8 encoding.",
            [f"Undecodable byte at position {exc.start}."],
        ) from None


def _detect_delimiter(text: str) -> str:
    sample = text[:65536]
    try:
        return csv.Sniffer().sniff(sample, delimiters=",;\t").delimiter
    except csv.Error:
        first = sample.splitlines()[0] if sample else ""
        counts = {d: first.count(d) for d in ",;\t"}
        best = max(counts, key=counts.get)
        return best if counts[best] > 0 else ","


def parse_csv_text(text: str) -> ParsedCsv:
    if not text.strip():
        raise CsvValidationError("The file is empty.")
    delimiter = _detect_delimiter(text)
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    try:
        header = next(reader)
    except (StopIteration, csv.Error) as exc:
        raise CsvValidationError("Could not read a header row.", [str(exc)]) from None
    header = [h.strip() for h in header]

    problems: list[str] = []
    if len(header) < 2:
        problems.append("At least two columns (one feature and one target) are required.")
    if len(header) > config.MAX_COLUMNS:
        problems.append(f"Too many columns: {len(header)} (limit {config.MAX_COLUMNS}).")
    if any(not h for h in header):
        problems.append("One or more header cells are empty; every column needs a name.")
    seen: dict[str, int] = {}
    for h in header:
        seen[h] = seen.get(h, 0) + 1
    duplicates = sorted(h for h, c in seen.items() if c > 1 and h)
    if duplicates:
        problems.append("Duplicate column headers: " + ", ".join(duplicates) + ".")
    if problems:
        raise CsvValidationError("The header row is invalid.", problems)

    rows: list[list[str]] = []
    blank = 0
    ragged: list[str] = []
    try:
        for line_number, row in enumerate(reader, start=2):
            if not row or all(not cell.strip() for cell in row):
                blank += 1
                continue
            if len(row) != len(header):
                if len(ragged) < 5:
                    ragged.append(f"Line {line_number}: {len(row)} fields, expected {len(header)}.")
                continue
            rows.append(row)
            if len(rows) > config.MAX_ROWS:
                raise CsvValidationError(f"Too many rows (limit {config.MAX_ROWS:,}).")
    except csv.Error as exc:
        raise CsvValidationError("The CSV could not be parsed.", [str(exc)]) from None
    if ragged:
        raise CsvValidationError(
            "Some rows do not have the same number of fields as the header. Rows are never "
            "silently dropped or padded; please fix the file.",
            ragged,
        )
    if len(rows) < config.MIN_ROWS:
        raise CsvValidationError(
            f"At least {config.MIN_ROWS} data rows are required (found {len(rows)})."
        )

    profiles = [ColumnProfile(name=h) for h in header]
    sums = [0.0] * len(header)
    sq = [0.0] * len(header)
    firsts: list[float | None] = [None] * len(header)
    for row in rows:
        for j, cell in enumerate(row):
            kind, value = classify_cell(cell)
            profile = profiles[j]
            if kind == "numeric":
                assert value is not None
                profile.numeric += 1
                sums[j] += value
                sq[j] += value * value
                profile.minimum = value if profile.minimum is None else min(profile.minimum, value)
                profile.maximum = value if profile.maximum is None else max(profile.maximum, value)
                if firsts[j] is None:
                    firsts[j] = value
            elif kind == "missing":
                profile.missing += 1
            elif kind == "non_finite":
                profile.non_finite += 1
            else:
                profile.non_numeric += 1
                if len(profile.examples_non_numeric) < 3 and cell.strip() not in profile.examples_non_numeric:
                    profile.examples_non_numeric.append(cell.strip()[:40])
    for j, profile in enumerate(profiles):
        if profile.numeric:
            mean = sums[j] / profile.numeric
            profile.mean = mean
            variance = max(sq[j] / profile.numeric - mean * mean, 0.0)
            profile.std = math.sqrt(variance)
            profile.constant = profile.minimum == profile.maximum

    warnings: list[str] = []
    if blank:
        warnings.append(f"{blank} blank line(s) were ignored (no data rows were modified).")
    if delimiter != ",":
        warnings.append(f"Detected delimiter: {'tab' if delimiter == chr(9) else repr(delimiter)}.")
    unusable = [p.name for p in profiles if not p.usable]
    if unusable:
        warnings.append(
            "Columns with missing, non-numeric or non-finite values cannot be selected: "
            + ", ".join(unusable[:10])
            + ("…" if len(unusable) > 10 else "")
            + "."
        )
    constant = [p.name for p in profiles if p.usable and p.constant]
    if constant:
        warnings.append("Constant columns (zero variance): " + ", ".join(constant[:10]) + ".")
    return ParsedCsv(header, rows, delimiter, profiles, warnings)
