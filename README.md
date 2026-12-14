# PROJECT LINEAR

**Two Methods. One Model. One Shared Experiment.**

PROJECT LINEAR is an interactive scientific research web application comparing **Normal Equations** (implemented via manual Gaussian Elimination with Partial Pivoting and Back Substitution) and **Batch Gradient Descent** for Linear Regression under a single shared experimental protocol.

---

## Scientific Protocol & Guarantees

1. **Identical data & split**: Both algorithms receive the exact same training/testing rows produced by Python's `random.Random(seed)` index shuffle with the first `floor(train_ratio * N)` rows for training (default 80% / 20%, seed `42`).
2. **Training-only scaling**: Standardization computes training means and population standard deviations (`ddof=0`) on training features only, then applies those statistics to test features. Targets and the intercept column are never scaled. Zero-variance columns are flagged explicitly rather than dividing by zero.
3. **Manual Normal Equations (V3 kernel)**: Forms `X^T X` and `X^T y`, builds `[X^T X | X^T y]`, rejects `m < p`, performs manual Gaussian Elimination with Partial Pivoting and Back Substitution, stops on exact zero pivots, and warns on small nonzero pivots (`|pivot| <= eps * n * max|X^T X|`). Never silently replaced by `numpy.linalg.solve`.
4. **True Batch Gradient Descent**: Zero initialization (`w = 0, b = 0`), full-batch simultaneous gradient evaluation (`g_w = (2/m) F^T r`, `g_b = 2 mean(r)`), standard historical budget `alpha = 0.001` and `5,000` updates, explicit non-finite stopping, and optional untimed extended convergence diagnostics (e.g. `50,000` updates).
5. **High-precision reference diagnostics**: Unique systems with `<= 2` features use Decimal Normal Equations at 80 digits verified at 110 digits; wider or nonunique systems use `numpy.linalg.lstsq` on `X`. Nonunique systems are never assigned a unique coefficient error percentage.
6. **Honest performance tracing**: Single-threaded BLAS (`OPENBLAS_NUM_THREADS=1`, `OMP_NUM_THREADS=1`, `MKL_NUM_THREADS=1` set before importing NumPy), one untimed diagnostic call followed by 3 timed calls using `time.perf_counter_ns` (median reported), and separate `tracemalloc` peak allocation tracing.
7. **Historical archive integrity**: The 17 original numeric CSV files and `records/historical/results.json` from the 11 December 2026 report are not included in this repository. Static historical benchmark tables are kept strictly separate from newly computed experiments, and **Mode A — Reproduce Original Study** remains visibly locked until the original archive and manifest are supplied and verified.

---

## Project Structure

```text
project-linear/
  backend/
    app/
      algorithms/        # Manual Normal Equations, Batch GD, Decimal/lstsq Reference
      core/              # Shared split, training-only scaling, metrics, perf tracing
      datasets/          # CSV validator, deterministic synthetic generator, UCI importer, historical tables
      experiments/       # Job orchestration, persistence, teaching traces, dependence sweep
      config.py
      schemas.py         # Strict Pydantic request validation
      main.py            # FastAPI routes
    tests/
      test_algorithms.py # Numerical correctness, leakage, singular/nonunique cases
      test_api.py        # Upload, synthetic, jobs, exports, validation, historical lock
    requirements.txt
  frontend/
    src/
      components/        # Layout, PlotlyChart, MathBlock (KaTeX), UiStates
      pages/             # All 9 pages (Overview, Methods, Datasets, Experiment Lab, Run Results, Results Explorer, Performance, Findings, Limitations)
      services/          # Typed API client
      styles/            # Dark navy/purple neon scientific theme
      types/             # Strict TypeScript API contracts
      utils/             # Honest numerical formatters
  data/                  # original/, synthetic/, uploads/, public/
  records/               # historical/, new_experiments/
  .env.example
  README.md
```

---

## Prerequisites

- **Python 3.12+**
- **Node.js 20+** and **npm**

---

## Local Setup & Execution

### 1. Backend (FastAPI + NumPy)

Open a terminal in the project root:

**Windows (PowerShell):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**macOS / Linux:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Verify health: `http://127.0.0.1:8000/api/health`

### 2. Frontend (React + TypeScript + Vite + Tailwind)

Open a second terminal in the project root:

**Windows (PowerShell):**
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

**macOS / Linux:**
```bash
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser. Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8000`.

---

## Running Tests & Verification

### Backend test suite (34 unit & API integration tests)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend typecheck & production build
```powershell
cd frontend
npm.cmd run typecheck
npm.cmd run build
```

---

## Enabling Historical Replay (Optional)

If you obtain the original 17 numeric CSV archive and `records/results.json`:
1. Place the 17 CSV files and a `manifest.json` (with exact labels, filenames, and SHA-256 checksums) in `data/original/`.
2. Place the saved historical benchmark file at `records/historical/results.json`.
3. Refresh the app: `/api/historical/status` verifies every file's SHA-256 before unlocking **Mode A — Reproduce Original Study**.
