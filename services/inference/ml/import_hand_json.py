"""Import single-hand landmark JSON files as static (handshape) samples.

Expected layout:  ROOT/<label>/<file>.json, each file a list of 21 MediaPipe hand
landmarks [{"x": .., "y": .., "z": ..}, ...] in normalised image coordinates.
This is the format of the ASLNow! fingerspelling set (MIT licence):
https://huggingface.co/datasets/sid220/asl-now-fingerspelling

    python -m ml.import_hand_json --root datasets/asl-now-fingerspelling --source "asl-now-fingerspelling (MIT)"

Such files do not record which hand was used. Each one is stored as a two-frame
sample: the hand as a right hand, then mirrored as a left hand. The static
features canonicalise every hand to a right hand, so the model learns the
handshape for either hand. Both frames stay in one sample, and the train /
validation split is per sample, so a mirrored copy never leaks into validation.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from ml import _common  # noqa: F401
from app.config import settings
from app.features import LH, NUM_POINTS, RH
from app.samples import SampleError, SampleStore
from app.spec import SPEC


def load_hand(path: Path) -> np.ndarray:
    points = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(points, list) or len(points) != SPEC.hand_points:
        raise ValueError(f"expected {SPEC.hand_points} landmarks")
    hand = np.array([[float(p["x"]), float(p["y"]), float(p["z"])] for p in points], dtype=np.float32)
    if not np.isfinite(hand).all():
        raise ValueError("non-finite coordinates")
    return hand


def to_sample(hand: np.ndarray) -> np.ndarray:
    frames = np.full((2, NUM_POINTS, 3), np.nan, dtype=np.float32)
    frames[0, RH] = hand
    mirrored = hand.copy()
    mirrored[:, 0] = 1.0 - mirrored[:, 0]
    frames[1, LH] = mirrored
    return frames


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", type=Path, required=True)
    ap.add_argument("--data-dir", type=Path, default=settings.data_dir)
    ap.add_argument("--source", default="hand-json import")
    args = ap.parse_args()

    store = SampleStore(args.data_dir)
    added: dict[str, int] = {}
    skipped = 0
    for label_dir in sorted(p for p in args.root.iterdir() if p.is_dir() and not p.name.startswith(".")):
        for f in sorted(label_dir.glob("*.json")):
            try:
                store.add("static", label_dir.name, to_sample(load_hand(f)), source=args.source)
            except (ValueError, KeyError, TypeError, SampleError) as e:
                skipped += 1
                print(f"skip {f.relative_to(args.root)}: {e}")
                continue
            added[label_dir.name] = added.get(label_dir.name, 0) + 1
    print(f"added {sum(added.values())} samples across {len(added)} labels, skipped {skipped}")
    print(", ".join(f"{k}:{v}" for k, v in added.items()))


if __name__ == "__main__":
    main()
