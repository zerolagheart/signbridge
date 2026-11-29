"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Brain, Circle, Info, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { CameraStage } from "@/components/camera-stage";
import { Headline, PillHeading, Watermark } from "@/components/felt";
import { Segmented } from "@/components/segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useCamera } from "@/hooks/use-camera";
import { useHealth } from "@/hooks/use-health";
import { useLandmarks } from "@/hooks/use-landmarks";
import { service, type TrainStatus } from "@/lib/api";
import { updateSettings, useSettings } from "@/lib/settings";
import { drawLandmarks } from "@/lib/vision/draw";
import { hasHands, packFrame } from "@/lib/vision/pack";
import type { Landmarks, WireFrame } from "@/lib/vision/types";
import { cn } from "@/lib/utils";

type Kind = "static" | "sequence";
type Phase = { name: "idle" } | { name: "countdown"; n: number } | { name: "recording"; progress: number } | { name: "saving" };

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split("");
const WORDS = ["HELLO", "THANK-YOU", "PLEASE", "SORRY", "YES", "NO", "HELP", "NAME", "WHAT", "WHERE", "ME", "YOU", "MY", "YOUR", "GOOD", "WANT", "EAT", "DRINK", "MORE", "FINISH"];
const RECOMMENDED = 20;
const MIN_SAMPLES = 5;
const STATIC_FRAMES = 24; // ~1.2 s at 20 fps
const MAX_SEQ_MS = 3500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Studio() {
  const settings = useSettings();
  const base = settings.inferenceUrl || undefined;
  const token = settings.adminToken || undefined;
  const { health, reachable, refresh } = useHealth(base, 30_000);

  const cam = useCamera();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hands, setHands] = useState(false);
  const handsRef = useRef(false);

  const [kind, setKind] = useState<Kind>("static");
  const [label, setLabel] = useState("A");
  const [repeat, setRepeat] = useState(5);
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [stats, setStats] = useState<{ static: Record<string, number>; sequence: Record<string, number> } | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [arch, setArch] = useState<"transformer" | "gru">("gru");
  const [job, setJob] = useState<TrainStatus | null>(null);

  const recording = useRef<{ frames: WireFrame[]; started: number; sawHands: boolean; lastHands: number } | null>(null);
  const done = useRef<(() => void) | null>(null);
  const cancelRef = useRef(false);

  const loadStats = useCallback(async () => {
    try {
      setStats(await service.sampleStats(base, token));
      setStatsError(null);
    } catch (err) {
      setStatsError((err as Error).message);
    }
  }, [base, token]);

  useEffect(() => {
    if (reachable) {
      const t = setTimeout(loadStats, 0);
      return () => clearTimeout(t);
    }
  }, [reachable, loadStats]);

  // poll training status while a job runs
  useEffect(() => {
    if (job?.state !== "running") return;
    const id = setInterval(async () => {
      try {
        const st = await service.trainStatus(base, token);
        setJob(st);
        if (st.state === "done") {
          toast.success("Model trained and loaded", {
            description: st.result?.val_accuracy != null ? `Validation accuracy ${Math.round(st.result.val_accuracy * 100)}%` : undefined,
          });
          refresh();
        } else if (st.state === "error") {
          toast.error("Training failed", { description: st.message ?? undefined });
        }
      } catch {
        /* transient */
      }
    }, 1000);
    return () => clearInterval(id);
  }, [job?.state, base, token, refresh]);

  const onFrame = useCallback(
    (lm: Landmarks, t: number) => {
      const canvas = canvasRef.current;
      const video = cam.videoRef.current;
      if (canvas && video?.videoWidth && canvas.width !== video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      if (canvas) drawLandmarks(canvas, lm);
      const h = hasHands(lm);
      if (h !== handsRef.current) {
        handsRef.current = h;
        setHands(h);
      }
      const rec = recording.current;
      if (!rec) return;
      rec.frames.push(packFrame(lm, t));
      if (h) {
        rec.sawHands = true;
        rec.lastHands = t;
      }
      const elapsed = t - rec.started;
      if (kind === "static") {
        setPhase({ name: "recording", progress: rec.frames.length / STATIC_FRAMES });
        if (rec.frames.length >= STATIC_FRAMES) done.current?.();
      } else {
        setPhase({ name: "recording", progress: Math.min(1, elapsed / MAX_SEQ_MS) });
        // stop when the sign ends (hands lowered) or the time limit is reached
        if (elapsed > MAX_SEQ_MS || (rec.sawHands && elapsed > 800 && t - rec.lastHands > 500)) done.current?.();
      }
    },
    [cam.videoRef, kind],
  );
  const vision = useLandmarks(cam.videoRef, { enabled: cam.state === "on", onFrame });

  const recordOne = async (): Promise<boolean> => {
    for (let n = 3; n > 0; n--) {
      if (cancelRef.current) return false;
      setPhase({ name: "countdown", n });
      await sleep(700);
    }
    const frames = await new Promise<WireFrame[]>((resolve) => {
      recording.current = { frames: [], started: Date.now(), sawHands: false, lastHands: 0 };
      done.current = () => {
        const f = recording.current?.frames ?? [];
        recording.current = null;
        done.current = null;
        resolve(f);
      };
    });
    setPhase({ name: "saving" });
    try {
      const res = await service.addSample(
        { kind, label: label.trim(), frames: frames.map(({ lh, rh, pose, face }) => ({ lh, rh, pose, face })) },
        base,
        token,
      );
      toast.success(`Saved ${res.label}`, { description: `${res.hand_frames}/${res.frames} frames with hands` });
      return true;
    } catch (err) {
      toast.error("Sample not saved", { description: (err as Error).message });
      return false;
    }
  };

  const startSession = async () => {
    if (!label.trim()) return;
    cancelRef.current = false;
    for (let i = 0; i < repeat; i++) {
      if (cancelRef.current) break;
      const ok = await recordOne();
      if (!ok) break;
      if (i < repeat - 1) {
        setPhase({ name: "idle" });
        await sleep(600);
      }
    }
    setPhase({ name: "idle" });
    loadStats();
  };

  const stop = () => {
    cancelRef.current = true;
    done.current?.();
  };

  const train = async () => {
    try {
      setJob(await service.train({ kind, arch: kind === "sequence" ? arch : undefined }, base, token));
    } catch (err) {
      toast.error("Could not start training", { description: (err as Error).message });
    }
  };

  const remove = async (l: string) => {
    if (!window.confirm(`Delete all ${kind === "static" ? "handshape" : "sign"} samples for "${l}"? This cannot be undone.`)) return;
    try {
      await service.deleteLabel(kind, l, base, token);
      toast.success(`Deleted samples for ${l}`);
      loadStats();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const counts = useMemo(() => Object.entries(stats?.[kind] ?? {}).sort((a, b) => a[0].localeCompare(b[0])), [stats, kind]);
  const trainable = counts.filter(([, n]) => n >= MIN_SAMPLES).length >= 2;
  const busy = phase.name !== "idle";
  const model = health?.models[kind];
  const trainingDisabled = health && !health.training_enabled;
  const suggestions = kind === "static" ? LETTERS : WORDS;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="relative isolate mb-8 flex flex-wrap items-end justify-between gap-5">
        <Watermark className="-top-10 -left-4 hidden md:block">practice,</Watermark>
        <div className="max-w-2xl">
          <Headline lead="Teach Pom" accent="new signs." />
          <p className="mt-3 max-w-lg text-[15px] text-muted-foreground">
            Record a handful of takes for each sign, then train. Only landmark coordinates are stored, never video.
          </p>
        </div>
        <Segmented
          label="What to record"
          value={kind}
          onChange={(k) => {
            setKind(k);
            setLabel(k === "static" ? "A" : "HELLO");
          }}
          options={[
            { value: "static", label: "Handshapes", hint: "Fingerspelling letters and digits (single frames)" },
            { value: "sequence", label: "Signs", hint: "Words and phrases with movement (sequences)" },
          ]}
        />
      </div>

      {reachable === false && (
        <p role="alert" className="felt mb-6 rounded-3xl p-4 text-sm font-medium">
          The recognition service is offline, so samples cannot be saved. Start it locally (see How it works) or set its URL in the
          interpreter settings.
        </p>
      )}
      {trainingDisabled && (
        <p role="alert" className="felt mb-6 rounded-3xl p-4 text-sm font-medium">
          Training is disabled on this deployment (ENABLE_TRAINING=false). Run the service locally to record and train.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <CameraStage
            videoRef={cam.videoRef}
            canvasRef={canvasRef}
            camera={cam.state}
            cameraError={cam.error}
            engineStatus={vision.status}
            engineError={vision.error}
            engineLabel={vision.engine ? `${vision.engine.kind} · ${vision.engine.delegate}` : undefined}
            fps={vision.fps}
            handsVisible={hands}
            onStart={cam.start}
            onStop={cam.stop}
          >
            <AnimatePresence>
              {phase.name === "countdown" && (
                <motion.div
                  key={`c${phase.n}`}
                  initial={{ opacity: 0, scale: 1.3 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 flex items-center justify-center bg-cocoa/30"
                  role="status"
                  aria-live="assertive"
                >
                  <span className="felt-terracotta flex size-36 items-center justify-center rounded-full text-7xl font-semibold tabular-nums">{phase.n}</span>
                </motion.div>
              )}
            </AnimatePresence>
            {phase.name === "recording" && (
              <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-[#fbf5f2]/90 p-3 text-cocoa backdrop-blur" role="status" aria-live="polite">
                <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <Circle className="size-3 animate-pulse fill-destructive text-destructive" aria-hidden="true" />
                  Recording “{label}” — {kind === "static" ? "hold the handshape" : "sign it, then lower your hands"}
                </div>
                <Progress value={phase.progress * 100} />
              </div>
            )}
          </CameraStage>

          <section aria-labelledby="rec-heading" className="felt-peach space-y-4 rounded-[1.75rem] p-5 shadow-[var(--shadow-pin)]">
            <PillHeading id="rec-heading">Record</PillHeading>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-40 flex-1 space-y-1.5">
                <label htmlFor="label" className="text-sm font-medium">
                  Label
                </label>
                <Input
                  id="label"
                  value={label}
                  maxLength={40}
                  onChange={(e) => setLabel(e.target.value.toUpperCase())}
                  disabled={busy}
                  className="font-semibold tracking-wide"
                />
              </div>
              <div className="space-y-1.5">
                <span className="text-sm font-medium" id="repeat-l">
                  Takes
                </span>
                <Segmented
                  label="Number of takes"
                  value={String(repeat)}
                  onChange={(v) => setRepeat(Number(v))}
                  options={["1", "5", "10"].map((v) => ({ value: v, label: v }))}
                />
              </div>
              {busy ? (
                <Button size="lg" variant="destructive" onClick={stop} className="px-4">
                  Stop
                </Button>
              ) : (
                <Button
                  size="lg"
                  onClick={startSession}
                  disabled={cam.state !== "on" || vision.status !== "ready" || !reachable || Boolean(trainingDisabled) || !label.trim()}
                  className="px-4"
                >
                  <Circle data-icon="inline-start" className="fill-destructive text-destructive" />
                  Record {repeat > 1 ? `${repeat} takes` : "take"}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5" aria-label="Quick labels">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  onClick={() => setLabel(s)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-xs font-semibold tracking-wide transition-[transform,background-color] duration-150 hover:-translate-y-0.5 active:scale-95",
                    label === s ? "felt-terracotta" : "felt text-cocoa/70 hover:text-cocoa",
                    stats?.[kind]?.[s] && "text-foreground",
                  )}
                >
                  {s}
                  {stats?.[kind]?.[s] ? <span className="ml-1 opacity-70">{stats[kind][s]}</span> : null}
                </button>
              ))}
              <button
                type="button"
                disabled={busy}
                onClick={() => setLabel("_none")}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-xs font-semibold transition-[transform,background-color] duration-150 hover:-translate-y-0.5 active:scale-95",
                  label === "_none" ? "felt-terracotta" : "felt text-cocoa/70 hover:text-cocoa",
                )}
                title="Resting hands, scratching, transitions between signs. Never emitted, but teaches the model what is not a sign."
              >
                _none (idle)
              </button>
            </div>
            <p className="flex gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Aim for {RECOMMENDED}+ takes per label with small variations (distance, angle, lighting, both hands if you sign with
              either). Add a few <span className="font-semibold tracking-wide">_none</span> takes so idle movement is not mistaken for a sign.
            </p>
          </section>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <section aria-labelledby="ds-heading" className="felt rounded-[1.75rem] p-5">
            <div className="mb-4 flex items-center justify-between">
              <PillHeading id="ds-heading">{kind === "static" ? "Handshapes" : "Signs"} learned</PillHeading>
              <span className="serif-accent text-lg text-cocoa/65">{counts.reduce((s, [, n]) => s + n, 0)} takes</span>
            </div>
            {statsError && <p className="text-sm text-destructive">{statsError}</p>}
            {counts.length === 0 && !statsError && <p className="serif-accent py-8 text-center text-xl text-cocoa/60">Nothing recorded yet.</p>}
            <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {counts.map(([l, n]) => (
                <li key={l} className="grid grid-cols-[5.5rem_1fr_2.5rem_2rem] items-center gap-3">
                  <span className="truncate text-sm font-semibold tracking-wide">{l}</span>
                  <Progress value={Math.min(100, (n / RECOMMENDED) * 100)} aria-label={`${l}: ${n} of ${RECOMMENDED} recommended samples`} />
                  <span className={cn("tabular text-right text-xs font-semibold", n < MIN_SAMPLES ? "text-warning" : "text-muted-foreground")}>{n}</span>
                  <Button size="icon-xs" variant="ghost" aria-label={`Delete samples for ${l}`} onClick={() => remove(l)} disabled={busy}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="train-heading" className="felt space-y-4 rounded-[1.75rem] p-5">
            <div className="flex items-center justify-between">
              <PillHeading id="train-heading">Train</PillHeading>
              {model?.loaded ? (
                <Badge variant="outline" className="border-success/40 bg-success/10 text-success">
                  active · {model.labels?.length} classes
                  {model.val_accuracy != null && ` · ${Math.round(model.val_accuracy * 100)}% val.`}
                </Badge>
              ) : (
                <Badge variant="outline">no model</Badge>
              )}
            </div>
            {kind === "sequence" && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm">Architecture</span>
                <Segmented
                  label="Sequence model architecture"
                  value={arch}
                  onChange={setArch}
                  options={[
                    { value: "gru", label: "GRU", hint: "Best for small personal datasets" },
                    { value: "transformer", label: "Transformer", hint: "Best for large datasets (e.g. GISLR import)" },
                  ]}
                />
              </div>
            )}
            <Button
              size="lg"
              className="w-full"
              onClick={train}
              disabled={!trainable || job?.state === "running" || busy || !reachable || Boolean(trainingDisabled)}
            >
              {job?.state === "running" ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Brain data-icon="inline-start" />}
              {job?.state === "running" ? "Training…" : `Train ${kind === "static" ? "handshape" : "sign"} model`}
            </Button>
            {!trainable && (
              <p className="text-xs text-muted-foreground">Needs at least 2 labels with {MIN_SAMPLES}+ samples each.</p>
            )}
            {job && job.kind === kind && (
              <div className="space-y-2 text-sm" role="status" aria-live="polite">
                {job.state === "running" && (
                  <>
                    <Progress value={job.epochs ? (job.epoch / job.epochs) * 100 : 0} />
                    <p className="tabular text-xs text-muted-foreground">
                      epoch {job.epoch}/{job.epochs || "?"}
                      {job.train_loss != null && ` · loss ${job.train_loss.toFixed(3)}`}
                      {job.val_accuracy != null && ` · val ${Math.round(job.val_accuracy * 100)}%`}
                    </p>
                  </>
                )}
                {job.state === "error" && <p className="text-destructive">{job.message}</p>}
                {job.state === "done" && job.result && (
                  <div className="space-y-2">
                    <p>
                      Trained on {job.result.num_samples} samples ·{" "}
                      {job.result.val_accuracy != null ? (
                        <>validation accuracy <strong>{Math.round(job.result.val_accuracy * 100)}%</strong></>
                      ) : (
                        "too few samples for a validation split"
                      )}
                    </p>
                    {Object.keys(job.result.per_class_val_accuracy).length > 0 && (
                      <ul className="flex flex-wrap gap-1.5" aria-label="Per-class validation accuracy">
                        {Object.entries(job.result.per_class_val_accuracy)
                          .sort((a, b) => a[1] - b[1])
                          .map(([l, a]) => (
                            <li key={l}>
                              <Badge variant="outline" className={cn(a < 0.7 && "border-warning/40 text-warning")}>
                                {l} {Math.round(a * 100)}%
                              </Badge>
                            </li>
                          ))}
                      </ul>
                    )}
                    {Object.keys(job.result.skipped_labels).length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Skipped (fewer than {MIN_SAMPLES} samples): {Object.keys(job.result.skipped_labels).join(", ")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            {health?.training_requires_token && (
              <div className="space-y-1.5 border-t border-border pt-3">
                <label htmlFor="admin-token" className="text-sm font-medium">
                  Admin token
                </label>
                <Input
                  id="admin-token"
                  type="password"
                  autoComplete="off"
                  defaultValue={settings.adminToken}
                  onBlur={(e) => updateSettings({ adminToken: e.target.value })}
                />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
