"""API tests. Service-level tests always run; HTTP tests run when FastAPI is installed."""
import json
from pathlib import Path

import pytest

from api import service
from api.service import ApiError

SAMPLE = json.loads((Path(__file__).resolve().parent.parent / "samples" / "landing_demo.json")
                    .read_text(encoding="utf-8"))
PARTIAL = json.loads((Path(__file__).resolve().parent.parent / "samples" / "partial_starts_with_a.json")
                     .read_text(encoding="utf-8"))


# ---------------- service layer (no FastAPI needed) ----------------
def test_validate_and_minimize():
    assert service.validate_dfa(SAMPLE)["valid"] is True
    result = service.minimize_dfa(SAMPLE)
    assert result["status"] == "reduced" and result["stats"]["minimal_states"] == 3
    json.dumps(result)                          # the whole result must be JSON-serialisable


def test_invalid_dfa_gets_issues_not_a_result():
    v = service.validate_dfa(PARTIAL)
    assert v["valid"] is False and any(i["code"] == "E08" for i in v["issues"])
    r = service.minimize_dfa(PARTIAL)
    assert r["status"] == "invalid" and "minimized" not in r


def test_trap_quickfix_round_trip():
    fixed = service.add_trap(PARTIAL)
    assert fixed["trap"] == "trap"
    assert service.minimize_dfa(fixed["dfa"])["status"] == "minimal_except_trap"


@pytest.mark.parametrize("body", [[], "x", {"states": "nope"}, {"states": [{"label": "no id"}]},
                                  {"states": [], "transitions": [{"from": "a"}]}])
def test_malformed_bodies_are_rejected_clearly(body):
    with pytest.raises(ApiError) as err:
        service.validate_dfa(body)
    assert err.value.status == 422


def test_too_many_states():
    big = {"alphabet": ["a"], "states": [{"id": f"s{i}", "label": f"q{i}"} for i in range(41)],
           "start": "s0", "finals": [], "transitions": []}
    with pytest.raises(ApiError) as err:
        service.minimize_dfa(big)
    assert err.value.status == 413


def test_samples():
    listed = service.list_samples()
    assert {"id": "landing_demo", "name": SAMPLE["name"], "states": 6} in listed
    one = service.get_sample("landing_demo")
    assert "expected" not in one and one["start"] == "q0"
    for bad in ["nope", "../requirements", "..", "a/b"]:
        with pytest.raises(ApiError):
            service.get_sample(bad)


# ---------------- HTTP layer ----------------
@pytest.fixture
def client():
    pytest.importorskip("fastapi")
    pytest.importorskip("httpx")
    from fastapi.testclient import TestClient
    from api.main import app
    return TestClient(app)


def test_http_endpoints(client):
    assert client.get("/api/health").json()["status"] == "ok"
    assert client.post("/api/validate", json=SAMPLE).json()["valid"] is True
    assert client.post("/api/minimize", json=SAMPLE).json()["stats"]["minimal_states"] == 3
    assert client.post("/api/quickfix/trap", json=PARTIAL).json()["trap"] == "trap"
    assert len(client.get("/api/samples").json()) >= 16
    assert client.get("/api/samples/landing_demo").status_code == 200


def test_http_errors(client):
    r = client.get("/api/samples/does_not_exist")
    assert r.status_code == 404 and "error" in r.json()
    assert client.post("/api/validate", json={"states": "nope"}).status_code == 422
    r = client.post("/api/recognize", files={"image": ("x.png", b"123", "image/png")})
    assert r.status_code in (422, 503) and "error" in r.json()   # not an image / no OpenCV
    r = client.post("/api/recognize", files={"image": ("x.txt", b"hello", "text/plain")})
    assert r.status_code == 415


def test_web_app_still_served(client):
    r = client.get("/")
    assert r.status_code == 200 and "MinDFA" in r.text