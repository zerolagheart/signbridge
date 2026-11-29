import json
from pathlib import Path

import numpy as np

from app.features import (
    MIRROR_PERM, NUM_POINTS, SEQUENCE_FEATURE_DIM, STATIC_FEATURE_DIM, mirror, parse_frame,
    prepare_sequence, static_features, motion_energy, select_active_hand, LH, RH,
)
from app.spec import SPEC
from tests.conftest import hand_template, make_frame

ROOT = Path(__file__).resolve().parents[3]


def test_spec_copies_are_identical():
    canonical = (ROOT / "shared" / "landmark_spec.json").read_text(encoding="utf-8")
    for copy in [ROOT / "services" / "inference" / "app" / "landmark_spec.json",
                 ROOT / "web" / "src" / "lib" / "vision" / "landmark-spec.json"]:
        assert json.loads(copy.read_text(encoding="utf-8")) == json.loads(canonical), copy


def test_point_count():
    assert NUM_POINTS == 110 == SPEC.total_points


def test_mirror_permutation_is_involution():
    assert sorted(MIRROR_PERM.tolist()) == list(range(NUM_POINTS))
    assert np.array_equal(MIRROR_PERM[MIRROR_PERM], np.arange(NUM_POINTS))


def test_mirror_twice_is_identity(rng):
    seq = np.stack([make_frame(rng, left=True) for _ in range(5)])
    np.testing.assert_allclose(mirror(mirror(seq)), seq, atol=1e-6)


def test_parse_frame_roundtrip_and_validation(rng):
    f = make_frame(rng)
    msg = {"rh": f[RH].reshape(-1).tolist(), "lh": None}
    parsed = parse_frame(msg)
    np.testing.assert_allclose(parsed[RH], f[RH], atol=1e-6)
    assert np.isnan(parsed[LH]).all()
    try:
        parse_frame({"rh": [0.1] * 10})
        raise AssertionError("expected FrameError")
    except ValueError:
        pass


def test_static_features_invariant_to_translation_and_scale(rng):
    t = hand_template(3)
    a = static_features(make_frame(rng, t, offset=(0.3, 0.3)))
    b = static_features(make_frame(rng, t * 1.0, offset=(0.7, 0.6)))
    assert a.shape == (STATIC_FEATURE_DIM,)
    np.testing.assert_allclose(a, b, atol=0.08)


def test_static_features_canonicalise_left_hand(rng):
    f = make_frame(rng, hand_template(1), right=True)
    m = mirror(f[None])[0]  # becomes a left hand mirrored in x
    np.testing.assert_allclose(static_features(f), static_features(m), atol=1e-5)


def test_active_hand_is_higher_one(rng):
    f = make_frame(rng, left=True, right=True)  # left hand placed lower (+y)
    hand, is_left = select_active_hand(f)
    assert not is_left


def test_sequence_features_shape_and_no_nans(rng):
    seq = np.stack([make_frame(rng, left=(i % 2 == 0)) for i in range(20)])
    seq[0, :, :] = np.nan  # leading frame with nothing -> trimmed
    feats = prepare_sequence(seq)
    assert feats.shape == (SPEC.sequence_length, SEQUENCE_FEATURE_DIM)
    assert np.isfinite(feats).all()


def test_prepare_sequence_without_hands_returns_none():
    seq = np.full((10, NUM_POINTS, 3), np.nan, dtype=np.float32)
    assert prepare_sequence(seq) is None


def test_motion_energy(rng):
    t = hand_template(2)
    a = make_frame(rng, t, offset=(0.5, 0.5))
    b = make_frame(rng, t, offset=(0.55, 0.5))
    assert motion_energy(a, a) < 0.1
    assert motion_energy(a, b) > 0.5
