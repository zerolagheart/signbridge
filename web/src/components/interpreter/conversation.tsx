"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { Hand, Keyboard, Mic, MicOff, SendHorizonal, Volume2 } from "lucide-react";
import { toast } from "sonner";

import { CopyButton } from "@/components/copy-button";
import { PillHeading } from "@/components/felt";
import { LanguageSelect } from "@/components/language-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useClientValue } from "@/hooks/use-client-value";
import { getLanguage } from "@/lib/languages";
import { listen, recognitionSupported } from "@/lib/speech/stt";
import { cn } from "@/lib/utils";

import type { ConversationMessage } from "./types";

interface Props {
  messages: ConversationMessage[];
  speechLang: string;
  onSpeechLangChange: (code: string) => void;
  onSpoken: (text: string, method: "voice" | "typed") => void;
  onReplay: (m: ConversationMessage) => void;
  onListeningChange?: (listening: boolean) => void;
}

const time = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function Conversation({ messages, speechLang, onSpeechLangChange, onSpoken, onReplay, onListeningChange }: Props) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [typed, setTyped] = useState("");
  const sttSupported = useClientValue(recognitionSupported, false);
  const stopRef = useRef<(() => void) | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const onSpokenRef = useRef(onSpoken);
  useEffect(() => {
    onSpokenRef.current = onSpoken;
  }, [onSpoken]);
  useEffect(() => {
    onListeningChange?.(listening);
  }, [listening, onListeningChange]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, interim]);

  useEffect(() => () => stopRef.current?.(), []);

  const toggleMic = () => {
    if (listening) {
      stopRef.current?.();
      return;
    }
    setListening(true);
    const handle = listen(getLanguage(speechLang).bcp47, {
      onInterim: setInterim,
      onFinal: (text) => {
        setInterim("");
        if (text) onSpokenRef.current(text, "voice");
      },
      onError: (msg) => toast.error(msg),
      onEnd: () => {
        setListening(false);
        setInterim("");
        stopRef.current = null;
      },
    });
    stopRef.current = handle.stop;
  };

  const submitTyped = (e: FormEvent) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    onSpoken(text, "typed");
    setTyped("");
  };

  return (
    <section aria-labelledby="conv-heading" className="felt flex min-h-[440px] flex-col rounded-[2rem]">
      <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <PillHeading id="conv-heading">Conversation</PillHeading>
        <span className="serif-accent text-lg text-cocoa/60">this session</span>
      </div>

      <ol className="flex-1 space-y-3 overflow-y-auto px-5 py-2" aria-live="polite" aria-relevant="additions">
        {messages.length === 0 && (
          <li className="px-6 py-10 text-center">
            <p className="serif-accent text-2xl text-cocoa/70">Nothing said yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">Signed sentences and spoken replies line up here so both of you can follow along.</p>
          </li>
        )}
        {messages.map((m) => {
          const signer = m.role === "signer";
          const text = signer ? (m.translation ?? m.source) : m.source;
          const textLang = signer ? (m.translation ? m.targetLang : "en") : m.sourceLang;
          const secondary = signer ? (m.translation ? m.source : undefined) : m.translation;
          return (
            <motion.li
              key={m.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              className={cn("flex", signer ? "justify-start" : "justify-end")}
            >
              <div
                className={cn(
                  "group max-w-[88%] rounded-[1.4rem] px-4 py-3",
                  signer ? "felt-terracotta rounded-bl-md" : "felt-peach rounded-br-md shadow-[var(--shadow-pin)]",
                )}
              >
                <div className={cn("mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide uppercase", signer ? "text-[#fff1ea]" : "text-cocoa/65")}>
                  {signer ? <Hand className="size-3" aria-hidden="true" /> : m.inputMethod === "typed" ? <Keyboard className="size-3" aria-hidden="true" /> : <Mic className="size-3" aria-hidden="true" />}
                  <span>{signer ? "Signed" : m.inputMethod === "typed" ? "Typed" : "Spoken"}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={new Date(m.createdAt).toISOString()} className="tabular">
                    {time(m.createdAt)}
                  </time>
                </div>
                {text ? (
                  <p lang={textLang} className={cn("leading-snug font-medium", signer ? "text-white" : "text-lg")}>
                    {text}
                  </p>
                ) : (
                  <p className={cn("text-sm", signer ? "text-[#fff1ea]" : "text-muted-foreground")}>{m.status === "error" ? m.error : "Working…"}</p>
                )}
                {secondary && <p className={cn("serif-accent mt-1 text-[17px]", signer ? "text-[#fff1ea]" : "text-cocoa/70")}>{secondary}</p>}
                {text && (
                  <div className="mt-1 -mb-1.5 -ml-1.5 flex gap-0.5">
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Replay audio"
                      onClick={() => onReplay(m)}
                      className={signer ? "text-white hover:bg-white/15 hover:text-white" : undefined}
                    >
                      <Volume2 />
                    </Button>
                    <CopyButton text={text} size="icon-sm" tone={signer ? "light" : "default"} />
                  </div>
                )}
              </div>
            </motion.li>
          );
        })}
        {interim && (
          <li className="flex justify-end">
            <p className="max-w-[88%] rounded-[1.4rem] rounded-br-md border-[1.5px] border-dashed border-cocoa/30 px-4 py-3 text-lg text-cocoa/70 italic">
              {interim}…
            </p>
          </li>
        )}
        <div ref={endRef} />
      </ol>

      <div className="space-y-3 px-5 pt-3 pb-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="relative inline-flex">
            {listening && (
              <>
                <span className="absolute inset-0 rounded-full bg-terracotta motion-safe:animate-[ring-out_1.6s_ease-out_infinite]" aria-hidden="true" />
                <span className="absolute inset-0 rounded-full bg-terracotta motion-safe:animate-[ring-out_1.6s_ease-out_0.8s_infinite]" aria-hidden="true" />
              </>
            )}
            <Button
              size="icon-lg"
              onClick={toggleMic}
              disabled={!sttSupported}
              aria-pressed={listening}
              aria-label={listening ? "Stop listening" : "Speak a reply"}
              className={cn("relative size-14", listening ? "bg-destructive hover:bg-destructive" : "")}
            >
              {listening ? <MicOff className="size-6" /> : <Mic className="size-6" />}
            </Button>
          </span>
          <div className="min-w-0">
            <p className="font-semibold">{listening ? "Listening…" : "Speak a reply"}</p>
            <p className="text-xs text-muted-foreground">{listening ? "Tap again to stop." : "For the hearing partner. Shown in big text."}</p>
          </div>
          <LanguageSelect value={speechLang} onChange={onSpeechLangChange} label="Spoken reply language" className="ml-auto" />
        </div>
        <form onSubmit={submitTyped} className="flex items-center gap-2">
          <label htmlFor="typed-reply" className="sr-only">
            Type a reply
          </label>
          <Input id="typed-reply" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or type a reply…" maxLength={500} />
          <Button type="submit" size="icon" variant="secondary" aria-label="Send typed reply" disabled={!typed.trim()}>
            <SendHorizonal />
          </Button>
        </form>
        {!sttSupported && <p className="text-xs text-muted-foreground">Voice input isn’t supported in this browser. Typing works everywhere.</p>}
      </div>
    </section>
  );
}
