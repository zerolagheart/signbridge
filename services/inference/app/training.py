"""Training for both recognisers. Used by `POST /train` and `ml/train.py`."""
from __future__ import annotations

import logging
import math
import threading
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

import numpy as np
import torch
from torch import nn
from torch.utils.data import DataLoader, Dataset

from .features import (
    SEQUENCE_FEATURE_DIM,
    STATIC_FEATURE_DIM,
    augment_frame,
    augment_sequence,
    any_hand,
    prepare_sequence,
    static_features,
)
from .nets import build_model
from .registry import Kind, ModelRegistry, save_checkpoint
from .samples import SampleStore, load_landmarks
from .spec import SPEC

log = logging.getLogger(__name__)

MIN_CLASSES = 2
MIN_SAMPLES_PER_CLASS = 5
IN_MEMORY_LIMIT = 6000


class TrainingError(RuntimeError):
    pass


@dataclass
class TrainConfig:
    kind: Kind
    epochs: int | None = None
    batch_size: int = 64
    lr: float = 2e-3
    weight_decay: float = 1e-2
    val_fraction: float = 0.2
    arch: str = "transformer"       # sequence only: transformer | gru
    seed: int = 0
    patience: int = 25
    num_workers: int = 0
    source: str = "studio"

    def resolved_epochs(self, n_samples: int) -> int:
        if self.epochs:
            return self.epochs
        base = 60 if self.kind == "static" else 80
        return base if n_samples < 5000 else 30


ProgressFn = Callable[[dict[str, Any]], None]


# ---------------------------------------------------------------- data


def _split(items: list[tuple[Path, str]], val_fraction: float, seed: int):
    by_label: dict[str, list[Path]] = defaultdict(list)
    for p, label in items:
        by_label[label].append(p)
    rng = np.random.default_rng(seed)
    train, val = [], []
    for label, paths in by_label.items():
        paths = list(paths)
        rng.shuffle(paths)
        n_val = int(round(len(paths) * val_fraction)) if len(paths) >= 5 else 0
        val += [(p, label) for p in paths[:n_val]]
        train += [(p, label) for p in paths[n_val:]]
    return train, val


class SequenceDataset(Dataset):
    def __init__(self, items: list[tuple[Path, str]], label_to_idx: dict[str, int], augment: bool, seed: int):
        self.items = items
        self.label_to_idx = label_to_idx
        self.augment = augment
        self.rng = np.random.default_rng(seed)
        self.cache: dict[int, np.ndarray] | None = {} if len(items) <= IN_MEMORY_LIMIT else None

    def __len__(self) -> int:
        return len(self.items)

    def _raw(self, i: int) -> np.ndarray:
        if self.cache is not None and i in self.cache:
            return self.cache[i]
        arr = load_landmarks(self.items[i][0])
        if self.cache is not None:
            self.cache[i] = arr
        return arr

    def __getitem__(self, i: int):
        seq = self._raw(i)
        if self.augment:
            seq = augment_sequence(seq, self.rng)
        feats = prepare_sequence(seq)
        if feats is None:  # augmentation cropped away every hand frame; fall back to clean
            feats = prepare_sequence(self._raw(i))
        if feats is None:
            feats = np.zeros((SPEC.sequence_length, SEQUENCE_FEATURE_DIM), dtype=np.float32)
        return torch.from_numpy(feats), self.label_to_idx[self.items[i][1]]


class StaticDataset(Dataset):
    """Every hand-visible frame of a sample is an example; split is per sample."""

    def __init__(self, items: list[tuple[Path, str]], label_to_idx: dict[str, int], augment: bool, seed: int):
        self.frames: list[np.ndarray] = []
        self.labels: list[int] = []
        for path, label in items:
            for f in load_landmarks(path):
                if any_hand(f):
                    self.frames.append(f)
                    self.labels.append(label_to_idx[label])
        self.augment = augment
        self.rng = np.random.default_rng(seed)

    def __len__(self) -> int:
        return len(self.frames)

    def __getitem__(self, i: int):
        f = self.frames[i]
        if self.augment:
            f = augment_frame(f, self.rng)
        feats = static_features(f)
        if feats is None:
            feats = static_features(self.frames[i])
        return torch.from_numpy(feats), self.labels[i]


# ---------------------------------------------------------------- training


def train_model(store: SampleStore, models_dir: Path, cfg: TrainConfig,
                progress: ProgressFn | None = None, stop: threading.Event | None = None) -> dict[str, Any]:
    torch.manual_seed(cfg.seed)
    progress = progress or (lambda _: None)
    items = list(store.iter_samples(cfg.kind))
    counts = Counter(label for _, label in items)
    eligible = {l for l, n in counts.items() if n >= MIN_SAMPLES_PER_CLASS}
    skipped = {l: n for l, n in counts.items() if l not in eligible}
    if len(eligible) < MIN_CLASSES:
        raise TrainingError(
            f"need at least {MIN_CLASSES} labels with ≥{MIN_SAMPLES_PER_CLASS} samples each; "
            f"have {dict(counts) or 'none'}"
        )
    items = [(p, l) for p, l in items if l in eligible]
    labels = sorted(eligible)
    label_to_idx = {l: i for i, l in enumerate(labels)}
    train_items, val_items = _split(items, cfg.val_fraction, cfg.seed)

    ds_cls = StaticDataset if cfg.kind == "static" else SequenceDataset
    train_ds = ds_cls(train_items, label_to_idx, augment=True, seed=cfg.seed)
    val_ds = ds_cls(val_items, label_to_idx, augment=False, seed=cfg.seed) if val_items else None
    train_dl = DataLoader(train_ds, batch_size=cfg.batch_size, shuffle=True, num_workers=cfg.num_workers,
                          drop_last=len(train_ds) > cfg.batch_size)
    val_dl = DataLoader(val_ds, batch_size=256, num_workers=cfg.num_workers) if val_ds else None

    config: dict[str, Any] = {
        "kind": cfg.kind,
        "arch": "mlp" if cfg.kind == "static" else cfg.arch,
        "in_dim": STATIC_FEATURE_DIM if cfg.kind == "static" else SEQUENCE_FEATURE_DIM,
        "n_classes": len(labels),
        "seq_len": SPEC.sequence_length,
        "labels": labels,
        "spec_version": SPEC.version,
        "hparams": {},
    }
    model = build_model(config)
    epochs = cfg.resolved_epochs(len(items))
    opt = torch.optim.AdamW(model.parameters(), lr=cfg.lr, weight_decay=cfg.weight_decay)
    steps = max(1, epochs * max(1, len(train_dl)))
    warmup = max(1, steps // 20)
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda s: min(1.0, (s + 1) / warmup) * 0.5 * (1 + math.cos(math.pi * min(s, steps) / steps)))
    loss_fn = nn.CrossEntropyLoss(label_smoothing=0.1)

    best_state, best_acc, best_top5, best_epoch, since_best = None, -1.0, None, 0, 0
    per_class: dict[str, float] = {}
    started = time.time()
    for epoch in range(1, epochs + 1):
        if stop is not None and stop.is_set():
            raise TrainingError("training cancelled")
        model.train()
        total, n = 0.0, 0
        for x, y in train_dl:
            opt.zero_grad(set_to_none=True)
            loss = loss_fn(model(x), y)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            sched.step()
            total += loss.item() * len(y)
            n += len(y)
        train_loss = total / max(n, 1)

        if val_dl is not None:
            acc, top5, pc = _evaluate(model, val_dl, labels)
        else:
            acc, top5, pc = None, None, {}
        score = acc if acc is not None else -train_loss
        if score > best_acc:
            best_acc, best_top5, best_epoch, per_class = score, top5, epoch, pc
            best_state = {k: v.detach().clone() for k, v in model.state_dict().items()}
            since_best = 0
        else:
            since_best += 1
        progress({"epoch": epoch, "epochs": epochs, "train_loss": round(train_loss, 4),
                  "val_accuracy": None if acc is None else round(acc, 4)})
        if val_dl is not None and since_best >= cfg.patience:
            break

    assert best_state is not None
    model.load_state_dict(best_state)
    meta = {
        "kind": cfg.kind,
        "arch": config["arch"],
        "labels": labels,
        "trained_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "train_seconds": round(time.time() - started, 1),
        "epochs": best_epoch,
        "num_samples": len(items),
        "num_train": len(train_items),
        "num_val": len(val_items),
        "val_accuracy": round(best_acc, 4) if val_dl is not None else None,
        "val_top5": None if best_top5 is None else round(best_top5, 4),
        "per_class_val_accuracy": per_class,
        "skipped_labels": skipped,
        "source": cfg.source,
        "spec_version": SPEC.version,
    }
    save_checkpoint(models_dir, cfg.kind, model, config, meta)
    return meta


@torch.inference_mode()
def _evaluate(model: nn.Module, dl: DataLoader, labels: list[str]):
    model.eval()
    correct = top5 = n = 0
    per_c = np.zeros(len(labels))
    per_n = np.zeros(len(labels))
    for x, y in dl:
        logits = model(x)
        pred = logits.argmax(-1)
        correct += int((pred == y).sum())
        k = min(5, logits.shape[-1])
        top5 += int((logits.topk(k, dim=-1).indices == y[:, None]).any(-1).sum())
        n += len(y)
        for yi, pi in zip(y.tolist(), pred.tolist()):
            per_n[yi] += 1
            per_c[yi] += int(yi == pi)
    pc = {labels[i]: round(float(per_c[i] / per_n[i]), 3) for i in range(len(labels)) if per_n[i]}
    return correct / max(n, 1), top5 / max(n, 1), pc


# ---------------------------------------------------------------- background jobs


@dataclass
class JobStatus:
    state: str = "idle"            # idle | running | done | error
    kind: str | None = None
    epoch: int = 0
    epochs: int = 0
    train_loss: float | None = None
    val_accuracy: float | None = None
    message: str | None = None
    started_at: float | None = None
    finished_at: float | None = None
    result: dict[str, Any] | None = field(default=None)


class TrainingManager:
    """Runs one training job at a time in a background thread."""

    def __init__(self, store: SampleStore, registry: ModelRegistry):
        self.store = store
        self.registry = registry
        self.status = JobStatus()
        self._lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()

    def start(self, cfg: TrainConfig) -> JobStatus:
        with self._lock:
            if self._thread and self._thread.is_alive():
                raise TrainingError("a training job is already running")
            self._stop.clear()
            self.status = JobStatus(state="running", kind=cfg.kind, started_at=time.time(),
                                    message="loading samples")
            self._thread = threading.Thread(target=self._run, args=(cfg,), daemon=True)
            self._thread.start()
            return self.status

    def cancel(self) -> None:
        self._stop.set()

    def _run(self, cfg: TrainConfig) -> None:
        def on_progress(p: dict[str, Any]) -> None:
            self.status.epoch = p["epoch"]
            self.status.epochs = p["epochs"]
            self.status.train_loss = p["train_loss"]
            self.status.val_accuracy = p["val_accuracy"]
            self.status.message = "training"

        try:
            meta = train_model(self.store, self.registry.models_dir, cfg, on_progress, self._stop)
            self.registry.reload()
            self.status.state = "done"
            self.status.result = {k: meta[k] for k in ("labels", "val_accuracy", "val_top5", "num_samples",
                                                       "epochs", "skipped_labels", "per_class_val_accuracy")}
            self.status.message = "model trained and loaded"
        except Exception as exc:
            log.exception("training failed")
            self.status.state = "error"
            self.status.message = str(exc)
        finally:
            self.status.finished_at = time.time()
