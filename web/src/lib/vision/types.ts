export interface Point {
  x: number;
  y: number;
  z: number;
}

/** One person's landmarks for one video frame, in MediaPipe normalised image coordinates. */
export interface Landmarks {
  leftHand: Point[] | null; // the subject's left hand
  rightHand: Point[] | null;
  pose: Point[] | null; // full 33-point pose
  face: Point[] | null; // full face mesh (468/478 points)
}

/** Wire format sent to the inference service (docs/ARCHITECTURE.md §4.1). */
export interface WireFrame {
  type: "frame";
  t: number;
  lh: number[] | null;
  rh: number[] | null;
  pose: number[] | null;
  face: number[] | null;
}

export type EngineKind = "holistic" | "modular";
