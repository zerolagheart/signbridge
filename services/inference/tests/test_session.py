"""Session behaviour with a stub registry whose outputs we control."""
import numpy as np

from app.registry import NONE_LABEL
from app.session import RecognitionSession, SessionConfig
from tests.conftest import hand_template, make_frame


class StubRegistry:
    def __init__(self, static_labels=None, seq_labels=None):
        self.labels = {"static": static_labels, "sequence": seq_labels}
        self.next = {"static": None, "sequence": None}

    def get(self, kind):
        labels = self.labels[kind]
        if labels is None:
            return None
        return type("M", (), {"labels": labels})()

    def predict(self, kind, x):
        labels = self.labels[kind]
        if labels is None:
            return None
        p = self.next[kind]
        return np.repeat(np.asarray(p, dtype=np.float32)[None], len(x), axis=0), labels


def run(session, frames, start=0.0, dt=50.0):
    events, t = [], start
    for f in frames:
        events += session.process(t, f)
        t += dt
    return events, t


def tokens(events):
    return [e for e in events if e["type"] == "token"]


def test_no_models_never_emits_tokens(rng):
    s = RecognitionSession(StubRegistry())
    events, _ = run(s, [make_frame(rng) for _ in range(60)])
    assert tokens(events) == []
    assert all(e["type"] == "live" for e in events)
    assert all(e["top"] == [] for e in events)


def test_letter_needs_stable_hold_and_threshold(rng):
    reg = StubRegistry(static_labels=["A", "B"])
    s = RecognitionSession(reg, SessionConfig(mode="spelling", threshold=0.7))
    t = hand_template(5)
    reg.next["static"] = [0.9, 0.1]
    ev, _ = run(s, [make_frame(rng, t) for _ in range(5)])
    assert tokens(ev) == []  # not held long enough
    ev, _ = run(s, [make_frame(rng, t) for _ in range(10)], start=250)
    toks = tokens(ev)
    assert len(toks) == 1 and toks[0]["value"] == "A" and toks[0]["kind"] == "letter"
    assert 0.7 <= toks[0]["confidence"] <= 1.0


def test_same_letter_not_repeated_without_release(rng):
    reg = StubRegistry(static_labels=["A", "B"])
    reg.next["static"] = [0.95, 0.05]
    s = RecognitionSession(reg, SessionConfig(mode="spelling", threshold=0.7))
    ev, _ = run(s, [make_frame(rng, hand_template(5)) for _ in range(60)])
    assert len(tokens(ev)) == 1


def test_short_hand_drop_allows_double_letter(rng):
    reg = StubRegistry(static_labels=["L", "O"])
    reg.next["static"] = [0.95, 0.05]
    s = RecognitionSession(reg, SessionConfig(mode="spelling", threshold=0.7))
    held = [make_frame(rng, hand_template(5)) for _ in range(12)]
    drop = [make_frame(rng, right=False) for _ in range(4)]  # ~200 ms, well under the pause
    ev, _ = run(s, held + drop + held)
    assert [e["value"] for e in tokens(ev)] == ["L", "L"]
    assert not any(e["type"] == "pause" for e in ev)


def test_single_frame_flicker_does_not_repeat_letter(rng):
    reg = StubRegistry(static_labels=["L", "O"])
    reg.next["static"] = [0.95, 0.05]
    s = RecognitionSession(reg, SessionConfig(mode="spelling", threshold=0.7))
    held = [make_frame(rng, hand_template(5)) for _ in range(12)]
    ev, _ = run(s, held + [make_frame(rng, right=False)] + held)
    assert [e["value"] for e in tokens(ev)] == ["L"]


def test_low_confidence_hold_yields_unclear(rng):
    reg = StubRegistry(static_labels=["A", "B"])
    reg.next["static"] = [0.55, 0.45]
    s = RecognitionSession(reg, SessionConfig(mode="spelling", threshold=0.8))
    ev, _ = run(s, [make_frame(rng, hand_template(5)) for _ in range(40)])
    assert tokens(ev) == []
    unclear = [e for e in ev if e["type"] == "unclear"]
    assert len(unclear) == 1 and unclear[0]["candidates"][0]["label"] == "A"


def test_none_class_is_never_emitted(rng):
    reg = StubRegistry(static_labels=["A", NONE_LABEL])
    reg.next["static"] = [0.05, 0.95]
    s = RecognitionSession(reg, SessionConfig(mode="spelling", threshold=0.5))
    ev, _ = run(s, [make_frame(rng, hand_template(5)) for _ in range(40)])
    assert tokens(ev) == []


def test_sign_emitted_after_votes_then_pause(rng):
    reg = StubRegistry(seq_labels=["HELLO", "THANK-YOU"])
    reg.next["sequence"] = [0.85, 0.15]
    s = RecognitionSession(reg, SessionConfig(mode="signs", threshold=0.6, pause_ms=300))
    moving = [make_frame(rng, hand_template(1), offset=(0.4 + 0.01 * i, 0.5)) for i in range(40)]
    ev, t = run(s, moving)
    toks = tokens(ev)
    assert [x["value"] for x in toks][:1] == ["HELLO"]
    empty = np.full_like(moving[0], np.nan)
    ev2, _ = run(s, [empty] * 10, start=t)
    assert any(e["type"] == "pause" for e in ev2)


def test_signs_unclear_when_model_is_unsure(rng):
    reg = StubRegistry(seq_labels=["HELLO", "THANK-YOU", "PLEASE"])
    reg.next["sequence"] = [0.4, 0.35, 0.25]
    s = RecognitionSession(reg, SessionConfig(mode="signs", threshold=0.6))
    moving = [make_frame(rng, hand_template(1), offset=(0.3 + 0.01 * i, 0.5)) for i in range(70)]
    ev, _ = run(s, moving)
    assert tokens(ev) == []
    assert any(e["type"] == "unclear" for e in ev)
