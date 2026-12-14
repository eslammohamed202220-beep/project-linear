"""PROJECT LINEAR backend package.

BLAS thread variables are pinned to one *before* NumPy is imported anywhere in
this package, matching the measurement protocol of the research report
(Section 9: "BLAS thread environment variables were set to one before
importing NumPy").
"""
import os

for _name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_name, "1")

__version__ = "1.0.0"
