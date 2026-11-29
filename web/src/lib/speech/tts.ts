"use client";

/**
 * Text-to-speech. Prefers an on-device browser voice for the language; if the
 * browser has none and the deployment offers /api/tts, synthesises server-side.
 * Generated audio is cached per key so "replay" never re-synthesises.
 */

const audioCache = new Map<string, string>(); // key -> object URL
let current: HTMLAudioElement | null = null;

export function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!speechSupported()) return Promise.resolve([]);
  const voices = speechSynthesis.getVoices();
  if (voices.length) return Promise.resolve(voices);
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
}

export function pickVoice(voices: SpeechSynthesisVoice[], bcp47: string, preferredURI?: string): SpeechSynthesisVoice | null {
  if (preferredURI) {
    const v = voices.find((x) => x.voiceURI === preferredURI);
    if (v) return v;
  }
  const lang = bcp47.toLowerCase();
  const base = lang.split("-")[0];
  const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace("_", "-");
  return (
    voices.find((v) => norm(v) === lang && v.localService) ??
    voices.find((v) => norm(v) === lang) ??
    voices.find((v) => norm(v).split("-")[0] === base) ??
    null
  );
}

export function stopSpeaking() {
  if (speechSupported()) speechSynthesis.cancel();
  current?.pause();
  current = null;
}

export interface SpeakOptions {
  bcp47: string;
  rate?: number;
  voiceURI?: string;
  serverTts?: boolean;
  cacheKey?: string;
  onStart?: () => void;
  onEnd?: () => void;
}

export type SpeakOutcome = "browser" | "server" | "unavailable";

export async function speak(text: string, opts: SpeakOptions): Promise<SpeakOutcome> {
  stopSpeaking();
  const voices = await loadVoices();
  const voice = pickVoice(voices, opts.bcp47, opts.voiceURI);

  if (voice) {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = opts.rate ?? 1;
    u.onstart = () => opts.onStart?.();
    u.onend = () => opts.onEnd?.();
    u.onerror = () => opts.onEnd?.();
    speechSynthesis.speak(u);
    return "browser";
  }

  if (opts.serverTts) {
    const key = opts.cacheKey ?? `${opts.bcp47}:${opts.rate ?? 1}:${text}`;
    let url = audioCache.get(key);
    if (!url) {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang: opts.bcp47, rate: opts.rate ?? 1 }),
      });
      if (!res.ok) return "unavailable";
      url = URL.createObjectURL(await res.blob());
      audioCache.set(key, url);
    }
    const audio = new Audio(url);
    current = audio;
    audio.onplay = () => opts.onStart?.();
    audio.onended = () => opts.onEnd?.();
    audio.onerror = () => opts.onEnd?.();
    await audio.play().catch(() => opts.onEnd?.());
    return "server";
  }
  return "unavailable";
}
