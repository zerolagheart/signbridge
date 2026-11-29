"""Train a recogniser from the sample store.

    python -m ml.train --kind static                 # letters / digits
    python -m ml.train --kind sequence --arch transformer --epochs 40 --workers 4
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from ml import _common  # noqa: F401  (path setup)
from app.config import settings
from app.samples import SampleStore
from app.training import TrainConfig, train_model


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--kind", choices=["static", "sequence"], required=True)
    ap.add_argument("--arch", choices=["transformer", "gru"], default="transformer")
    ap.add_argument("--epochs", type=int)
    ap.add_argument("--batch-size", type=int, default=64)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--workers", type=int, default=0)
    ap.add_argument("--data-dir", type=Path, default=settings.data_dir)
    ap.add_argument("--models-dir", type=Path, default=settings.models_dir)
    ap.add_argument("--source", default="studio", help="free-text provenance stored in meta.json")
    args = ap.parse_args()

    cfg = TrainConfig(kind=args.kind, arch=args.arch, epochs=args.epochs, batch_size=args.batch_size,
                      lr=args.lr, num_workers=args.workers, source=args.source)

    def report(p):
        acc = "-" if p["val_accuracy"] is None else f"{p['val_accuracy']:.3f}"
        print(f"epoch {p['epoch']:>3}/{p['epochs']}  loss {p['train_loss']:.4f}  val_acc {acc}", flush=True)

    meta = train_model(SampleStore(args.data_dir), args.models_dir, cfg, report)
    summary = {k: meta[k] for k in ("labels", "num_samples", "num_train", "num_val", "val_accuracy",
                                    "val_top5", "epochs", "skipped_labels")}
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
