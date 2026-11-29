"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CornerDownLeft, RotateCcw, Trash2, Undo2 } from "lucide-react";

import { Percent, toneClasses } from "@/components/confidence";
import { PillHeading, scallopPath } from "@/components/felt";
import { Button } from "@/components/ui/button";
import type { Gloss } from "@/lib/recognition/gloss";
import type { UnclearMsg } from "@/lib/recognition/protocol";
import { cn } from "@/lib/utils";

interface Props {
  glosses: Gloss[];
  threshold: number;
  unclear: UnclearMsg | null;
  busy: boolean;
  onUndo: () => void;
  onClear: () => void;
  onFinish: () => void;
  onReplace: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onAcceptUnclear: (label: string, confidence: number) => void;
  onDismissUnclear: () => void;
}

/** Deterministic small tilt per tile, so felt pieces look hand-placed but never jump on re-render. */
function tilt(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((Math.abs(h) % 7) - 3) * 0.9;
}

const PIECE = scallopPath(6, 6, 5.5, 7, 0.22);
const BURST_COLORS = ["#c75941", "#ea8a6c", "#65160f", "#b5492f", "#f3c9bd", "#4f6b3a"];

/** One-shot puff of felt bits when a tile lands. */
function Burst() {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <span className="pointer-events-none absolute inset-0" aria-hidden="true">
      {Array.from({ length: 9 }).map((_, i) => {
        const a = (i / 9) * Math.PI * 2 + 0.3;
        const d = 30 + (i % 3) * 10;
        return (
          <motion.svg
            key={i}
            viewBox="0 0 12 12"
            className="absolute top-1/2 left-1/2 size-3"
            initial={{ x: "-50%", y: "-50%", scale: 0.4, opacity: 1, rotate: 0 }}
            animate={{ x: `calc(-50% + ${Math.cos(a) * d}px)`, y: `calc(-50% + ${Math.sin(a) * d}px)`, scale: 1, opacity: 0, rotate: 140 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          >
            <path d={PIECE} fill={BURST_COLORS[i % BURST_COLORS.length]} />
          </motion.svg>
        );
      })}
    </span>
  );
}

export function Utterance({
  glosses,
  threshold,
  unclear,
  busy,
  onUndo,
  onClear,
  onFinish,
  onReplace,
  onRemove,
  onAcceptUnclear,
  onDismissUnclear,
}: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const sel = glosses.find((g) => g.id === selected) ?? null;

  return (
    <section aria-labelledby="strip-heading" className="felt-peach rounded-[1.75rem] p-4 shadow-[var(--shadow-pin)] sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <PillHeading id="strip-heading">Sentence strip</PillHeading>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={onUndo} disabled={!glosses.length} aria-label="Undo last sign">
            <Undo2 data-icon="inline-start" /> Undo
          </Button>
          <Button size="sm" variant="ghost" onClick={onClear} disabled={!glosses.length} aria-label="Clear all signs">
            <Trash2 data-icon="inline-start" /> Clear
          </Button>
          <Button size="sm" onClick={onFinish} disabled={!glosses.length || busy}>
            <CornerDownLeft data-icon="inline-start" /> Finish sentence
          </Button>
        </div>
      </div>

      <AnimatePresence>
        {unclear && (
          <motion.div
            role="status"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="felt mb-4 flex flex-wrap items-center gap-2 rounded-2xl p-3 text-sm">
              <RotateCcw className="size-4 text-destructive" aria-hidden="true" />
              <span className="font-semibold">That {unclear.kind === "letter" ? "handshape" : "sign"} wasn’t clear. Please sign it again.</span>
              {unclear.candidates.length > 0 && <span className="text-muted-foreground">Or pick one:</span>}
              {unclear.candidates.map((c) => (
                <Button key={c.label} size="xs" variant="outline" onClick={() => onAcceptUnclear(c.label, c.confidence)}>
                  {c.label} <Percent value={c.confidence} className="text-muted-foreground" />
                </Button>
              ))}
              <Button size="xs" variant="ghost" className="ml-auto" onClick={onDismissUnclear}>
                Dismiss
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* the stitched strip itself */}
      <div className="stitch rounded-2xl bg-paper/70 px-3 py-4 text-cocoa shadow-[inset_0_2px_6px_rgb(57_37_33/0.1)]">
        <ol className="flex min-h-14 flex-wrap items-center gap-2.5 px-1" aria-label="Signs in this sentence">
          {glosses.length === 0 && (
            <li className="serif-accent px-1 text-xl text-cocoa/55">Your signs will stick here, one felt tile at a time.</li>
          )}
          <AnimatePresence initial={false}>
            {glosses.map((g) => {
              const tone = toneClasses(g.confidence, threshold);
              const r = tilt(g.id);
              return (
                <motion.li
                  key={g.id}
                  layout
                  className="relative"
                  initial={{ opacity: 0, y: -26, scale: 1.25, rotate: r * 3 }}
                  animate={{ opacity: 1, y: 0, scale: 1, rotate: r }}
                  exit={{ opacity: 0, scale: 0.6, rotate: r * 4 }}
                  transition={{ type: "spring", stiffness: 520, damping: 22 }}
                >
                  <Burst />
                  <button
                    type="button"
                    aria-expanded={selected === g.id}
                    aria-label={`${g.kind === "fingerspell" ? "Fingerspelled" : "Sign"} ${g.text}, ${Math.round(g.confidence * 100)} percent, ${tone.label}. Edit.`}
                    onClick={() => setSelected(selected === g.id ? null : g.id)}
                    className={cn(
                      "felt flex items-center gap-2 rounded-xl px-3 py-2 text-[15px] font-semibold tracking-wide transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] active:scale-95",
                      selected === g.id && "ring-2 ring-terracotta ring-offset-2 ring-offset-paper",
                    )}
                  >
                    {g.kind === "fingerspell" && <span className="serif-accent text-sm font-normal text-terracotta normal-case">spelled</span>}
                    <span className={g.kind === "fingerspell" ? "tracking-[0.18em]" : undefined}>{g.text}</span>
                    <span className={cn("size-2 rounded-full", tone.dot)} aria-hidden="true" />
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      </div>

      <AnimatePresence>
        {sel && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-3 flex flex-wrap items-center gap-2 text-sm"
          >
            <span className="font-medium">
              {sel.text} · <Percent value={sel.confidence} /> <span className="text-muted-foreground">({toneClasses(sel.confidence, threshold).short})</span>
            </span>
            {sel.alternatives
              .filter((a) => a.label !== sel.text)
              .map((a) => (
                <Button
                  key={a.label}
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    onReplace(sel.id, a.label);
                    setSelected(null);
                  }}
                >
                  Use {a.label} <Percent value={a.confidence} className="text-muted-foreground" />
                </Button>
              ))}
            <Button
              size="xs"
              variant="destructive"
              onClick={() => {
                onRemove(sel.id);
                setSelected(null);
              }}
            >
              Remove
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
