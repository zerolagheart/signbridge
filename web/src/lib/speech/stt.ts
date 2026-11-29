"use client";

/** Minimal typing for the Web Speech recognition API (not in lib.dom for all TS targets). */
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string; confidence: number };
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type Ctor = new () => SpeechRecognitionLike;

function getCtor(): Ctor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function recognitionSupported(): boolean {
  return getCtor() !== null;
}

export interface ListenHandlers {
  onInterim: (text: string) => void;
  onFinal: (text: string, confidence: number) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone permission was denied.",
  "service-not-allowed": "Speech recognition is blocked in this browser.",
  "no-speech": "",
  network: "Speech recognition needs a network connection in this browser.",
  "language-not-supported": "This browser cannot recognise speech in the selected language.",
  "audio-capture": "No microphone was found.",
};

/**
 * Continuous speech-to-text. Browsers end sessions after silence; we restart
 * transparently until stop() is called.
 */
export function listen(bcp47: string, handlers: ListenHandlers): { stop: () => void } {
  const Ctor = getCtor();
  if (!Ctor) {
    handlers.onError("Speech recognition is not supported in this browser. Try Chrome, Edge or Safari.");
    handlers.onEnd();
    return { stop: () => {} };
  }
  let active = true;
  let rec: SpeechRecognitionLike | null = null;

  const start = () => {
    rec = new Ctor();
    rec.lang = bcp47;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) handlers.onFinal(r[0].transcript.trim(), r[0].confidence);
        else interim += r[0].transcript;
      }
      handlers.onInterim(interim.trim());
    };
    rec.onerror = (e) => {
      const msg = ERRORS[e.error] ?? `Speech recognition error: ${e.error}`;
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "audio-capture") active = false;
      if (msg) handlers.onError(msg);
    };
    rec.onend = () => {
      if (active) {
        try {
          start();
          return;
        } catch {
          active = false;
        }
      }
      handlers.onEnd();
    };
    rec.start();
  };

  try {
    start();
  } catch (err) {
    handlers.onError(String(err));
    handlers.onEnd();
  }
  return {
    stop: () => {
      active = false;
      rec?.stop();
    },
  };
}
