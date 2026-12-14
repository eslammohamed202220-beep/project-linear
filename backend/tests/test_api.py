import time

import numpy as np


def _poll(client, job_id, timeout=60):
    deadline = time.time() + timeout
    while time.time() < deadline:
        state = client.get(f"/api/experiments/jobs/{job_id}").json()
        if state["status"] in ("completed", "failed"):
            return state
        time.sleep(0.05)
    raise AssertionError("job did not finish")


def _synthetic(client, **kwargs):
    body = {"n_rows": 300, "n_features": 2, "rho": 0.5, "seed": 3, **kwargs}
    r = client.post("/api/datasets/synthetic", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_historical_archive_reported_unavailable(client):
    status = client.get("/api/historical/status").json()
    assert status["available"] is False
    assert len(status["labels"]) == 17
    r = client.post("/api/historical/replay")
    assert r.status_code == 409


def test_benchmark_is_labelled_historical(client):
    data = client.get("/api/results/benchmark").json()
    assert "not recomputed" in data["label"]
    assert len(data["appendix_a"]) == 34  # 17 files x 2 transformations


def test_synthetic_create_preview_verify(client):
    meta = _synthetic(client)
    assert meta["label"] == "New synthetic dataset"
    preview = client.get(f"/api/datasets/{meta['id']}/preview?limit=5").json()
    assert preview["header"] == ["feature_1", "feature_2", "target"] and len(preview["rows"]) == 5
    verify = client.post(f"/api/datasets/{meta['id']}/verify").json()
    assert verify["identical"] is True


def test_experiment_job_runs_both_methods_on_same_rows(client):
    meta = _synthetic(client)
    body = {"dataset_id": meta["id"], "feature_columns": ["feature_1", "feature_2"], "target_column": "target", "timing_repeats": 1, "updates": 2000}
    job = client.post("/api/experiments/run", json=body).json()
    state = _poll(client, job["job_id"])
    assert state["status"] == "completed", state
    assert all(s["status"] == "done" for s in state["stages"])
    record = client.get(f"/api/experiments/{state['run_id']}").json()
    assert record["label"] == "New Experiment"
    assert record["split"]["n_train"] == 240 and record["split"]["n_test"] == 60
    ne, gd = record["methods"]["normal_equations"], record["methods"]["gradient_descent"]
    assert ne["status"] == gd["status"] == "completed"
    assert len(ne["predictions_test"]) == len(gd["predictions_test"]) == 60
    assert ne["metrics"]["relative_coefficient_error"] < 1e-10
    assert record["reference"]["precision_check_passed"] is True
    assert gd["loss_history"]["iterations"][0] == 0
    runs = client.get("/api/experiments").json()["runs"]
    assert any(r["run_id"] == record["run_id"] for r in runs)
    csv_text = client.get(f"/api/experiments/{record['run_id']}/predictions.csv").text
    assert csv_text.splitlines()[0].startswith("row_index,actual")


def test_failed_method_preserves_other_result(client):
    meta = _synthetic(client, rho=1.0)  # exact duplicates -> NE zero pivot
    body = {"dataset_id": meta["id"], "feature_columns": ["feature_1", "feature_2"], "target_column": "target", "timing_repeats": 1, "updates": 500}
    record = client.post("/api/experiments/run?wait=true", json=body).json()
    assert record["methods"]["normal_equations"]["status"] == "stopped"
    assert record["methods"]["gradient_descent"]["status"] == "completed"
    assert record["methods"]["gradient_descent"]["coefficient_error_status"] == "not_uniquely_identifiable"
    assert record["methods"]["gradient_descent"]["metrics"]["relative_coefficient_error"] is None
    assert record["identifiability"]["unique"] is False


def test_raw_large_offset_gd_nonfinite_is_reported(client):
    meta = _synthetic(client, offset=1e6, rho=0.0)
    body = {"dataset_id": meta["id"], "feature_columns": ["feature_1", "feature_2"], "target_column": "target", "scaling": "raw", "timing_repeats": 1}
    record = client.post("/api/experiments/run?wait=true", json=body).json()
    gd = record["methods"]["gradient_descent"]
    assert gd["status"] == "stopped" and "Nonfinite" in gd["reason"]
    assert gd["metrics"] is None


UPLOAD_OK = "a,b,y\n" + "\n".join(f"{i},{(i * 7) % 5},{2 * i + 1}" for i in range(20)) + "\n"


def test_upload_valid_csv(client):
    r = client.post("/api/datasets/upload", files={"file": ("../../evil name.csv", UPLOAD_OK, "text/csv")})
    assert r.status_code == 201, r.text
    meta = r.json()
    assert meta["rows"] == 20 and meta["id"].startswith("up_")
    assert "/" not in meta["name"] and ".." not in meta["name"]


def test_upload_rejections(client):
    cases = {
        "dup": "a,a,y\n" + "1,2,3\n" * 12,
        "short": "a,y\n1,2\n",
        "ragged": "a,y\n" + "1,2\n" * 11 + "1\n",
        "empty": "",
    }
    for name, text in cases.items():
        r = client.post("/api/datasets/upload", files={"file": (f"{name}.csv", text, "text/csv")})
        assert r.status_code == 422, name
        assert "error" in r.json()


def test_unusable_columns_rejected_at_run(client):
    text = "a,b,y\n" + "\n".join(f"{i},{'x' if i == 3 else i},{i}" for i in range(15)) + "\n" + "16,,4\n"
    meta = client.post("/api/datasets/upload", files={"file": ("m.csv", text, "text/csv")}).json()
    cols = {c["name"]: c for c in meta["columns"]}
    assert cols["b"]["non_numeric"] == 1 and cols["b"]["missing"] == 1 and not cols["b"]["usable"]
    r = client.post("/api/experiments/run?wait=true", json={"dataset_id": meta["id"], "feature_columns": ["b"], "target_column": "y"})
    assert r.status_code == 422
    assert any("non-numeric" in d for d in r.json()["error"]["details"])


def test_request_validation(client):
    r = client.post("/api/experiments/run", json={"dataset_id": "x", "feature_columns": [], "target_column": "y"})
    assert r.status_code == 422
    r = client.post("/api/datasets/synthetic", json={"n_rows": 5})
    assert r.status_code == 422
    assert client.get("/api/experiments/run_missing").status_code == 404


def test_teaching_endpoints(client):
    pts = [{"x": 1, "y": 2}, {"x": 2, "y": 3}, {"x": 3, "y": 5}]
    e = client.post("/api/teach/elimination", json={"points": pts}).json()
    assert np.allclose(e["theta"], [1 / 3, 1.5])
    g = client.post("/api/teach/gradient-descent", json={"points": pts, "learning_rate": 0.05, "updates": 100}).json()
    assert g["status"] == "completed" and len(g["loss"]) == 100


def test_dependence_analysis(client):
    r = client.post("/api/analysis/dependence", json={"rhos": [0.0, 0.999, 1.0], "n_rows": 200, "updates": 500})
    rows = r.json()["rows"]
    assert rows[2]["unique"] is False
    assert rows[2]["normal_equations"]["status"] == "stopped"
    assert rows[0]["normal_equations"]["relative_coefficient_error"] < 1e-10


def test_overview_demo(client):
    d = client.get("/api/overview/demo").json()
    assert len(d["x"]) == 160 and len(d["normal_equations_raw_units"]) == 2
