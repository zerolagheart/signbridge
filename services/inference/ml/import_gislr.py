"""Import Google's Isolated Sign Language Recognition dataset (Kaggle "asl-signs").

The dataset already contains MediaPipe Holistic landmarks for ~94k clips of
250 signs, so no video processing is needed. Download it yourself from
https://www.kaggle.com/competitions/asl-signs/data (you must accept the
competition rules there), then:

    python -m ml.import_gislr --root path/to/asl-signs --signs 50 --per-sign 200
    python -m ml.train --kind sequence --source gislr --workers 4
"""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from ml import _common  # noqa: F401
from app.config import settings
from app.features import trim_inactive
from app.samples import MAX_FRAMES, SampleError, SampleStore
from app.spec import SPEC

# Row offsets of each landmark type inside a GISLR frame (543 rows per frame).
OFFSETS = {"face": 0, "left_hand": 468, "pose": 489, "right_hand": 522}
N_ROWS = 543


def _subset_index() -> np.ndarray:
    idx = [OFFSETS["left_hand"] + i for i in range(SPEC.hand_points)]
    idx += [OFFSETS["right_hand"] + i for i in range(SPEC.hand_points)]
    idx += [OFFSETS["pose"] + i for i in SPEC.pose_indices]
    idx += [OFFSETS["face"] + i for i in SPEC.face_indices]
    return np.asarray(idx)


SUBSET = _subset_index()


def load_parquet(path: Path) -> np.ndarray:
    import pandas as pd

    df = pd.read_parquet(path, columns=["frame", "type", "landmark_index", "x", "y", "z"])
    frames = np.sort(df["frame"].unique())
    fpos = {f: i for i, f in enumerate(frames)}
    out = np.full((len(frames), N_ROWS, 3), np.nan, dtype=np.float32)
    rows = df["type"].map(OFFSETS).to_numpy() + df["landmark_index"].to_numpy()
    fi = df["frame"].map(fpos).to_numpy()
    out[fi, rows] = df[["x", "y", "z"]].to_numpy(dtype=np.float32)
    return out[:, SUBSET]


def _convert(job: tuple[str, str]) -> tuple[str, np.ndarray | None]:
    path, label = job
    try:
        seq = trim_inactive(load_parquet(Path(path)))
    except Exception:  # corrupt file: skip and keep going
        return label, None
    if len(seq) < 4:
        return label, None
    if len(seq) > MAX_FRAMES:
        seq = seq[np.linspace(0, len(seq) - 1, MAX_FRAMES).round().astype(int)]
    return label, seq


def main() -> None:
    import pandas as pd

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", required=True, type=Path, help="folder containing train.csv")
    ap.add_argument("--signs", type=int, default=250, help="keep the N most frequent signs")
    ap.add_argument("--only", nargs="*", help="explicit list of signs to import")
    ap.add_argument("--per-sign", type=int, default=0, help="cap samples per sign (0 = all)")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--data-dir", type=Path, default=settings.data_dir)
    args = ap.parse_args()

    meta = pd.read_csv(args.root / "train.csv")
    if args.only:
        wanted = {s.lower() for s in args.only}
        meta = meta[meta["sign"].str.lower().isin(wanted)]
    else:
        top = meta["sign"].value_counts().index[: args.signs]
        meta = meta[meta["sign"].isin(top)]
    if args.per_sign:
        meta = meta.groupby("sign", group_keys=False).head(args.per_sign)

    store = SampleStore(args.data_dir)
    jobs = [(str(args.root / p), s) for p, s in zip(meta["path"], meta["sign"])]
    ok = bad = 0
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for i, (label, seq) in enumerate(pool.map(_convert, jobs, chunksize=32), 1):
            if seq is None:
                bad += 1
            else:
                try:
                    store.add("sequence", label.replace("_", " "), seq, source="gislr")
                    ok += 1
                except SampleError:
                    bad += 1
            if i % 500 == 0:
                print(f"{i}/{len(jobs)} processed ({ok} imported, {bad} skipped)", flush=True)
    print(f"done: {ok} imported, {bad} skipped -> {args.data_dir / 'sequence'}")


if __name__ == "__main__":
    main()
