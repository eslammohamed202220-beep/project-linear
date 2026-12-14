import os
import sys
import tempfile
from pathlib import Path

_TMP = tempfile.mkdtemp(prefix="project_linear_tests_")
os.environ["PROJECT_LINEAR_DATA_DIR"] = str(Path(_TMP) / "data")
os.environ["PROJECT_LINEAR_RECORDS_DIR"] = str(Path(_TMP) / "records")

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest  # noqa: E402

from app import config  # noqa: E402

config.ensure_directories()


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c
