"""FastAPI entry point: REST for health/Studio, WebSocket for live recognition."""
from __future__ import annotations

import asyncio
import json
import logging
import time
from contextlib import asynccontextmanager
from typing import Any, Literal

import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .config import settings
from .features import FrameError, parse_frame
from .registry import ModelRegistry
from .samples import MAX_FRAMES, SampleError, SampleStore
from .session import RecognitionSession, SessionConfig
from .spec import SPEC
from .training import TrainConfig, TrainingError, TrainingManager

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("signbridge")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.registry = ModelRegistry(settings.models_dir, settings.device)
    app.state.store = SampleStore(settings.data_dir)
    app.state.trainer = TrainingManager(app.state.store, app.state.registry)
    yield


app = FastAPI(title="SignBridge Inference", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


def registry() -> ModelRegistry:
    return app.state.registry


def require_studio(authorization: str | None = Header(default=None)) -> None:
    if not settings.enable_training:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "training is disabled on this deployment")
    if settings.admin_token and authorization != f"Bearer {settings.admin_token}":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "missing or invalid admin token")


# ---------------------------------------------------------------------- REST


@app.get("/health")
def health() -> dict[str, Any]:
    reg = registry()
    reg.reload_if_changed()
    return {
        "status": "ok",
        "spec_version": SPEC.version,
        "models": reg.status(),
        "training_enabled": settings.enable_training,
        "training_requires_token": bool(settings.admin_token),
    }


class Frame(BaseModel):
    lh: list[float] | None = None
    rh: list[float] | None = None
    pose: list[float] | None = None
    face: list[float] | None = None


class SampleIn(BaseModel):
    kind: Literal["static", "sequence"]
    label: str = Field(min_length=1, max_length=40)
    frames: list[Frame] = Field(min_length=1, max_length=MAX_FRAMES)


@app.post("/samples", dependencies=[Depends(require_studio)])
def add_sample(sample: SampleIn) -> dict[str, Any]:
    try:
        arr = np.stack([parse_frame(f.model_dump()) for f in sample.frames])
        return app.state.store.add(sample.kind, sample.label, arr)
    except (FrameError, SampleError) as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc


@app.get("/samples", dependencies=[Depends(require_studio)])
def sample_stats() -> dict[str, Any]:
    return app.state.store.stats()


@app.delete("/samples/{kind}/{label}", dependencies=[Depends(require_studio)])
def delete_samples(kind: Literal["static", "sequence"], label: str) -> dict[str, Any]:
    try:
        return {"deleted": app.state.store.delete_label(kind, label)}
    except SampleError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc


class TrainIn(BaseModel):
    kind: Literal["static", "sequence"]
    epochs: int | None = Field(default=None, ge=1, le=500)
    arch: Literal["transformer", "gru"] = "transformer"


@app.post("/train", dependencies=[Depends(require_studio)])
def start_training(body: TrainIn) -> dict[str, Any]:
    try:
        job = app.state.trainer.start(TrainConfig(kind=body.kind, epochs=body.epochs, arch=body.arch))
    except TrainingError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    return job.__dict__


@app.get("/train", dependencies=[Depends(require_studio)])
def training_status() -> dict[str, Any]:
    return app.state.trainer.status.__dict__


@app.post("/train/cancel", dependencies=[Depends(require_studio)])
def cancel_training() -> dict[str, Any]:
    app.state.trainer.cancel()
    return {"ok": True}


# ---------------------------------------------------------------------- WebSocket


def _origin_allowed(origin: str | None) -> bool:
    origins = settings.origins
    return "*" in origins or origin is None or origin in origins


@app.websocket("/ws/recognize")
async def recognize(ws: WebSocket) -> None:
    if not _origin_allowed(ws.headers.get("origin")):
        await ws.close(code=1008)
        return
    await ws.accept()
    reg = registry()
    reg.reload_if_changed()
    session = RecognitionSession(reg, SessionConfig(threshold=settings.default_threshold,
                                                    pause_ms=settings.pause_ms))
    await ws.send_json({"type": "ready", "spec_version": SPEC.version, "models": reg.status()})
    min_gap_ms = 1000.0 / settings.max_frames_per_second
    last_t = 0.0
    loop = asyncio.get_running_loop()
    try:
        while True:
            raw = await ws.receive_text()
            if len(raw) > 64_000:
                await ws.send_json({"type": "error", "message": "message too large"})
                continue
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await ws.send_json({"type": "error", "message": "invalid JSON"})
                continue
            kind = msg.get("type")
            if kind == "frame":
                t = float(msg.get("t") or time.time() * 1000)
                if t - last_t < min_gap_ms:
                    continue  # client is sending faster than we process; drop
                last_t = t
                try:
                    frame = parse_frame(msg)
                except FrameError as exc:
                    await ws.send_json({"type": "error", "message": str(exc)})
                    continue
                # model inference is CPU-bound; keep the event loop responsive
                events = await loop.run_in_executor(None, session.process, t, frame)
                for ev in events:
                    await ws.send_json(ev)
            elif kind == "config":
                session.configure(msg.get("mode"), msg.get("threshold"), msg.get("pauseMs"))
                await ws.send_json({"type": "config", "mode": session.config.mode,
                                    "threshold": session.config.threshold,
                                    "pauseMs": session.config.pause_ms})
            elif kind == "flush":
                t = session.last_frame_t
                for ev in session.flush(t):
                    await ws.send_json(ev)
                session.paused = True
                await ws.send_json({"type": "pause", "t": t})
            elif kind == "reset":
                session.reset()
            elif kind == "ping":
                await ws.send_json({"type": "pong", "t": msg.get("t")})
            else:
                await ws.send_json({"type": "error", "message": f"unknown message type '{kind}'"})
    except WebSocketDisconnect:
        pass
