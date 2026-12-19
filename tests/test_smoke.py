"""Smoke tests: the project is set up correctly."""
import json
from pathlib import Path

from engine.model import DFA

ROOT = Path(__file__).resolve().parent.parent


def test_samples_load_and_round_trip():
    for path in (ROOT / "samples").glob("*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        dfa = DFA.from_json(data)
        assert dfa.start in dfa.state_ids(), path.name
        again = DFA.from_json(dfa.to_json())
        assert again.to_json() == dfa.to_json(), path.name


def test_health_endpoint():
    try:
        from fastapi.testclient import TestClient
    except ImportError:
        import pytest
        pytest.skip("fastapi not installed")
    from api.main import app

    res = TestClient(app).get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
