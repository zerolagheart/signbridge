"""PyTorch networks for handshape (static) and sign (sequence) recognition."""
from __future__ import annotations

from typing import Any

import torch
from torch import nn


class StaticClassifier(nn.Module):
    """MLP over a single canonicalised hand (fingerspelling letters, digits)."""

    def __init__(self, in_dim: int, n_classes: int, hidden: int = 256, dropout: float = 0.25):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(in_dim, hidden),
            nn.LayerNorm(hidden),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(hidden, hidden // 2),
            nn.LayerNorm(hidden // 2),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(hidden // 2, n_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


class SequenceTransformer(nn.Module):
    """Transformer encoder over a fixed-length landmark sequence."""

    def __init__(self, in_dim: int, n_classes: int, seq_len: int, d_model: int = 192,
                 n_layers: int = 3, n_heads: int = 4, dropout: float = 0.2):
        super().__init__()
        self.inp = nn.Sequential(nn.Linear(in_dim, d_model), nn.LayerNorm(d_model), nn.GELU(),
                                 nn.Dropout(dropout))
        self.pos = nn.Parameter(torch.zeros(1, seq_len, d_model))
        nn.init.trunc_normal_(self.pos, std=0.02)
        layer = nn.TransformerEncoderLayer(d_model, n_heads, dim_feedforward=d_model * 2,
                                           dropout=dropout, batch_first=True, norm_first=True,
                                           activation="gelu")
        self.encoder = nn.TransformerEncoder(layer, n_layers, enable_nested_tensor=False)
        self.head = nn.Sequential(nn.LayerNorm(d_model), nn.Dropout(dropout), nn.Linear(d_model, n_classes))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h = self.inp(x) + self.pos[:, : x.shape[1]]
        h = self.encoder(h)
        return self.head(h.mean(dim=1))


class SequenceGRU(nn.Module):
    """Bidirectional GRU alternative — fewer parameters, good for tiny datasets."""

    def __init__(self, in_dim: int, n_classes: int, hidden: int = 128, n_layers: int = 2,
                 dropout: float = 0.2, **_: Any):
        super().__init__()
        self.inp = nn.Sequential(nn.Linear(in_dim, hidden), nn.LayerNorm(hidden), nn.GELU())
        self.gru = nn.GRU(hidden, hidden, n_layers, batch_first=True, bidirectional=True,
                          dropout=dropout if n_layers > 1 else 0.0)
        self.head = nn.Sequential(nn.LayerNorm(hidden * 4), nn.Dropout(dropout),
                                  nn.Linear(hidden * 4, n_classes))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h, _ = self.gru(self.inp(x))
        pooled = torch.cat([h.mean(dim=1), h[:, -1]], dim=-1)
        return self.head(pooled)


def build_model(config: dict[str, Any]) -> nn.Module:
    """Instantiate from a checkpoint config: {kind, arch, in_dim, n_classes, hparams}."""
    hp = dict(config.get("hparams", {}))
    if config["kind"] == "static":
        return StaticClassifier(config["in_dim"], config["n_classes"], **hp)
    arch = config.get("arch", "transformer")
    if arch == "transformer":
        return SequenceTransformer(config["in_dim"], config["n_classes"], config["seq_len"], **hp)
    if arch == "gru":
        return SequenceGRU(config["in_dim"], config["n_classes"], **hp)
    raise ValueError(f"unknown architecture '{arch}'")
