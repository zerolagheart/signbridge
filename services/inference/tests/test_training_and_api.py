"""End-to-end: record synthetic samples -> train -> hot reload -> recognise.

The synthetic handshapes only exercise the pipeline; they are not ASL and the
resulting checkpoints live in a temp directory.
"""
import time

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.features import RH, static_features
from app.registry import ModelRegistry
from app.samples import SampleError, SampleStore
from app.training import TrainConfig, TrainingError, train_model
from tests.conftest import hand_template, make_frame


def fill_static(store, rng, labels=("A", "B", "C"), n=8):
    for i, label in enumerate(labels):
        t = hand_template(100 + i)
        for _ in range(n):
            store.add("static", label, np.stack([make_frame(rng, t) for _ in range(6)]))


def test_store_rejects_bad_labels_and_handless_samples(tmp_path, rng):
    store = SampleStore(tmp_path)
    with pytest.raises(SampleError):
        store.add("static", "../evil", np.stack([make_frame(rng)]))
    empty = np.full((10, 110, 3), np.nan, dtype=np.float32)
    with pytest.raises(SampleError):
        store.add("sequence", "HELLO", empty)


def test_training_requires_enough_data(tmp_path, rng):
    store = SampleStore(tmp_path / "data")
    fill_static(store, rng, labels=("A",), n=8)
    with pytest.raises(TrainingError):
        train_model(store, tmp_path / "models", TrainConfig(kind="static", epochs=2))


def test_static_train_reload_predict(tmp_path, rng):
    store = SampleStore(tmp_path / "data")
    fill_static(store, rng)
    meta = train_model(store, tmp_path / "models", TrainConfig(kind="static", epochs=25))
    assert meta["labels"] == ["A", "B", "C"]
    assert meta["val_accuracy"] is not None and meta["val_accuracy"] > 0.9
    reg = ModelRegistry(tmp_path / "models")
    assert reg.status()["static"]["loaded"]
    probs, labels = reg.predict("static", static_features(make_frame(rng, hand_template(101)))[None])
    assert labels[int(np.argmax(probs[0]))] == "B"


def test_sequence_training_runs(tmp_path, rng):
    store = SampleStore(tmp_path / "data")
    for i, label in enumerate(["HELLO", "YES"]):
        for _ in range(6):
            frames = [make_frame(rng, hand_template(200 + i),
                                 offset=(0.3 + (0.01 if i == 0 else -0.004) * k, 0.5 + 0.005 * k * i))
                      for k in range(24)]
            store.add("sequence", label, np.stack(frames))
    meta = train_model(store, tmp_path / "models", TrainConfig(kind="sequence", epochs=3, arch="gru"))
    assert meta["arch"] == "gru" and meta["num_samples"] == 12
    reg = ModelRegistry(tmp_path / "models")
    assert reg.status()["sequence"]["loaded"]


@pytest.fixture
def client(tmp_path, monkeypatch):
    from app import main
    from app.config import settings

    monkeypatch.setattr(settings, "models_dir", tmp_path / "models")
    monkeypatch.setattr(settings, "data_dir", tmp_path / "data")
    monkeypatch.setattr(settings, "admin_token", None)
    monkeypatch.setattr(settings, "enable_training", True)
    with TestClient(main.app) as c:
        yield c


def test_health_reports_no_models(client):
    body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["models"]["static"]["loaded"] is False
    assert body["models"]["sequence"]["loaded"] is False


def test_websocket_without_model_streams_live_only(client, rng):
    with client.websocket_connect("/ws/recognize") as ws:
        assert ws.receive_json()["type"] == "ready"
        f = make_frame(rng)
        ws.send_json({"type": "frame", "t": 1000, "rh": f[RH].reshape(-1).tolist()})
        msg = ws.receive_json()
        assert msg["type"] == "live" and msg["top"] == []
        ws.send_json({"type": "frame", "t": 2000, "rh": [1, 2]})
        assert ws.receive_json()["type"] == "error"


def test_samples_endpoint_and_training_job(client, rng):
    for i, label in enumerate(["A", "B"]):
        t = hand_template(300 + i)
        for _ in range(6):
            frames = [{"rh": make_frame(rng, t)[RH].reshape(-1).tolist()} for _ in range(5)]
            r = client.post("/samples", json={"kind": "static", "label": label, "frames": frames})
            assert r.status_code == 200, r.text
    assert client.get("/samples").json()["static"] == {"A": 6, "B": 6}
    assert client.post("/train", json={"kind": "static", "epochs": 15}).status_code == 200
    st = {}
    for _ in range(300):
        st = client.get("/train").json()
        if st["state"] in ("done", "error"):
            break
        time.sleep(0.1)
    assert st["state"] == "done", st
    assert client.get("/health").json()["models"]["static"]["labels"] == ["A", "B"]


def test_training_can_be_disabled(client, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "enable_training", False)
    assert client.get("/samples").status_code == 403
