"""The GISLR importer must map parquet rows onto the shared landmark subset."""
import numpy as np
import pandas as pd

from app.features import LH, RH, POSE, FACE
from app.spec import SPEC
from ml.import_gislr import load_parquet

TYPES = [("face", 468), ("left_hand", 21), ("pose", 33), ("right_hand", 21)]


def test_load_parquet_maps_subset(tmp_path):
    rows = []
    for frame in (10, 11):
        for typ, n in TYPES:
            for i in range(n):
                # encode identity in the coordinates so we can check the mapping
                code = {"face": 1, "left_hand": 2, "pose": 3, "right_hand": 4}[typ]
                x = np.nan if (typ == "left_hand" and frame == 11) else code + i / 1000
                rows.append({"frame": frame, "row_id": f"{frame}-{typ}-{i}", "type": typ,
                             "landmark_index": i, "x": x, "y": frame, "z": 0.0})
    path = tmp_path / "clip.parquet"
    pd.DataFrame(rows).to_parquet(path)

    arr = load_parquet(path)
    assert arr.shape == (2, SPEC.total_points, 3)
    np.testing.assert_allclose(arr[0, LH, 0], 2 + np.arange(21) / 1000, rtol=1e-6)
    np.testing.assert_allclose(arr[0, RH, 0], 4 + np.arange(21) / 1000, rtol=1e-6)
    np.testing.assert_allclose(arr[0, POSE, 0], 3 + np.array(SPEC.pose_indices) / 1000, rtol=1e-6)
    np.testing.assert_allclose(arr[0, FACE, 0], 1 + np.array(SPEC.face_indices) / 1000, rtol=1e-6)
    assert np.isnan(arr[1, LH, 0]).all()
    assert (arr[:, 0, 1] == [10, 11]).all()
