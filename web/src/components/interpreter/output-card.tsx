"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Loader2, Square, Volume2 } from "lucide-react";

import { CopyButton } from "@/components/copy-button";
import { PillHeading } from "@/components/felt";
import { LanguageSelect } from "@/components/language-select";
import { Pom, type PomMood } from "@/components/pom";
import { Button } from "@/components/ui/button";
import { getLanguage } from "@/lib/languages";
import { cn } from "@/lib/utils";

import type { ConversationMessage } from "./types";

interface Props {
  message: ConversationMessage | null;
  outputLang: string;
  onLangChange: (code: string) => void;
  speaking: boolean;
  onSpeak: (m: ConversationMessage) => void;
  onStop: () => void;
  pom: { mood: PomMood; message: string; pulse: number };
}

const CERTAINTY_LABEL = { high: "high certainty", medium: "medium certainty", low: "low certainty" };

/** Visual counterpart of audio output: Deaf users and partners can see that speech is playing. */
function SpeakingBars() {
  return (
    <span className="flex h-5 items-center gap-[3px]" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className="h-full w-[3px] origin-center rounded-full bg-current motion-safe:animate-[wave-bar_0.9s_ease-in-out_infinite]"
          style={{ animationDelay: `${i * 0.12}s` }}
        />
      ))}
    </span>
  );
}

function Reveal({ text, lang, rtl }: { text: string; lang?: string; rtl?: boolean }) {
  const reduce = useReducedMotion();
  const words = text.split(/(\s+)/);
  return (
    <p lang={lang} dir={rtl ? "rtl" : undefined} className="display text-[clamp(1.9rem,3.2vw,2.75rem)] leading-[1.08] font-semibold">
      {words.map((w, i) =>
        /\s+/.test(w) ? (
          w
        ) : (
          <motion.span
            key={`${i}-${w}`}
            className="inline-block"
            initial={reduce ? false : { opacity: 0, y: 14, filter: "blur(6px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ delay: i * 0.035, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          >
            {w}
          </motion.span>
        ),
      )}
    </p>
  );
}

export function OutputCard({ message, outputLang, onLangChange, speaking, onSpeak, onStop, pom }: Props) {
  const lang = getLanguage(outputLang);
  const primary = message?.translation ?? message?.source;
  const showEnglish = Boolean(message?.translation && message.source);
  const busy = message && (message.status === "composing" || message.status === "translating");

  return (
    <section aria-labelledby="output-heading" className="felt-terracotta relative mt-24 flex flex-col rounded-[2rem] p-6 pt-7 sm:p-7">
      <div className="absolute -top-[104px] right-4 sm:right-8">
        <Pom mood={pom.mood} message={pom.message} pulse={pom.pulse} size={116} bubbleSide="left" className="[&>div]:hidden sm:[&>div]:block" />
      </div>

      <div className="mb-5 pr-28">
        <PillHeading id="output-heading" tone="light">
          Interpretation
        </PillHeading>
        <p className="mt-2 text-sm text-[#fff1ea] sm:hidden" aria-hidden="true">
          {pom.message}
        </p>
      </div>

      <div aria-live="polite" aria-atomic="true" className="min-h-40 flex-1">
        <AnimatePresence mode="wait">
          {!message && (
            <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
              <p className="display text-[clamp(1.75rem,3vw,2.5rem)] text-white">
                Sign a sentence, <span className="serif-accent">then pause.</span>
              </p>
              <p className="max-w-sm text-[#fff1ea]">
                It appears here in {lang.name} and is read aloud. Lower your hands or press Finish sentence when you’re done.
              </p>
            </motion.div>
          )}
          {message && (
            <motion.div key={message.id + (message.translation ?? "")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
              {message.status === "composing" && (
                <p className="flex items-center gap-2 text-[#fff1ea]">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Putting {message.glossLine} into words…
                </p>
              )}
              {primary && (
                <Reveal
                  text={primary}
                  lang={message.translation ? message.targetLang : "en"}
                  rtl={Boolean(message.translation && getLanguage(message.targetLang ?? "en").rtl)}
                />
              )}
              {message.status === "translating" && (
                <p className="flex items-center gap-2 text-sm text-[#fff1ea]">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Translating to {lang.name}…
                </p>
              )}
              {showEnglish && (
                <p lang="en" className="serif-accent text-2xl text-[#fff1ea]">
                  {message.source}
                </p>
              )}
              {message.error && (
                <p role="alert" className="rounded-2xl bg-[#fff8f4] px-3 py-2 text-sm font-medium text-destructive">
                  {message.error}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-6 space-y-3 border-t border-dashed border-white/35 pt-4">
        {message && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-white">
            {message.glossLine && (
              <span className="mr-1 tracking-wide" aria-label={`Signs: ${message.glossLine}`}>
                {message.glossLine}
              </span>
            )}
            {message.certainty && <span className="rounded-full border border-white/45 px-2 py-0.5">{CERTAINTY_LABEL[message.certainty]}</span>}
            {message.confidence != null && (
              <span className="rounded-full border border-white/45 px-2 py-0.5">signs {Math.round(message.confidence * 100)}% sure</span>
            )}
            {message.composeProvider === "rules" && <span className="rounded-full border border-white/45 px-2 py-0.5">rule-based grammar</span>}
          </div>
        )}
        {message?.note && <p className="text-xs text-[#fff1ea]">{message.note}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {message &&
            (speaking ? (
              <Button size="sm" onClick={onStop} className="bg-[#fff8f4] text-maroon hover:bg-white">
                <SpeakingBars />
                <Square data-icon="inline-start" className="ml-1" /> Stop
              </Button>
            ) : (
              <Button size="sm" onClick={() => onSpeak(message)} disabled={!primary || Boolean(busy)} className="bg-[#fff8f4] text-maroon hover:bg-white">
                <Volume2 data-icon="inline-start" /> Replay
              </Button>
            ))}
          {primary && <CopyButton text={primary} tone="light" />}
          {showEnglish && message?.source && <CopyButton text={message.source} label="Copy English" tone="light" />}
          <div className={cn("flex items-center gap-2", message ? "ml-auto" : "")}>
            <span className="text-sm text-[#fff1ea]">Speak in</span>
            <LanguageSelect value={outputLang} onChange={onLangChange} label="Output language" className="min-w-32" />
          </div>
        </div>
      </div>
    </section>
  );
}
