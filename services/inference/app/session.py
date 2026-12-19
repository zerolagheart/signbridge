"""Per-connection recognition state machine.

Turns a stream of landmark frames into discrete, confidence-scored tokens.
It never invents output: with no model loaded it only reports live status.
"""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import Any, Literal

import numpy as np

from .features import (
    any_hand,
    brow_score,
    motion_energy,
    prepare_sequence,
    static_features,
)
from .registry import NONE_LABEL, ModelRegistry

Mode = Literal["auto", "spelling", "signs"]


@dataclass
class Tuning:
    """Timing is expressed in frames at ~20 fps (the browser's target rate)."""

    # spelling
    ema_alpha: float = 0.45
    hold_frames: int = 7          # stable arg-max frames before a letter is accepted
    still_motion: float = 0.12    # palm-lengths/frame; below = hand is holding a shape
    release_motion: float = 0.35  # above = hand moved, the same letter may repeat
    release_gap_frames: int = 3   # hand-less frames that count as a drop; shorter gaps are tracking flicker
    unclear_hold_frames: int = 30
    # signs
    min_frames: int = 12
    max_window: int = 48
    stride: int = 4
    vote_k: int = 5
    vote_m: int = 3
    cooldown_frames: int = 16
    unclear_active_frames: int = 44
    buffer_frames: int = 120
    # non-manual
    brow_raise_ratio: float = 0.08
    # output
    live_interval_ms: int = 160


@dataclass
class SessionConfig:
    mode: Mode = "auto"
    threshold: float = 0.6
    pause_ms: int = 700


def _top(probs: np.ndarray, labels: list[str], k: int = 3) -> list[dict[str, Any]]:
    order = np.argsort(-probs)
    out = []
    for i in order:
        if labels[i] == NONE_LABEL:
            continue
        out.append({"label": labels[i], "confidence": round(float(probs[i]), 4)})
        if len(out) == k:
            break
    return out


@dataclass
class _SpellState:
    ema: np.ndarray | None = None
    stable_idx: int = -1
    stable_count: int = 0
    last_letter: str | None = None
    released: bool = True
    lowconf_hold: int = 0
    unclear_sent: bool = False
    last_probs: np.ndarray | None = None

    def reset(self) -> None:
        self.ema = None
        self.stable_idx = -1
        self.stable_count = 0
        self.released = True
        self.lowconf_hold = 0
        self.unclear_sent = False


@dataclass
class _SignState:
    votes: deque = field(default_factory=lambda: deque(maxlen=5))
    since_classify: int = 0
    since_token: int = 10_000
    last_sign: str | None = None
    active_no_token: int = 0
    last_probs: np.ndarray | None = None

    def reset(self) -> None:
        self.votes.clear()
        self.since_classify = 0
        self.active_no_token = 0


class RecognitionSession:
    def __init__(self, registry: ModelRegistry, config: SessionConfig | None = None,
                 tuning: Tuning | None = None):
        self.registry = registry
        self.config = config or SessionConfig()
        self.tune = tuning or Tuning()
        self.buffer: deque[np.ndarray] = deque(maxlen=self.tune.buffer_frames)
        self.prev: np.ndarray | None = None
        self.motion = deque(maxlen=4)
        self.last_hand_t: float | None = None
        self.paused = True
        self.last_live_t = 0.0
        self.last_frame_t = 0.0
        self.brow_baseline: float | None = None
        self.brow_raised_frames = 0
        self.segment_frames = 0
        self.no_hand_frames = 0
        self.spell = _SpellState()
        self.sign = _SignState(votes=deque(maxlen=self.tune.vote_k))
        self.last_path: str | None = None

    # ------------------------------------------------------------------ control
    def configure(self, mode: str | None = None, threshold: float | None = None,
                  pause_ms: int | None = None) -> None:
        if mode in ("auto", "spelling", "signs"):
            self.config.mode = mode  # type: ignore[assignment]
        if threshold is not None:
            self.config.threshold = float(min(max(threshold, 0.05), 0.99))
        if pause_ms is not None:
            self.config.pause_ms = int(min(max(pause_ms, 200), 5000))

    def reset(self) -> None:
        self.buffer.clear()
        self.prev = None
        self.motion.clear()
        self.paused = True
        self.last_hand_t = None
        self.segment_frames = 0
        self.brow_raised_frames = 0
        self.spell.reset()
        self.spell.last_letter = None
        self.sign.reset()
        self.sign.last_sign = None

    def _paths(self) -> tuple[bool, bool]:
        has_static = self.registry.get("static") is not None
        has_seq = self.registry.get("sequence") is not None
        mode = self.config.mode
        return (has_static and mode in ("auto", "spelling"), has_seq and mode in ("auto", "signs"))

    # ------------------------------------------------------------------ main entry
    def process(self, t: float, frame: np.ndarray) -> list[dict[str, Any]]:
        events: list[dict[str, Any]] = []
        hands = any_hand(frame)
        motion = motion_energy(self.prev, frame) if hands else 0.0
        self.prev = frame if hands else None
        self.motion.append(motion)
        motion_avg = float(np.mean(self.motion)) if self.motion else 0.0
        self.last_frame_t = t

        self._track_brows(frame, hands)

        if not hands:
            self.no_hand_frames += 1
            if self.no_hand_frames >= self.tune.release_gap_frames:
                # a deliberate hand drop lets the same letter be spelled again (double letters)
                self.spell.released = True
                self.spell.stable_count = 0
            if (not self.paused and self.last_hand_t is not None
                    and t - self.last_hand_t >= self.config.pause_ms):
                events.extend(self.flush(t))
                events.append({"type": "pause", "t": t})
                self.paused = True
        else:
            self.no_hand_frames = 0
            self.last_hand_t = t
            self.paused = False
            self.segment_frames += 1
            self.buffer.append(frame)
            use_spell, use_signs = self._paths()
            both = use_spell and use_signs
            still = motion_avg < self.tune.still_motion
            if use_spell and (not both or still):
                events.extend(self._spelling_step(t, frame, motion_avg))
            elif use_spell:
                # moving hand in auto mode: allow the same letter to repeat later
                self.spell.stable_count = 0
                self.spell.released = True
            if use_signs and (not both or not still):
                events.extend(self._signs_step(t, motion_avg, gated=both))

        if t - self.last_live_t >= self.tune.live_interval_ms:
            self.last_live_t = t
            events.append(self._live(t, hands, motion_avg))
        return events

    def flush(self, t: float) -> list[dict[str, Any]]:
        """End of an active segment: classify the remaining tail once."""
        events: list[dict[str, Any]] = []
        _, use_signs = self._paths()
        if use_signs and len(self.buffer) >= self.tune.min_frames + 4:
            res = self._classify_window(list(self.buffer))
            if res is not None:
                probs, labels = res
                i = int(np.argmax(probs))
                label, conf = labels[i], float(probs[i])
                recent_dup = label == self.sign.last_sign and self.sign.since_token < self.tune.cooldown_frames
                if label != NONE_LABEL and conf >= self.config.threshold and not recent_dup:
                    events.append(self._token(t, "sign", label, conf, _top(probs, labels)))
                    self.sign.last_sign = label
                    self.sign.since_token = 0
                elif label != NONE_LABEL and self.sign.active_no_token >= self.tune.min_frames:
                    events.append(self._unclear(t, "sign", _top(probs, labels)))
        self.buffer.clear()
        self.sign.reset()
        self.spell.reset()
        self.segment_frames = 0
        self.brow_raised_frames = 0
        return events

    # ------------------------------------------------------------------ spelling
    def _spelling_step(self, t: float, frame: np.ndarray, motion_avg: float) -> list[dict[str, Any]]:
        feats = static_features(frame)
        if feats is None:
            return []
        res = self.registry.predict("static", feats[None])
        if res is None:
            return []
        probs, labels = res
        probs = probs[0]
        s = self.spell
        s.ema = probs if s.ema is None or len(s.ema) != len(probs) else (
            self.tune.ema_alpha * probs + (1 - self.tune.ema_alpha) * s.ema)
        s.last_probs = s.ema
        self.last_path = "spelling"
        idx = int(np.argmax(s.ema))
        label, conf = labels[idx], float(s.ema[idx])

        if motion_avg > self.tune.release_motion or conf < self.config.threshold * 0.6:
            s.released = True
        if label != s.last_letter:
            s.released = True

        if idx == s.stable_idx:
            s.stable_count += 1
        else:
            s.stable_idx, s.stable_count = idx, 1
            s.lowconf_hold, s.unclear_sent = 0, False

        events: list[dict[str, Any]] = []
        if label == NONE_LABEL:
            return events
        if conf >= self.config.threshold:
            s.lowconf_hold = 0
            if s.stable_count >= self.tune.hold_frames and s.released:
                events.append(self._token(t, "letter", label, conf, _top(s.ema, labels)))
                s.last_letter = label
                s.released = False
                s.stable_count = 0
        elif motion_avg < self.tune.still_motion:
            s.lowconf_hold += 1
            if s.lowconf_hold >= self.tune.unclear_hold_frames and not s.unclear_sent:
                events.append(self._unclear(t, "letter", _top(s.ema, labels)))
                s.unclear_sent = True
        return events

    # ------------------------------------------------------------------ signs
    def _classify_window(self, frames: list[np.ndarray]) -> tuple[np.ndarray, list[str]] | None:
        window = np.stack(frames[-self.tune.max_window:])
        feats = prepare_sequence(window)
        if feats is None:
            return None
        res = self.registry.predict("sequence", feats[None])
        if res is None:
            return None
        probs, labels = res
        self.sign.last_probs = probs[0]
        self.last_path = "signs"
        return probs[0], labels

    def _signs_step(self, t: float, motion_avg: float, gated: bool) -> list[dict[str, Any]]:
        g = self.sign
        g.since_classify += 1
        g.since_token += 1
        if gated and motion_avg >= self.tune.still_motion:
            g.active_no_token += 1
        elif not gated:
            g.active_no_token += 1
        if len(self.buffer) < self.tune.min_frames or g.since_classify < self.tune.stride:
            return []
        g.since_classify = 0
        res = self._classify_window(list(self.buffer))
        if res is None:
            return []
        probs, labels = res
        i = int(np.argmax(probs))
        g.votes.append((labels[i], float(probs[i]), probs))

        events: list[dict[str, Any]] = []
        label = labels[i]
        hits = [p for (l, p, _) in g.votes if l == label]
        mean_conf = float(np.mean(hits))
        recent_dup = label == g.last_sign and g.since_token < self.tune.cooldown_frames
        if (label != NONE_LABEL and len(hits) >= self.tune.vote_m
                and mean_conf >= self.config.threshold and not recent_dup):
            avg = np.mean([pp for (l, _, pp) in g.votes if l == label], axis=0)
            events.append(self._token(t, "sign", label, mean_conf, _top(avg, labels)))
            g.last_sign = label
            g.since_token = 0
            g.active_no_token = 0
            g.votes.clear()
            # start the next sign from fresh frames
            keep = list(self.buffer)[-4:]
            self.buffer.clear()
            self.buffer.extend(keep)
        elif label == NONE_LABEL:
            g.active_no_token = max(0, g.active_no_token - self.tune.stride)
        elif g.active_no_token >= self.tune.unclear_active_frames:
            avg = np.mean([pp for (_, _, pp) in g.votes], axis=0)
            events.append(self._unclear(t, "sign", _top(avg, labels)))
            g.active_no_token = 0
            g.votes.clear()
            keep = list(self.buffer)[-4:]
            self.buffer.clear()
            self.buffer.extend(keep)
        return events

    # ------------------------------------------------------------------ non-manual
    def _track_brows(self, frame: np.ndarray, hands: bool) -> None:
        score = brow_score(frame)
        if score is None:
            return
        if not hands:
            # neutral face while not signing -> slow-moving baseline
            self.brow_baseline = score if self.brow_baseline is None else 0.95 * self.brow_baseline + 0.05 * score
        elif self.brow_baseline is not None and score > self.brow_baseline * (1 + self.tune.brow_raise_ratio):
            self.brow_raised_frames += 1

    def _non_manual(self) -> dict[str, Any]:
        if self.brow_baseline is None or self.segment_frames == 0:
            return {"browsRaised": None}
        return {"browsRaised": self.brow_raised_frames / max(self.segment_frames, 1) > 0.4}

    # ------------------------------------------------------------------ events
    def _token(self, t: float, kind: str, label: str, conf: float, alts: list[dict[str, Any]]) -> dict[str, Any]:
        return {
            "type": "token",
            "t": t,
            "kind": kind,
            "value": label,
            "confidence": round(conf, 4),
            "alternatives": alts,
            "nonManual": self._non_manual(),
        }

    def _unclear(self, t: float, kind: str, candidates: list[dict[str, Any]]) -> dict[str, Any]:
        return {"type": "unclear", "t": t, "kind": kind, "candidates": candidates}

    def _live(self, t: float, hands: bool, motion: float) -> dict[str, Any]:
        top: list[dict[str, Any]] = []
        if self.last_path == "spelling" and self.spell.last_probs is not None:
            m = self.registry.get("static")
            if m is not None and len(m.labels) == len(self.spell.last_probs):
                top = _top(self.spell.last_probs, m.labels)
        elif self.last_path == "signs" and self.sign.last_probs is not None:
            m = self.registry.get("sequence")
            if m is not None and len(m.labels) == len(self.sign.last_probs):
                top = _top(self.sign.last_probs, m.labels)
        return {
            "type": "live",
            "t": t,
            "hands": hands,
            "motion": round(motion, 3),
            "path": self.last_path if hands else None,
            "top": top if hands else [],
        }
