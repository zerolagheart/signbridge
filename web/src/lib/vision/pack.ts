import { SPEC } from "./spec";
import type { Landmarks, Point, WireFrame } from "./types";

const scale = 10 ** SPEC.precision;
const round = (v: number) => Math.round(v * scale) / scale;

function flatten(points: Point[] | null, indices?: readonly number[]): number[] | null {
  if (!points || points.length === 0) return null;
  const pick = indices ? indices.map((i) => points[i]) : points;
  if (pick.some((p) => !p)) return null;
  const out = new Array<number>(pick.length * 3);
  pick.forEach((p, i) => {
    out[i * 3] = round(p.x);
    out[i * 3 + 1] = round(p.y);
    out[i * 3 + 2] = round(p.z);
  });
  return out;
}

/** Reduce full MediaPipe output to the shared subset. Only these numbers leave the device. */
export function packFrame(lm: Landmarks, t: number): WireFrame {
  return {
    type: "frame",
    t,
    lh: flatten(lm.leftHand),
    rh: flatten(lm.rightHand),
    pose: flatten(lm.pose, SPEC.poseIndices),
    face: flatten(lm.face, SPEC.faceIndices),
  };
}

export function hasHands(lm: Landmarks): boolean {
  return Boolean(lm.leftHand?.length || lm.rightHand?.length);
}
