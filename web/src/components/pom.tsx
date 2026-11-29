"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { scallopPath } from "@/components/felt";
import { cn } from "@/lib/utils";

export type PomMood = "sleeping" | "idle" | "watching" | "happy" | "puzzled" | "thinking" | "speaking" | "listening";

const BODY = scallopPath(70, 76, 46, 16, 0.085);
const HAND = scallopPath(0, 0, 12, 9, 0.16);
const SPRING = { type: "spring", stiffness: 380, damping: 18 } as const;

/** Where the eyes look for moods that have a "subject" (camera to the left, partner below). */
const MOOD_LOOK: Partial<Record<PomMood, { x: number; y: number }>> = {
  watching: { x: -0.9, y: 0.2 },
  thinking: { x: 0.35, y: -1 },
  listening: { x: 0.7, y: 0.7 },
  speaking: { x: 0, y: 0.25 },
};

const MOUTH: Record<PomMood, string> = {
  sleeping: "M65 95 q5 3 10 0",
  idle: "M61 92 q9 8 18 0",
  watching: "M63 93 q7 5 14 0",
  happy: "M57 89 q13 18 26 0 z",
  puzzled: "M61 95 q4 -4 9 0 t9 0",
  thinking: "M73 95 m-3 0 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0",
  speaking: "",
  listening: "M64 94 q6 4 12 0",
};

interface Props {
  mood: PomMood;
  /** Increment to replay the happy hop. */
  pulse?: number;
  size?: number;
  message?: string;
  bubbleSide?: "left" | "right" | "bottom";
  onPoke?: () => void;
  className?: string;
}

/** Pom, SignBridge's signing buddy. Purely visual; every state Pom shows is also stated in text elsewhere. */
export function Pom({ mood, pulse = 0, size = 128, message, bubbleSide = "left", onPoke, className }: Props) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLButtonElement>(null);
  const clip = useId().replace(/:/g, "");
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [blink, setBlink] = useState(false);
  const [poked, setPoked] = useState(0);

  // eyes follow the pointer when Pom has nothing else to look at
  useEffect(() => {
    if (reduce) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const d = Math.max(1, Math.hypot(dx, dy));
        const k = Math.min(1, d / 260);
        setLook({ x: (dx / d) * k, y: (dy / d) * k });
      });
    };
    window.addEventListener("pointermove", onMove);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
    };
  }, [reduce]);

  // natural blinking
  useEffect(() => {
    if (reduce || mood === "sleeping") return;
    let t: ReturnType<typeof setTimeout>;
    const schedule = () => {
      t = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 130);
        schedule();
      }, 2200 + Math.random() * 3200);
    };
    schedule();
    return () => clearTimeout(t);
  }, [mood, reduce]);

  const target = MOOD_LOOK[mood] ?? look;
  const px = target.x * 4.2;
  const py = target.y * 4.2;
  const eyesClosed = mood === "sleeping";
  const handsUp = mood === "happy" ? -16 : mood === "watching" ? -7 : 0;

  const bodyAnim = reduce
    ? {}
    : mood === "sleeping"
      ? { scale: [1, 1.025, 1], transition: { duration: 3.6, repeat: Infinity, ease: "easeInOut" as const } }
      : mood === "puzzled"
        ? { rotate: -9, transition: SPRING }
        : { y: [0, -3, 0], rotate: 0, transition: { duration: 3, repeat: Infinity, ease: "easeInOut" as const } };

  const poke = () => {
    setPoked((n) => n + 1);
    onPoke?.();
  };

  return (
    <div className={cn("relative inline-flex", className)} style={{ width: size, height: size }}>
      <button
        ref={ref}
        type="button"
        onClick={poke}
        aria-label="Pom, your signing buddy. Click to poke."
        className="group size-full rounded-full focus-visible:outline-offset-0"
      >
        <svg viewBox="0 0 140 140" className="size-full overflow-visible" aria-hidden="true">
          <defs>
            <clipPath id={`${clip}-body`}>
              <path d={BODY} />
            </clipPath>
            <radialGradient id={`${clip}-light`} cx="38%" cy="30%" r="70%">
              <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
              <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopColor="#65160f" stopOpacity="0.25" />
            </radialGradient>
          </defs>

          {/* contact shadow on the board */}
          <ellipse cx="70" cy="128" rx="38" ry="5" fill="#392521" opacity="0.13" />

          <motion.g key={`hop-${pulse}-${poked}`} style={{ originX: "70px", originY: "120px" }}
            initial={false}
            animate={
              reduce || (pulse === 0 && poked === 0)
                ? undefined
                : { y: [0, -16, 0, -4, 0], scaleX: [1, 0.94, 1.08, 0.98, 1], scaleY: [1, 1.08, 0.9, 1.03, 1] }
            }
            transition={{ duration: 0.7, ease: "easeOut" }}
          >
            <motion.g style={{ originX: "70px", originY: "110px" }} animate={bodyAnim}>
              {/* hands (felt mittens) */}
              <motion.g animate={{ x: 22, y: 98 + handsUp }} transition={SPRING}>
                <path d={HAND} fill="#b5492f" filter="url(#felt-fuzz)" />
              </motion.g>
              <motion.g
                animate={
                  mood === "listening"
                    ? { x: 120, y: 66, rotate: 0 }
                    : mood === "idle" && !reduce
                      ? { x: 118, y: 96, rotate: [0, -28, 12, -24, 0] }
                      : { x: 118, y: 98 + handsUp, rotate: 0 }
                }
                transition={
                  mood === "idle" && !reduce ? { rotate: { duration: 1.4, repeat: Infinity, repeatDelay: 4.5 }, default: SPRING } : SPRING
                }
              >
                <path d={HAND} fill="#b5492f" filter="url(#felt-fuzz)" />
              </motion.g>

              {/* body */}
              <path d={BODY} fill="#c75941" filter="url(#felt-fuzz)" />
              <g clipPath={`url(#${clip}-body)`}>
                <rect x="0" y="0" width="140" height="140" fill={`url(#${clip}-light)`} />
                <rect x="0" y="0" width="140" height="140" filter="url(#felt-grain)" opacity="0.55" />
              </g>

              {/* cheeks */}
              <ellipse cx="45" cy="86" rx="7" ry="4.5" fill="#ea8a6c" opacity={mood === "happy" ? 0.95 : 0.6} />
              <ellipse cx="95" cy="86" rx="7" ry="4.5" fill="#ea8a6c" opacity={mood === "happy" ? 0.95 : 0.6} />

              {/* eyes */}
              {eyesClosed ? (
                <g stroke="#392521" strokeWidth="3" strokeLinecap="round" fill="none">
                  <path d="M47 72 q8 6 16 0" />
                  <path d="M77 72 q8 6 16 0" />
                </g>
              ) : (
                [55, 85].map((cx) => (
                  <motion.g
                    key={cx}
                    style={{ originX: `${cx}px`, originY: "70px" }}
                    animate={{ scaleY: blink ? 0.08 : mood === "happy" ? 0.82 : 1 }}
                    transition={{ duration: 0.09 }}
                  >
                    <ellipse cx={cx} cy="70" rx="10.5" ry="12.5" fill="#fffbf8" />
                    <motion.g animate={{ x: px, y: py }} transition={{ type: "spring", stiffness: 260, damping: 22 }}>
                      <circle cx={cx} cy="71" r="6" fill="#392521" />
                      <circle cx={cx + 2.2} cy="68.2" r="1.9" fill="#fff" />
                    </motion.g>
                  </motion.g>
                ))
              )}

              {/* brows */}
              <AnimatePresence>
                {(mood === "puzzled" || mood === "thinking" || mood === "watching") && (
                  <motion.g key="brows" initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                    stroke="#392521" strokeWidth="2.6" strokeLinecap="round" fill="none">
                    {mood === "puzzled" ? (
                      <>
                        <path d="M46 52 l13 -5" />
                        <path d="M79 51 l14 2" />
                      </>
                    ) : mood === "thinking" ? (
                      <path d="M78 50 q7 -5 15 0" />
                    ) : (
                      <>
                        <path d="M46 52 q8 -5 16 0" />
                        <path d="M78 52 q8 -5 16 0" />
                      </>
                    )}
                  </motion.g>
                )}
              </AnimatePresence>

              {/* mouth */}
              {mood === "speaking" ? (
                <motion.ellipse
                  cx="70"
                  cy="94"
                  rx="7"
                  fill="#65160f"
                  initial={{ ry: 2 }}
                  animate={reduce ? { ry: 4 } : { ry: [2, 6.5, 3, 7, 2] }}
                  transition={{ duration: 0.9, repeat: Infinity }}
                />
              ) : (
                <path
                  d={MOUTH[mood]}
                  fill={mood === "happy" ? "#65160f" : mood === "thinking" ? "#65160f" : "none"}
                  stroke={mood === "happy" || mood === "thinking" ? "none" : "#392521"}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </motion.g>
          </motion.g>

          {/* mood props */}
          <AnimatePresence>
            {mood === "puzzled" && (
              <motion.text key="q" x="114" y="38" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1, rotate: [0, 10, -6, 0] }}
                exit={{ opacity: 0 }} className="serif-accent" fontSize="34" fill="#b11d0d">
                ?
              </motion.text>
            )}
            {mood === "thinking" && (
              <motion.g key="dots" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} fill="#a8432d">
                {[0, 1, 2].map((i) => (
                  <motion.circle key={i} cx={104 + i * 10} cy={30 - i * 6} r={3 + i}
                    animate={reduce ? undefined : { opacity: [0.25, 1, 0.25] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }} />
                ))}
              </motion.g>
            )}
            {mood === "sleeping" && (
              <motion.g key="z" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="serif-accent" fill="#7a5e56">
                <motion.text x="104" y="36" fontSize="20" animate={reduce ? undefined : { y: [36, 28, 36], opacity: [0.4, 1, 0.4] }} transition={{ duration: 3, repeat: Infinity }}>z</motion.text>
                <motion.text x="118" y="22" fontSize="14" animate={reduce ? undefined : { y: [22, 14, 22], opacity: [0.3, 0.9, 0.3] }} transition={{ duration: 3, repeat: Infinity, delay: 0.6 }}>z</motion.text>
              </motion.g>
            )}
            {(mood === "listening" || mood === "speaking") && (
              <motion.g key="waves" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                stroke="#a8432d" strokeWidth="2.6" strokeLinecap="round" fill="none"
                transform={mood === "speaking" ? "translate(140 0) scale(-1 1)" : undefined}>
                {[0, 1, 2].map((i) => (
                  <motion.path key={i} d={`M${128 + i * 6} ${54 - i * 4} q${5 + i * 2} ${12 + i * 4} 0 ${24 + i * 8}`}
                    animate={reduce ? undefined : { opacity: [0.15, 1, 0.15] }} transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.18 }} />
                ))}
              </motion.g>
            )}
          </AnimatePresence>
        </svg>
      </button>

      {/* speech bubble: the visible counterpart of Pom's state */}
      <AnimatePresence mode="wait">
        {message && (
          <motion.div
            key={message}
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.85, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 420, damping: 26 }}
            className={cn(
              "felt pointer-events-none absolute z-10 w-max max-w-[15rem] rounded-2xl px-3 py-2 text-[13px] leading-snug font-medium text-cocoa",
              bubbleSide === "left" && "top-3 right-[calc(100%-0.25rem)] origin-right rounded-br-md",
              bubbleSide === "right" && "top-3 left-[calc(100%-0.25rem)] origin-left rounded-bl-md",
              bubbleSide === "bottom" && "top-[calc(100%-0.5rem)] left-1/2 -translate-x-1/2 origin-top",
            )}
          >
            {message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
