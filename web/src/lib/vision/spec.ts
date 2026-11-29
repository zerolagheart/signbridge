import raw from "./landmark-spec.json";

/** Landmark subset shared with the inference service (shared/landmark_spec.json). */
export const SPEC = {
  version: raw.version,
  handPoints: raw.hand_points,
  poseIndices: raw.pose_indices,
  faceIndices: raw.face_order.flatMap(
    (group) => raw.face_groups[group as keyof typeof raw.face_groups],
  ),
  sequenceLength: raw.sequence_length,
  targetFps: raw.target_fps,
  precision: raw.coordinate_precision,
} as const;
