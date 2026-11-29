from __future__ import annotations

import numpy as np
import pytest

from app.features import LH, NUM_POINTS, POSE, RH, FACE


def make_frame(rng: np.random.Generator, shape: np.ndarray | None = None, left: bool = False,
               right: bool = True, offset=(0.5, 0.5), face: bool = True) -> np.ndarray:
    """A plausible raw frame; `shape` (21,3) is a hand template in palm units."""
    f = np.full((NUM_POINTS, 3), np.nan, dtype=np.float32)
    if shape is None:
        shape = rng.normal(0, 0.5, size=(21, 3)).astype(np.float32)
        shape[0] = 0
    hand = shape * 0.05 + np.array([offset[0], offset[1], 0.0], dtype=np.float32)
    hand = hand + rng.normal(0, 0.0008, size=hand.shape).astype(np.float32)
    if right:
        f[RH] = hand
    if left:
        f[LH] = hand + np.array([0.15, 0.1, 0], dtype=np.float32)
    f[POSE] = rng.uniform(0.3, 0.7, size=(POSE.stop - POSE.start, 3))
    if face:
        f[FACE] = rng.uniform(0.4, 0.6, size=(FACE.stop - FACE.start, 3))
    return f


def hand_template(seed: int) -> np.ndarray:
    r = np.random.default_rng(seed)
    t = r.normal(0, 0.6, size=(21, 3)).astype(np.float32)
    t[0] = 0
    t[9] = np.array([0, -1.0, 0], dtype=np.float32)  # fixes the palm scale
    return t


@pytest.fixture
def rng():
    return np.random.default_rng(0)
