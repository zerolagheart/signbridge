"""Loads trained checkpoints and serves predictions. Hot-reloads after training."""
from __future__ import annotations

import json
import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import numpy as np
import torch

from .features import SEQUENCE_FEATURE_DIM, STATIC_FEATURE_DIM
from .nets import build_model
from .spec import SPEC

log = logging.getLogger(__name__)

Kind = Literal["static", "sequence"]
KINDS: tuple[Kind, ...] = ("static", "sequence")
NONE_LABEL = "_none"


@dataclass
class LoadedModel:
    kind: Kind
    module: torch.nn.Module
    labels: list[str]
    meta: dict[str, Any]
    mtime: float

    def public_meta(self) -> dict[str, Any]:
        keep = ("arch", "trained_at", "num_samples", "val_accuracy", "val_top5", "epochs", "source",
                "spec_version")
        return {
            "labels": [l for l in self.labels if l != NONE_LABEL],
            "has_none_class": NONE_LABEL in self.labels,
            **{k: self.meta[k] for k in keep if k in self.meta},
        }


def checkpoint_paths(models_dir: Path, kind: Kind) -> tuple[Path, Path]:
    d = models_dir / kind
    return d / "model.pt", d / "meta.json"


def save_checkpoint(models_dir: Path, kind: Kind, module: torch.nn.Module, config: dict[str, Any],
                    meta: dict[str, Any]) -> None:
    model_path, meta_path = checkpoint_paths(models_dir, kind)
    model_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = model_path.with_suffix(".tmp")
    torch.save({"config": config, "state_dict": module.state_dict()}, tmp)
    tmp.replace(model_path)
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")


class ModelRegistry:
    def __init__(self, models_dir: Path, device: str = "cpu"):
        self.models_dir = models_dir
        self.device = torch.device(device)
        self._models: dict[Kind, LoadedModel] = {}
        self._errors: dict[Kind, str] = {}
        self._lock = threading.RLock()
        self.reload()

    # ------------------------------------------------------------------ loading
    def reload(self) -> None:
        with self._lock:
            for kind in KINDS:
                self._load(kind)

    def reload_if_changed(self) -> None:
        with self._lock:
            for kind in KINDS:
                model_path, _ = checkpoint_paths(self.models_dir, kind)
                current = self._models.get(kind)
                mtime = model_path.stat().st_mtime if model_path.exists() else None
                if (current is None and mtime is not None) or (current and current.mtime != mtime):
                    self._load(kind)

    def _load(self, kind: Kind) -> None:
        model_path, meta_path = checkpoint_paths(self.models_dir, kind)
        self._errors.pop(kind, None)
        if not model_path.exists():
            self._models.pop(kind, None)
            return
        try:
            ckpt = torch.load(model_path, map_location=self.device, weights_only=True)
            config = ckpt["config"]
            expected_dim = STATIC_FEATURE_DIM if kind == "static" else SEQUENCE_FEATURE_DIM
            if config["in_dim"] != expected_dim:
                raise ValueError(f"feature dim {config['in_dim']} != expected {expected_dim}")
            if config.get("spec_version") != SPEC.version:
                raise ValueError(
                    f"model trained for landmark spec v{config.get('spec_version')}, service uses v{SPEC.version}"
                )
            module = build_model(config)
            module.load_state_dict(ckpt["state_dict"])
            module.to(self.device).eval()
            meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
            self._models[kind] = LoadedModel(kind, module, list(config["labels"]), meta,
                                             model_path.stat().st_mtime)
            log.info("loaded %s model: %d classes", kind, len(config["labels"]))
        except Exception as exc:  # a corrupt checkpoint must not take the service down
            self._models.pop(kind, None)
            self._errors[kind] = str(exc)
            log.exception("failed to load %s model", kind)

    # ------------------------------------------------------------------ access
    def get(self, kind: Kind) -> LoadedModel | None:
        return self._models.get(kind)

    def status(self) -> dict[str, Any]:
        with self._lock:
            out: dict[str, Any] = {}
            for kind in KINDS:
                m = self._models.get(kind)
                out[kind] = {"loaded": m is not None, **(m.public_meta() if m else {})}
                if kind in self._errors:
                    out[kind]["error"] = self._errors[kind]
            return out

    @torch.inference_mode()
    def predict(self, kind: Kind, x: np.ndarray) -> tuple[np.ndarray, list[str]] | None:
        """Softmax probabilities for a batch. Returns None when no model is loaded."""
        m = self._models.get(kind)
        if m is None:
            return None
        t = torch.from_numpy(np.ascontiguousarray(x, dtype=np.float32)).to(self.device)
        probs = torch.softmax(m.module(t), dim=-1).cpu().numpy()
        return probs, m.labels
