"""On-disk store for recorded training samples.

Layout: data/<kind>/<label>/<id>.npz, each holding `landmarks` (T, P, 3) float32
with NaN for undetected parts, i.e. the exact raw frames the browser streamed.
"""
from __future__ import annotations

import re
import shutil
import time
import uuid
from pathlib import Path
from typing import Any, Iterator

import numpy as np

from .features import NUM_POINTS, any_hand
from .registry import KINDS, NONE_LABEL, Kind
from .spec import SPEC

LABEL_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _'\-]{0,39}$")
MAX_FRAMES = 200
MIN_HAND_FRAMES = 4


class SampleError(ValueError):
    pass


def normalize_label(label: str) -> str:
    label = label.strip()
    if label == NONE_LABEL:
        return label
    if not LABEL_RE.match(label):
        raise SampleError("labels: 1-40 chars, letters/digits/space/_/-/' and must start alphanumeric")
    return label.upper()


def _label_dir(root: Path, kind: Kind, label: str) -> Path:
    # file-system safe directory name; the label regex already excludes separators
    return root / kind / label.replace(" ", "_")


class SampleStore:
    def __init__(self, root: Path):
        self.root = root

    def add(self, kind: Kind, label: str, landmarks: np.ndarray, source: str = "studio") -> dict[str, Any]:
        if kind not in KINDS:
            raise SampleError(f"kind must be one of {KINDS}")
        label = normalize_label(label)
        if landmarks.ndim != 3 or landmarks.shape[1:] != (NUM_POINTS, 3):
            raise SampleError(f"landmarks must be (T, {NUM_POINTS}, 3)")
        if not 1 <= len(landmarks) <= MAX_FRAMES:
            raise SampleError(f"a sample must have 1-{MAX_FRAMES} frames")
        hand_frames = sum(any_hand(f) for f in landmarks)
        min_hands = 1 if kind == "static" else MIN_HAND_FRAMES
        if label != NONE_LABEL and hand_frames < min_hands:
            raise SampleError("no hands were visible in this recording — nothing was saved")
        d = _label_dir(self.root, kind, label)
        d.mkdir(parents=True, exist_ok=True)
        sid = uuid.uuid4().hex[:12]
        np.savez_compressed(d / f"{sid}.npz", landmarks=landmarks.astype(np.float32),
                            label=np.array(label), spec_version=np.array(SPEC.version),
                            source=np.array(source), created=np.array(time.time()))
        return {"id": sid, "kind": kind, "label": label, "frames": int(len(landmarks)),
                "hand_frames": int(hand_frames)}

    def stats(self) -> dict[str, dict[str, int]]:
        out: dict[str, dict[str, int]] = {k: {} for k in KINDS}
        for kind in KINDS:
            base = self.root / kind
            if not base.exists():
                continue
            for d in sorted(p for p in base.iterdir() if p.is_dir()):
                n = sum(1 for _ in d.glob("*.npz"))
                if n:
                    out[kind][self._read_label(d)] = n
        return out

    def _read_label(self, d: Path) -> str:
        first = next(d.glob("*.npz"), None)
        if first is not None:
            with np.load(first) as z:
                if "label" in z:
                    return str(z["label"])
        return d.name.replace("_", " ")

    def delete_label(self, kind: Kind, label: str) -> int:
        label = normalize_label(label)
        d = _label_dir(self.root, kind, label)
        if not d.exists():
            return 0
        n = sum(1 for _ in d.glob("*.npz"))
        shutil.rmtree(d)
        return n

    def iter_samples(self, kind: Kind) -> Iterator[tuple[Path, str]]:
        base = self.root / kind
        if not base.exists():
            return
        for d in sorted(p for p in base.iterdir() if p.is_dir()):
            label = self._read_label(d)
            for f in sorted(d.glob("*.npz")):
                yield f, label


def load_landmarks(path: Path) -> np.ndarray:
    with np.load(path) as z:
        version = int(z["spec_version"]) if "spec_version" in z else SPEC.version
        if version != SPEC.version:
            raise SampleError(f"{path.name}: recorded with spec v{version}, expected v{SPEC.version}")
        return z["landmarks"].astype(np.float32)
