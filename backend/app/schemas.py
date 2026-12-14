"""Pydantic request schemas: every external input is validated here."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from . import config


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SyntheticRequest(Strict):
    name: str | None = Field(default=None, max_length=80)
    n_rows: int = Field(default=1000, ge=10, le=100_000)
    n_features: int = Field(default=2, ge=1, le=100)
    rho: float = Field(default=0.0, ge=-1.0, le=1.0)
    noise_sd: float = Field(default=0.5, ge=0.0, le=1e6)
    scale: float = Field(default=1.0, ge=-1e12, le=1e12)
    offset: float = Field(default=0.0, ge=-1e15, le=1e15)
    seed: int = Field(default=42, ge=0, le=2**32 - 1)

    @field_validator("scale")
    @classmethod
    def nonzero_scale(cls, v: float) -> float:
        if v == 0:
            raise ValueError("scale must be nonzero")
        return v


class ExperimentRequest(Strict):
    dataset_id: str = Field(min_length=1, max_length=80)
    feature_columns: list[str] = Field(min_length=1, max_length=config.MAX_COLUMNS)
    target_column: str = Field(min_length=1, max_length=200)
    scaling: Literal["raw", "standardized"] = "standardized"
    train_ratio: float = Field(default=0.8, gt=0.05, lt=0.95)
    seed: int = Field(default=42, ge=0, le=2**32 - 1)
    learning_rate: float = Field(default=0.001, gt=0, le=10)
    updates: int = Field(default=5000, ge=1, le=config.MAX_GD_UPDATES)
    algorithms: list[Literal["normal_equations", "gradient_descent"]] = Field(
        default_factory=lambda: ["normal_equations", "gradient_descent"], min_length=1
    )
    timing_repeats: int = Field(default=3, ge=1, le=5)
    extended_updates: int | None = Field(default=None, ge=1, le=config.MAX_EXTENDED_UPDATES)

    @model_validator(mode="after")
    def check_extended(self) -> "ExperimentRequest":
        if self.extended_updates is not None and "gradient_descent" not in self.algorithms:
            raise ValueError("extended_updates requires Gradient Descent to be selected")
        return self


class Point(Strict):
    x: float = Field(ge=-1e9, le=1e9)
    y: float = Field(ge=-1e9, le=1e9)


class EliminationRequest(Strict):
    points: list[Point] = Field(min_length=1, max_length=50)


class GradientTraceRequest(Strict):
    points: list[Point] = Field(min_length=1, max_length=50)
    learning_rate: float = Field(default=0.05, gt=0, le=10)
    updates: int = Field(default=200, ge=1, le=5000)


class DependenceRequest(Strict):
    rhos: list[float] = Field(min_length=1, max_length=20)
    n_rows: int = Field(default=1000, ge=20, le=5000)
    noise_sd: float = Field(default=0.5, ge=0, le=100)
    seed: int = Field(default=42, ge=0, le=2**32 - 1)
    scaling: Literal["raw", "standardized"] = "standardized"
    learning_rate: float = Field(default=0.001, gt=0, le=10)
    updates: int = Field(default=5000, ge=1, le=20_000)

    @field_validator("rhos")
    @classmethod
    def rho_range(cls, v: list[float]) -> list[float]:
        if any(not -1 <= r <= 1 for r in v):
            raise ValueError("every rho must lie in [-1, 1]")
        return v
