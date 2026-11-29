"""Landmark subset shared with the browser (see shared/landmark_spec.json)."""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

SPEC_PATH = Path(__file__).with_name("landmark_spec.json")


@dataclass(frozen=True)
class LandmarkSpec:
    version: int
    hand_points: int
    pose_indices: tuple[int, ...]
    face_indices: tuple[int, ...]
    face_slices: dict[str, slice]
    sequence_length: int
    target_fps: int

    @property
    def pose_points(self) -> int:
        return len(self.pose_indices)

    @property
    def face_points(self) -> int:
        return len(self.face_indices)

    @property
    def total_points(self) -> int:
        return 2 * self.hand_points + self.pose_points + self.face_points


def load_spec(path: Path = SPEC_PATH) -> LandmarkSpec:
    raw = json.loads(path.read_text(encoding="utf-8"))
    face: list[int] = []
    slices: dict[str, slice] = {}
    for group in raw["face_order"]:
        idx = raw["face_groups"][group]
        slices[group] = slice(len(face), len(face) + len(idx))
        face.extend(idx)
    return LandmarkSpec(
        version=raw["version"],
        hand_points=raw["hand_points"],
        pose_indices=tuple(raw["pose_indices"]),
        face_indices=tuple(face),
        face_slices=slices,
        sequence_length=raw["sequence_length"],
        target_fps=raw["target_fps"],
    )


SPEC = load_spec()
