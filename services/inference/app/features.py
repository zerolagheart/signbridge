"""Landmark parsing, normalisation and feature extraction.

One module for live inference, Studio samples and dataset import, so a model
always sees features computed exactly the way it was trained.

Raw frame layout (P = 110 points, xyz, NaN where a part was not detected):
    [0:21]   subject's left hand
    [21:42]  subject's right hand
    [42:49]  pose subset (nose, shoulders, elbows, wrists)
    [49:110] face subset (lips, left brow, right brow, nose tip)
"""
from __future__ import annotations

from typing import Any

import numpy as np

from .spec import SPEC, LandmarkSpec

H = SPEC.hand_points
LH = slice(0, H)
RH = slice(H, 2 * H)
POSE = slice(2 * H, 2 * H + SPEC.pose_points)
FACE = slice(POSE.stop, POSE.stop + SPEC.face_points)
NUM_POINTS = SPEC.total_points

SEQUENCE_FEATURE_DIM = NUM_POINTS * 2 + 2 * H * 3 + 2
STATIC_FEATURE_DIM = H * 3

# Mirror pairs in MediaPipe index space, used for horizontal-flip augmentation.
_POSE_MIRROR = {0: 0, 11: 12, 12: 11, 13: 14, 14: 13, 15: 16, 16: 15}
_FACE_MIRROR_PAIRS = [
    (61, 291), (185, 409), (40, 270), (39, 269), (37, 267), (0, 0),
    (146, 375), (91, 321), (181, 405), (84, 314), (17, 17),
    (78, 308), (191, 415), (80, 310), (81, 311), (82, 312), (13, 13),
    (95, 324), (88, 318), (178, 402), (87, 317), (14, 14),
    (70, 300), (63, 293), (105, 334), (66, 296), (107, 336),
    (55, 285), (65, 295), (52, 282), (53, 283), (46, 276), (1, 1),
]


def _mirror_permutation(spec: LandmarkSpec = SPEC) -> np.ndarray:
    face_map: dict[int, int] = {}
    for a, b in _FACE_MIRROR_PAIRS:
        face_map[a] = b
        face_map[b] = a
    perm = np.empty(NUM_POINTS, dtype=np.int64)
    perm[LH] = np.arange(RH.start, RH.stop)
    perm[RH] = np.arange(LH.start, LH.stop)
    pose_pos = {idx: i for i, idx in enumerate(spec.pose_indices)}
    for i, idx in enumerate(spec.pose_indices):
        perm[POSE.start + i] = POSE.start + pose_pos[_POSE_MIRROR[idx]]
    face_pos = {idx: i for i, idx in enumerate(spec.face_indices)}
    for i, idx in enumerate(spec.face_indices):
        perm[FACE.start + i] = FACE.start + face_pos[face_map[idx]]
    return perm


MIRROR_PERM = _mirror_permutation()


class FrameError(ValueError):
    pass


def _part(values: Any, n_points: int, name: str) -> np.ndarray:
    if values is None:
        return np.full((n_points, 3), np.nan, dtype=np.float32)
    arr = np.asarray(values, dtype=np.float32)
    if arr.size != n_points * 3:
        raise FrameError(f"'{name}' must have {n_points * 3} numbers, got {arr.size}")
    arr = arr.reshape(n_points, 3)
    if not np.all(np.isfinite(arr)):
        raise FrameError(f"'{name}' contains non-finite values")
    return arr


def parse_frame(msg: dict[str, Any]) -> np.ndarray:
    """Wire frame (see docs/ARCHITECTURE.md §4.1) -> (P, 3) float32 array."""
    return np.concatenate(
        [
            _part(msg.get("lh"), H, "lh"),
            _part(msg.get("rh"), H, "rh"),
            _part(msg.get("pose"), SPEC.pose_points, "pose"),
            _part(msg.get("face"), SPEC.face_points, "face"),
        ]
    )


def hands_present(frame: np.ndarray) -> tuple[bool, bool]:
    return (not np.isnan(frame[LH.start, 0]), not np.isnan(frame[RH.start, 0]))


def any_hand(frame: np.ndarray) -> bool:
    lh, rh = hands_present(frame)
    return lh or rh


def _hand_scale(hand: np.ndarray) -> float:
    # wrist (0) -> middle-finger MCP (9): stable palm-size proxy
    return float(max(np.linalg.norm(hand[9, :2] - hand[0, :2]), 1e-4))


def motion_energy(prev: np.ndarray | None, cur: np.ndarray) -> float:
    """Mean hand displacement between frames, in palm lengths."""
    if prev is None:
        return 0.0
    values = []
    for part in (LH, RH):
        a, b = prev[part], cur[part]
        if np.isnan(a[0, 0]) or np.isnan(b[0, 0]):
            continue
        d = np.linalg.norm(b[:, :2] - a[:, :2], axis=1).mean()
        values.append(d / _hand_scale(b))
    return float(max(values)) if values else 0.0


def select_active_hand(frame: np.ndarray) -> tuple[np.ndarray, bool] | None:
    """The hand doing the handshape: the higher one when both are visible."""
    lh_ok, rh_ok = hands_present(frame)
    if not (lh_ok or rh_ok):
        return None
    if lh_ok and rh_ok:
        use_left = frame[LH.start, 1] < frame[RH.start, 1]
    else:
        use_left = lh_ok
    return (frame[LH] if use_left else frame[RH]), use_left


def static_features(frame: np.ndarray) -> np.ndarray | None:
    """63-d handshape descriptor of the active hand, canonicalised to a right hand."""
    sel = select_active_hand(frame)
    if sel is None:
        return None
    hand, is_left = sel
    local = hand - hand[0]
    if is_left:
        local[:, 0] *= -1.0
    scale = float(np.linalg.norm(local[:, :2], axis=1).max())
    local = local / max(scale, 1e-4)
    return local.reshape(-1).astype(np.float32)


def trim_inactive(seq: np.ndarray) -> np.ndarray:
    """Drop leading/trailing frames in which no hand is visible."""
    mask = ~(np.isnan(seq[:, LH.start, 0]) & np.isnan(seq[:, RH.start, 0]))
    if not mask.any():
        return seq[:0]
    idx = np.flatnonzero(mask)
    return seq[idx[0] : idx[-1] + 1]


def resample(seq: np.ndarray, length: int = SPEC.sequence_length) -> np.ndarray:
    if len(seq) == 0:
        raise ValueError("cannot resample an empty sequence")
    idx = np.linspace(0, len(seq) - 1, length).round().astype(np.int64)
    return seq[idx]


def sequence_features(seq: np.ndarray) -> np.ndarray:
    """(T, P, 3) raw landmarks -> (T, SEQUENCE_FEATURE_DIM) float32."""
    seq = np.asarray(seq, dtype=np.float32)
    t = seq.shape[0]
    xy = seq[:, :, :2]
    valid = ~np.isnan(xy[..., 0])
    if valid.any():
        pts = xy[valid]
        mean = pts.mean(axis=0)
        std = float(pts.std()) or 1.0
    else:
        mean, std = np.zeros(2, dtype=np.float32), 1.0
    glob = np.where(valid[..., None], (xy - mean) / max(std, 1e-4), 0.0).reshape(t, -1)

    local_parts = []
    flags = []
    for part in (LH, RH):
        hand = seq[:, part, :]
        present = ~np.isnan(hand[:, 0, 0])
        rel = hand - hand[:, :1, :]
        scale = np.linalg.norm(rel[:, 9, :2], axis=1)
        scale = np.where(present & (scale > 1e-4), scale, 1.0)
        rel = rel / scale[:, None, None]
        rel = np.where(present[:, None, None], rel, 0.0)
        local_parts.append(rel.reshape(t, -1))
        flags.append(present.astype(np.float32)[:, None])

    out = np.concatenate([glob, *local_parts, *flags], axis=1).astype(np.float32)
    return np.nan_to_num(out, nan=0.0, posinf=0.0, neginf=0.0)


def prepare_sequence(seq: np.ndarray, length: int = SPEC.sequence_length) -> np.ndarray | None:
    """Trim, resample and featurise a raw segment; None when no hands appear."""
    trimmed = trim_inactive(seq)
    if len(trimmed) == 0:
        return None
    return sequence_features(resample(trimmed, length))


def brow_score(frame: np.ndarray) -> float | None:
    """Eyebrow height above the nose tip, relative to brow span (non-manual marker)."""
    face = frame[FACE]
    if np.isnan(face[0, 0]):
        return None
    lb = face[SPEC.face_slices["left_brow"]]
    rb = face[SPEC.face_slices["right_brow"]]
    nose = face[SPEC.face_slices["nose"]][0]
    width = abs(float(lb[-1, 0] - rb[-1, 0]))
    if width < 1e-4:
        return None
    brows_y = float(np.concatenate([lb[:, 1], rb[:, 1]]).mean())
    return (float(nose[1]) - brows_y) / width


# ---------------------------------------------------------------- augmentation


def mirror(seq: np.ndarray) -> np.ndarray:
    """Horizontal flip in image space with left/right identities swapped."""
    out = seq[..., MIRROR_PERM, :].copy()
    out[..., 0] = 1.0 - out[..., 0]
    return out


def random_affine(seq: np.ndarray, rng: np.random.Generator, max_rot_deg: float = 12.0,
                  scale_range: tuple[float, float] = (0.88, 1.12), max_shift: float = 0.05) -> np.ndarray:
    theta = np.deg2rad(rng.uniform(-max_rot_deg, max_rot_deg))
    s = rng.uniform(*scale_range)
    c, si = np.cos(theta) * s, np.sin(theta) * s
    rot = np.array([[c, -si], [si, c]], dtype=np.float32)
    shift = rng.uniform(-max_shift, max_shift, size=2).astype(np.float32)
    out = seq.copy()
    xy = out[..., :2] - 0.5
    out[..., :2] = xy @ rot.T + 0.5 + shift
    out[..., 2] *= s
    return out


def augment_sequence(seq: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    if rng.random() < 0.5:
        seq = mirror(seq)
    seq = random_affine(seq, rng)
    t = len(seq)
    if t >= 8:
        keep = rng.uniform(0.8, 1.0)
        n = max(4, int(round(t * keep)))
        start = rng.integers(0, t - n + 1)
        seq = seq[start : start + n]
        if len(seq) > 8 and rng.random() < 0.5:
            drop = rng.random(len(seq)) < 0.1
            seq = seq[~drop] if (~drop).sum() >= 4 else seq
    seq = seq + rng.normal(0.0, 0.002, size=seq.shape).astype(np.float32)
    return seq


def augment_frame(frame: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    return augment_sequence(frame[None], rng)[0] if rng.random() < 0.9 else frame
