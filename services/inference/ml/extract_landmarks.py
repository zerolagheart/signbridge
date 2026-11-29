"""Extract landmarks from image or video datasets with OpenCV + MediaPipe Holistic.

Expected layout:  ROOT/<label>/<file>   (images: .jpg/.png, videos: .mp4/.mov/.avi/.webm)

    # ASL alphabet photo sets -> static (handshape) samples, one image per sample
    python -m ml.extract_landmarks --root datasets/asl_alphabet --kind static --model holistic_landmarker.task

    # WLASL-style clips -> sequence samples, resampled to the service's target fps
    python -m ml.extract_landmarks --root datasets/wlasl_clips --kind sequence --model holistic_landmarker.task

Model file (download once):
https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from ml import _common  # noqa: F401
from app.config import settings
from app.features import NUM_POINTS, trim_inactive
from app.samples import MAX_FRAMES, SampleError, SampleStore
from app.spec import SPEC

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
VIDEO_EXT = {".mp4", ".mov", ".avi", ".webm", ".mkv"}


def _to_array(landmarks, indices=None) -> np.ndarray | None:
    if not landmarks:
        return None
    pts = landmarks if indices is None else [landmarks[i] for i in indices]
    return np.array([[p.x, p.y, p.z] for p in pts], dtype=np.float32)


def result_to_frame(res) -> np.ndarray:
    """MediaPipe HolisticLandmarkerResult -> raw (P, 3) frame in the shared layout."""
    f = np.full((NUM_POINTS, 3), np.nan, dtype=np.float32)
    h = SPEC.hand_points
    parts = [
        (slice(0, h), _to_array(res.left_hand_landmarks)),
        (slice(h, 2 * h), _to_array(res.right_hand_landmarks)),
        (slice(2 * h, 2 * h + SPEC.pose_points), _to_array(res.pose_landmarks, SPEC.pose_indices)),
        (slice(2 * h + SPEC.pose_points, NUM_POINTS), _to_array(res.face_landmarks, SPEC.face_indices)),
    ]
    for sl, arr in parts:
        if arr is not None:
            f[sl] = arr
    return f


def make_landmarker(model: Path, video: bool):
    from mediapipe.tasks.python import BaseOptions
    from mediapipe.tasks.python.vision import HolisticLandmarker, HolisticLandmarkerOptions, RunningMode

    opts = HolisticLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model)),
        running_mode=RunningMode.VIDEO if video else RunningMode.IMAGE,
    )
    return HolisticLandmarker.create_from_options(opts)


def _mp_image(bgr):
    import cv2
    import mediapipe as mp

    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    return mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)


def extract_image(path: Path, landmarker) -> np.ndarray | None:
    import cv2

    img = cv2.imread(str(path))
    if img is None:
        return None
    return result_to_frame(landmarker.detect(_mp_image(img)))[None]


def extract_video(path: Path, model: Path, fps: int) -> np.ndarray | None:
    import cv2

    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        return None
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    step = max(1, round(src_fps / fps))
    frames, i = [], 0
    # a fresh graph per clip, because VIDEO-mode timestamps must increase monotonically
    with make_landmarker(model, video=True) as lm:
        while True:
            ok, bgr = cap.read()
            if not ok:
                break
            if i % step == 0:
                frames.append(result_to_frame(lm.detect_for_video(_mp_image(bgr), int(i * 1000 / src_fps))))
            i += 1
    cap.release()
    if not frames:
        return None
    seq = trim_inactive(np.stack(frames))
    if len(seq) > MAX_FRAMES:
        seq = seq[np.linspace(0, len(seq) - 1, MAX_FRAMES).round().astype(int)]
    return seq if len(seq) else None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", required=True, type=Path)
    ap.add_argument("--kind", choices=["static", "sequence"], required=True)
    ap.add_argument("--model", required=True, type=Path, help="path to holistic_landmarker.task")
    ap.add_argument("--per-label", type=int, default=0, help="cap files per label (0 = all)")
    ap.add_argument("--data-dir", type=Path, default=settings.data_dir)
    args = ap.parse_args()

    store = SampleStore(args.data_dir)
    ok = bad = 0
    with make_landmarker(args.model, video=False) as image_lm:
        for label_dir in sorted(p for p in args.root.iterdir() if p.is_dir()):
            files = sorted(p for p in label_dir.iterdir() if p.suffix.lower() in IMAGE_EXT | VIDEO_EXT)
            if args.per_label:
                files = files[: args.per_label]
            for f in files:
                if f.suffix.lower() in IMAGE_EXT:
                    seq = extract_image(f, image_lm)
                else:
                    seq = extract_video(f, args.model, SPEC.target_fps)
                try:
                    if seq is None:
                        raise SampleError("unreadable file")
                    store.add(args.kind, label_dir.name, seq, source=f"extract:{args.root.name}")
                    ok += 1
                except SampleError:
                    bad += 1
            print(f"{label_dir.name}: {ok} ok / {bad} skipped so far", flush=True)
    print(f"done: {ok} samples written to {args.data_dir / args.kind}")


if __name__ == "__main__":
    main()
