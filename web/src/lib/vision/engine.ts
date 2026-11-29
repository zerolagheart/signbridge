"use client";

import type { EngineKind, Landmarks, Point } from "./types";

const WASM_PATH = process.env.NEXT_PUBLIC_MEDIAPIPE_WASM ?? "/mediapipe/wasm";
const MODELS = {
  holistic:
    "https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task",
  hand: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task",
  pose: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
};

export interface LandmarkEngine {
  kind: EngineKind;
  delegate: "GPU" | "CPU";
  detect(video: HTMLVideoElement, timestampMs: number): Landmarks;
  close(): void;
}

const first = (arr: Point[][] | undefined): Point[] | null => (arr && arr.length ? arr[0] : null);

async function createHolistic(delegate: "GPU" | "CPU"): Promise<LandmarkEngine> {
  const { FilesetResolver, HolisticLandmarker } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  const lm = await HolisticLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODELS.holistic, delegate },
    runningMode: "VIDEO",
    minHandLandmarksConfidence: 0.5,
    minPoseDetectionConfidence: 0.5,
    minFaceDetectionConfidence: 0.5,
  });
  return {
    kind: "holistic",
    delegate,
    detect(video, ts) {
      const r = lm.detectForVideo(video, ts);
      return {
        leftHand: first(r.leftHandLandmarks),
        rightHand: first(r.rightHandLandmarks),
        pose: first(r.poseLandmarks),
        face: first(r.faceLandmarks),
      };
    },
    close: () => lm.close(),
  };
}

/** Fallback for devices where Holistic fails: separate hand + pose models, no face. */
async function createModular(delegate: "GPU" | "CPU"): Promise<LandmarkEngine> {
  const { FilesetResolver, HandLandmarker, PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  const [hands, pose] = await Promise.all([
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODELS.hand, delegate },
      runningMode: "VIDEO",
      numHands: 2,
    }),
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODELS.pose, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    }),
  ]);
  return {
    kind: "modular",
    delegate,
    detect(video, ts) {
      const h = hands.detectForVideo(video, ts);
      const p = pose.detectForVideo(video, ts);
      let leftHand: Point[] | null = null;
      let rightHand: Point[] | null = null;
      h.landmarks.forEach((points, i) => {
        // handedness refers to the subject's hands (see tasks-vision typings)
        const label = h.handedness[i]?.[0]?.categoryName;
        if (label === "Left" && !leftHand) leftHand = points;
        else if (!rightHand) rightHand = points;
        else if (!leftHand) leftHand = points;
      });
      return { leftHand, rightHand, pose: first(p.landmarks), face: null };
    },
    close: () => {
      hands.close();
      pose.close();
    },
  };
}

/** Holistic on GPU → Holistic on CPU → modular on GPU → modular on CPU. */
export async function createEngine(prefer: EngineKind = "holistic"): Promise<LandmarkEngine> {
  const attempts: Array<[EngineKind, "GPU" | "CPU"]> =
    prefer === "holistic"
      ? [["holistic", "GPU"], ["holistic", "CPU"], ["modular", "GPU"], ["modular", "CPU"]]
      : [["modular", "GPU"], ["modular", "CPU"]];
  let lastError: unknown;
  for (const [kind, delegate] of attempts) {
    try {
      return kind === "holistic" ? await createHolistic(delegate) : await createModular(delegate);
    } catch (err) {
      lastError = err;
      console.warn(`[vision] ${kind}/${delegate} unavailable`, err);
    }
  }
  throw new Error(`Could not start on-device landmark detection: ${String(lastError)}`);
}
