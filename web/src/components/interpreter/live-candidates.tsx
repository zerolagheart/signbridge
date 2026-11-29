"use client";

import { AnimatePresence, motion } from "motion/react";

import { ConfidenceBar, Percent } from "@/components/confidence";
import { PillHeading } from "@/components/felt";
import type { LiveMsg } from "@/lib/recognition/protocol";

export function LiveCandidates({ live, threshold }: { live: LiveMsg | null; threshold: number }) {
  const top = live?.hands ? live.top : [];
  return (
    <div className="felt rounded-[1.5rem] p-4 sm:p-5" aria-hidden="true">
      <div className="mb-3 flex items-center justify-between gap-2">
        <PillHeading as="h3">What I’m seeing</PillHeading>
        <span className="serif-accent text-lg text-cocoa/65">
          {live?.path === "spelling" ? "fingerspelling" : live?.path === "signs" ? "signs" : live?.hands ? "watching…" : "resting"}
        </span>
      </div>
      <ul className="min-h-[92px] space-y-3">
        <AnimatePresence initial={false}>
          {top.length === 0 && (
            <motion.li key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pt-6 text-center text-sm text-muted-foreground">
              {live?.hands ? "Waiting for a confident moment…" : "Raise your hands into view to begin."}
            </motion.li>
          )}
          {top.map((c, i) => (
            <motion.li
              key={c.label}
              layout
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className="grid grid-cols-[minmax(0,7rem)_1fr_2.75rem] items-center gap-3"
            >
              <span className={i === 0 ? "truncate font-semibold" : "truncate text-cocoa/70"}>{c.label}</span>
              <ConfidenceBar value={c.confidence} threshold={threshold} />
              <Percent value={c.confidence} className="text-right text-cocoa/70" />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
