"use client";

import type { ReactNode, RefObject } from "react";
import { Camera, CameraOff, Loader2, ShieldCheck } from "lucide-react";

import { scallopPath } from "@/components/felt";
import { Button } from "@/components/ui/button";
import type { CameraState } from "@/hooks/use-camera";
import type { EngineStatus } from "@/hooks/use-landmarks";
import { cn } from "@/lib/utils";

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  camera: CameraState;
  cameraError: string | null;
  engineStatus: EngineStatus;
  engineError: string | null;
  engineLabel?: string;
  fps: number;
  handsVisible: boolean;
  onStart: () => void;
  onStop: () => void;
  caption?: string;
  /** Overlays rendered above the video (countdowns, prompts). */
  children?: ReactNode;
  className?: string;
}

const BADGE = scallopPath(50, 50, 46, 12, 0.13);

/** The camera as a pinned polaroid: dark well for the video, paper strip for status. */
export function CameraStage({
  videoRef,
  canvasRef,
  camera,
  cameraError,
  engineStatus,
  engineError,
  engineLabel,
  fps,
  handsVisible,
  onStart,
  onStop,
  caption = "you, signing",
  children,
  className,
}: Props) {
  const on = camera === "on";
  return (
    <section aria-label="Camera" className={cn("felt rounded-[1.75rem] p-2.5 pb-0", className)}>
      <div className="felt-cocoa relative isolate aspect-[4/3] w-full overflow-hidden rounded-[1.3rem]">
        <video
          ref={videoRef}
          playsInline
          muted
          aria-hidden="true"
          className={cn("mirror absolute inset-0 size-full object-cover transition-opacity duration-700", on ? "opacity-100" : "opacity-0")}
        />
        <canvas ref={canvasRef} width={640} height={480} aria-hidden="true" className="mirror pointer-events-none absolute inset-0 size-full object-cover" />

        {!on && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 p-6 text-center">
            <span className="relative inline-flex size-20 items-center justify-center motion-safe:animate-[wiggle_3.5s_ease-in-out_infinite]">
              <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
                <path d={BADGE} fill="#c75941" filter="url(#felt-fuzz)" />
              </svg>
              {camera === "starting" ? (
                <Loader2 className="relative size-8 animate-spin text-white" aria-hidden="true" />
              ) : (
                <Camera className="relative size-8 text-white" aria-hidden="true" />
              )}
            </span>
            <div className="max-w-sm space-y-2">
              <p className="display text-3xl text-[#fbf5f2]">
                {camera === "starting" ? "Waking the camera…" : <>Let’s see those <span className="serif-accent text-peach">hands</span></>}
              </p>
              <p className="text-sm text-[#fbf5f2]/75">Landmarks are found on this device. Your video never leaves it.</p>
            </div>
            {cameraError && (
              <p role="alert" className="max-w-sm rounded-2xl bg-[#fbf5f2] px-4 py-2 text-sm font-medium text-destructive">
                {cameraError}
              </p>
            )}
            <Button size="lg" onClick={onStart} disabled={camera === "starting"} className="bg-[#fbf5f2] text-cocoa hover:bg-white">
              <Camera data-icon="inline-start" />
              Enable camera
            </Button>
          </div>
        )}

        {on && (
          <>
            <div className="absolute top-3 right-3">
              <Button size="sm" variant="secondary" onClick={onStop} className="bg-[#fbf5f2]/90 backdrop-blur">
                <CameraOff data-icon="inline-start" />
                Stop
              </Button>
            </div>
            {engineStatus === "loading" && (
              <div role="status" className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-[#fbf5f2]/90 px-3 py-1.5 text-xs font-medium text-cocoa backdrop-blur">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Loading the hand model…
              </div>
            )}
            {engineStatus === "error" && (
              <div role="alert" className="absolute inset-x-3 bottom-3 rounded-2xl bg-[#fbf5f2] p-3 text-sm font-medium text-destructive">
                {engineError}
              </div>
            )}
          </>
        )}
        {children}
      </div>

      {/* polaroid strip */}
      <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5">
        <p className="serif-accent text-xl text-cocoa/80">{caption}</p>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs font-medium">
          <span className="flex items-center gap-1.5 text-success">
            <ShieldCheck className="size-3.5" aria-hidden="true" /> On-device
          </span>
          {on && engineStatus === "ready" && (
            <span className="tabular rounded-full bg-secondary px-2.5 py-1 text-cocoa/75">
              {engineLabel} · {fps} fps
            </span>
          )}
          {on && (
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors",
                handsVisible ? "bg-success/12 text-success" : "bg-secondary text-cocoa/65",
              )}
            >
              <span className={cn("size-2 rounded-full", handsVisible ? "bg-success motion-safe:animate-pulse" : "bg-cocoa/35")} aria-hidden="true" />
              {handsVisible ? "Hands in view" : "No hands in view"}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
