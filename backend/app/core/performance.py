"""Solver timing and traced-allocation measurement (report Section 9).

* One untimed diagnostic call (the call that produced the reported result)
  happens before this module is used.
* ``repeats`` timed calls with ``time.perf_counter_ns``; the median is primary.
* One separate call under ``tracemalloc`` after the inputs are allocated. This
  is *additional Python-traced peak allocation*, not total process RAM.
* Warnings are suppressed during timing. Failures are timed but flagged so
  that a short time-to-failure is never shown as a speed advantage.
"""
from __future__ import annotations

import statistics
import time
import tracemalloc
import warnings
from typing import Callable


def measure(fun: Callable[[], object], repeats: int = 3) -> dict:
    samples: list[float] = []
    failed = False
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for _ in range(repeats):
            start = time.perf_counter_ns()
            try:
                fun()
            except (ValueError, FloatingPointError, ZeroDivisionError):
                failed = True
            samples.append((time.perf_counter_ns() - start) / 1e6)
        tracemalloc.start()
        try:
            fun()
        except (ValueError, FloatingPointError, ZeroDivisionError):
            failed = True
        _, peak = tracemalloc.get_traced_memory()
        tracemalloc.stop()
    return {
        "median_ms": float(statistics.median(samples)),
        "min_ms": float(min(samples)),
        "max_ms": float(max(samples)),
        "samples_ms": samples,
        "repeats": repeats,
        "extra_traced_peak_mib": peak / 2**20,
        "timed_call_failed": failed,
    }
