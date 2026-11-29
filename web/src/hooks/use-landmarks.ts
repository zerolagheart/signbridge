"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

import { createEngine, type LandmarkEngine } from "@/lib/vision/engine";
import { SPEC } from "@/lib/vision/spec";
import type { EngineKind, Landmarks } from "@/lib/vision/types";

export type EngineStatus = "idle" | "loading" | "ready" | "error";

// One engine per page session: models are downloaded once and reused across routes.
let enginePromise: Promise<LandmarkEngine> | null = null;
function getEngine() {
  enginePromise ??= createEngine().catch((err) => {
    enginePromise = null;
    throw err;
  });
  return enginePromise;
}

interface Options {
  enabled: boolean;
  onFrame: (lm: Landmarks, t: number) => void;
}

/** Runs on-device landmark detection on the video at the shared target fps. */
export function useLandmarks(videoRef: RefObject<HTMLVideoElement | null>, { enabled, onFrame }: Options) {
  const [error, setError] = useState<string | null>(null);
  const [engine, setEngine] = useState<{ kind: EngineKind; delegate: string } | null>(null);
  const [fps, setFps] = useState(0);
  const onFrameRef = useRef(onFrame);
  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let raf = 0;
    let last = 0;
    let lastVideoTime = -1;
    let frames = 0;
    let fpsWindow = performance.now();
    const interval = 1000 / SPEC.targetFps;

    getEngine()
      .then((eng) => {
        if (cancelled) return;
        setEngine({ kind: eng.kind, delegate: eng.delegate });
        setError(null);
        const loop = (now: number) => {
          if (cancelled) return;
          raf = requestAnimationFrame(loop);
          const video = videoRef.current;
          if (!video || video.readyState < 2 || now - last < interval) return;
          if (video.currentTime === lastVideoTime) return;
          lastVideoTime = video.currentTime;
          last = now;
          try {
            const lm = eng.detect(video, now);
            onFrameRef.current(lm, Date.now());
          } catch (err) {
            console.error("[vision] detect failed", err);
          }
          frames += 1;
          if (now - fpsWindow >= 1000) {
            setFps(Math.round((frames * 1000) / (now - fpsWindow)));
            frames = 0;
            fpsWindow = now;
          }
        };
        raf = requestAnimationFrame(loop);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(String(err?.message ?? err));
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      setFps(0);
    };
  }, [enabled, videoRef]);

  const status: EngineStatus = !enabled ? "idle" : error ? "error" : engine ? "ready" : "loading";
  return { status, error, engine, fps };
}
