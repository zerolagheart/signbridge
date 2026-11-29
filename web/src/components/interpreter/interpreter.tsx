"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CameraStage } from "@/components/camera-stage";
import { Segmented } from "@/components/segmented";
import { Headline, Watermark } from "@/components/felt";
import type { PomMood } from "@/components/pom";
import { ServiceBanner } from "@/components/service-banner";
import { useAppConfig } from "@/hooks/use-app-config";
import { useCamera } from "@/hooks/use-camera";
import { useHealth } from "@/hooks/use-health";
import { useLandmarks } from "@/hooks/use-landmarks";
import { useRecognition } from "@/hooks/use-recognition";
import { composeSentence, translateText } from "@/lib/api";
import { addHistory } from "@/lib/history";
import { getLanguage } from "@/lib/languages";
import { appendToken, averageConfidence, glossLine, replaceGloss, undoLast, type Gloss } from "@/lib/recognition/gloss";
import type { RecognitionMode, TokenMsg, UnclearMsg } from "@/lib/recognition/protocol";
import { updateSettings, useSettings } from "@/lib/settings";
import { speak, stopSpeaking } from "@/lib/speech/tts";
import { drawLandmarks } from "@/lib/vision/draw";
import { hasHands, packFrame } from "@/lib/vision/pack";
import type { Landmarks } from "@/lib/vision/types";

import { Conversation } from "./conversation";
import { LiveCandidates } from "./live-candidates";
import { OnboardingDialog } from "./onboarding-dialog";
import { OutputCard } from "./output-card";
import { SettingsSheet } from "./settings-sheet";
import type { ConversationMessage } from "./types";
import { Utterance } from "./utterance";

const MODES: { value: RecognitionMode; label: string; hint: string }[] = [
  { value: "auto", label: "Auto", hint: "Still hand → fingerspelling, moving hands → signs" },
  { value: "signs", label: "Signs", hint: "Words and phrases only" },
  { value: "spelling", label: "Spelling", hint: "Letters and digits only" },
];

export function Interpreter() {
  const settings = useSettings();
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const config = useAppConfig();
  const baseUrl = settings.inferenceUrl || undefined;
  const { health, reachable } = useHealth(baseUrl);

  const cam = useCamera();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [handsVisible, setHandsVisible] = useState(false);
  const handsRef = useRef(false);

  const [glosses, setGlosses] = useState<Gloss[]>([]);
  const glossesRef = useRef<Gloss[]>([]);
  useEffect(() => {
    glossesRef.current = glosses;
  }, [glosses]);
  const [unclear, setUnclear] = useState<UnclearMsg | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [listening, setListening] = useState(false);
  const [celebrating, setCelebrating] = useState<string | null>(null);
  const [pomPulse, setPomPulse] = useState(0);
  const celebrateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalizingRef = useRef(false);

  const patch = (id: string, p: Partial<ConversationMessage>) =>
    setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, ...p } : m)));

  // ------------------------------------------------------------------ speech output
  const say = useCallback(
    async (id: string, text: string, langCode: string) => {
      const s = settingsRef.current;
      const lang = getLanguage(langCode);
      const outcome = await speak(text, {
        bcp47: lang.bcp47,
        rate: s.speechRate,
        voiceURI: s.voiceByLang[lang.code],
        serverTts: config?.serverTts,
        cacheKey: `${id}:${lang.code}:${s.speechRate}`,
        onStart: () => setSpeakingId(id),
        onEnd: () => setSpeakingId((cur) => (cur === id ? null : cur)),
      });
      if (outcome === "unavailable") {
        toast.message(`No ${lang.name} voice is available in this browser.`, {
          description: "Install a system voice for this language, or configure server speech (GOOGLE_TTS_API_KEY).",
        });
      }
    },
    [config?.serverTts],
  );

  const speakMessage = useCallback(
    (m: ConversationMessage) => {
      if (m.role === "signer") {
        const text = m.translation ?? m.source;
        if (text) say(m.id, text, m.translation ? (m.targetLang ?? "en") : "en");
      } else if (m.source) {
        say(m.id, m.source, m.sourceLang);
      }
    },
    [say],
  );

  // ------------------------------------------------------------------ pipeline: glosses → sentence → translation → speech
  const translateInto = useCallback(
    async (id: string, english: string, target: string, autoSpeak: boolean) => {
      if (target === "en") {
        patch(id, { status: "done", translation: undefined, targetLang: "en" });
        if (autoSpeak) say(id, english, "en");
        return undefined;
      }
      patch(id, { status: "translating", targetLang: target });
      try {
        const tr = await translateText(english, target, "en");
        patch(id, { status: "done", translation: tr.text, translationProvider: tr.provider });
        if (autoSpeak) say(id, tr.text, target);
        return tr;
      } catch (err) {
        patch(id, { status: "done", error: `Translation unavailable: ${(err as Error).message}` });
        if (autoSpeak) say(id, english, "en");
        return undefined;
      }
    },
    [say],
  );

  const finalize = useCallback(async () => {
    const current = glossesRef.current;
    if (!current.length || finalizingRef.current) return;
    finalizingRef.current = true;
    setGlosses([]);
    setUnclear(null);
    const s = settingsRef.current;
    const id = crypto.randomUUID();
    const confidence = averageConfidence(current);
    const line = glossLine(current);
    const context = messages
      .filter((m) => m.role === "signer" && m.source)
      .slice(-3)
      .map((m) => m.source as string);
    setMessages((ms) => [
      ...ms,
      { id, role: "signer", createdAt: Date.now(), status: "composing", glossLine: line, confidence, sourceLang: "en" },
    ]);
    try {
      const composed = await composeSentence(current, context);
      patch(id, {
        source: composed.sentence,
        certainty: composed.certainty,
        composeProvider: composed.provider,
        note: composed.note,
      });
      setAnnouncement(`Interpreted: ${composed.sentence}`);
      const tr = await translateInto(id, composed.sentence, s.outputLang, s.autoSpeak);
      addHistory({
        direction: "signed",
        glosses: line,
        source: composed.sentence,
        sourceLang: "en",
        translation: tr?.text,
        targetLang: tr ? s.outputLang : undefined,
        provider: { compose: composed.provider, translation: tr?.provider },
        confidence,
        certainty: composed.certainty,
      });
    } catch (err) {
      patch(id, { status: "error", error: (err as Error).message });
      toast.error("Could not build a sentence", { description: (err as Error).message });
    } finally {
      finalizingRef.current = false;
    }
  }, [messages, translateInto]);

  const finalizeRef = useRef(finalize);
  useEffect(() => {
    finalizeRef.current = finalize;
  }, [finalize]);

  // ------------------------------------------------------------------ recognition
  const onToken = useCallback((t: TokenMsg) => {
    setGlosses((g) => appendToken(g, t));
    setUnclear(null);
    setCelebrating(t.value);
    setPomPulse((n) => n + 1);
    if (celebrateTimer.current) clearTimeout(celebrateTimer.current);
    celebrateTimer.current = setTimeout(() => setCelebrating(null), 1600);
    setAnnouncement(`${t.kind === "letter" ? "Letter" : "Sign"} ${t.value}`);
  }, []);
  const onUnclear = useCallback((u: UnclearMsg) => {
    setUnclear(u);
    setAnnouncement("Sign unclear. Please repeat it.");
  }, []);
  const onPause = useCallback(() => {
    if (settingsRef.current.autoFinalize && glossesRef.current.length) finalizeRef.current();
  }, []);

  const rec = useRecognition({
    enabled: cam.state === "on" && reachable === true,
    baseUrl,
    mode: settings.mode,
    threshold: settings.threshold,
    pauseMs: settings.pauseMs,
    onToken,
    onUnclear,
    onPause,
  });

  // ------------------------------------------------------------------ vision loop
  const onFrame = useCallback(
    (lm: Landmarks, t: number) => {
      const canvas = canvasRef.current;
      const video = cam.videoRef.current;
      if (canvas && video && video.videoWidth && canvas.width !== video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      if (canvas) drawLandmarks(canvas, settingsRef.current.showLandmarks ? lm : null);
      const h = hasHands(lm);
      if (h !== handsRef.current) {
        handsRef.current = h;
        setHandsVisible(h);
      }
      rec.sendFrame(packFrame(lm, t));
    },
    [cam.videoRef, rec],
  );

  const vision = useLandmarks(cam.videoRef, { enabled: cam.state === "on", onFrame });

  useEffect(() => {
    if (cam.state !== "on" && canvasRef.current) drawLandmarks(canvasRef.current, null);
  }, [cam.state]);

  // ------------------------------------------------------------------ spoken / typed replies (hearing participant)
  const onSpoken = useCallback(
    async (text: string, method: "voice" | "typed") => {
      const s = settingsRef.current;
      const id = crypto.randomUUID();
      setMessages((ms) => [
        ...ms,
        { id, role: "speaker", createdAt: Date.now(), status: "done", source: text, sourceLang: s.speechInputLang, inputMethod: method },
      ]);
      setAnnouncement(`Reply: ${text}`);
      let translation: string | undefined;
      // The signer reads English (the recogniser's language); translate other spoken languages for them.
      if (s.speechInputLang !== "en") {
        try {
          translation = (await translateText(text, "en", s.speechInputLang)).text;
          patch(id, { translation, targetLang: "en" });
        } catch {
          /* keep the original only */
        }
      }
      addHistory({ direction: "spoken", inputMethod: method, source: text, sourceLang: s.speechInputLang, translation, targetLang: translation ? "en" : undefined });
    },
    [],
  );

  // re-translate the latest signed message when the output language changes
  const latestSigned = [...messages].reverse().find((m) => m.role === "signer") ?? null;
  const changeOutputLang = (code: string) => {
    updateSettings({ outputLang: code });
    if (latestSigned?.source && latestSigned.status === "done") {
      patch(latestSigned.id, { translation: undefined, error: undefined });
      translateInto(latestSigned.id, latestSigned.source, code, settings.autoSpeak);
    }
  };

  const engineLabel = vision.engine ? `${vision.engine.kind === "holistic" ? "Holistic" : "Hands+Pose"} · ${vision.engine.delegate}` : undefined;
  const busy = messages.some((m) => m.role === "signer" && m.status === "composing");
  const translating = messages.some((m) => m.status === "translating");

  // Pom mirrors the interpreter's state; each mood also exists as text elsewhere on the page.
  let pomMood: PomMood = "idle";
  let pomMessage = "Ready when you are.";
  if (speakingId) [pomMood, pomMessage] = ["speaking", "Saying it out loud…"];
  else if (listening) [pomMood, pomMessage] = ["listening", "I’m listening to your partner."];
  else if (busy || translating) [pomMood, pomMessage] = ["thinking", "Putting it into words…"];
  else if (unclear) [pomMood, pomMessage] = ["puzzled", "Hmm, could you sign that again?"];
  else if (celebrating) [pomMood, pomMessage] = ["happy", `Got “${celebrating}”!`];
  else if (reachable === false) [pomMood, pomMessage] = ["idle", "My recognition service is offline."];
  else if (health && !(health.models.static.loaded || health.models.sequence.loaded))
    [pomMood, pomMessage] = [cam.state === "on" ? "watching" : "idle", "I don’t know any signs yet. Teach me in the Studio!"];
  else if (cam.state !== "on") [pomMood, pomMessage] = ["sleeping", "Turn on the camera and I’ll watch."];
  else if (handsVisible) [pomMood, pomMessage] = ["watching", "I can see your hands."];
  const modelsLoaded = Boolean(health?.models.static.loaded || health?.models.sequence.loaded);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <OnboardingDialog />
      <p className="sr-only" aria-live="assertive" aria-atomic="true">
        {announcement}
      </p>

      <div className="relative isolate mb-6 flex flex-wrap items-end justify-between gap-5">
        <Watermark className="-top-10 -left-4 hidden md:block">hello,</Watermark>
        <div className="max-w-2xl">
          <Headline lead="Sign it." accent="We’ll say it." />
          <p className="mt-3 max-w-lg text-[15px] text-muted-foreground">
            Sign to the camera, then lower your hands to finish. Your partner reads and hears it, and can answer by voice.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Recognition mode" value={settings.mode} options={MODES} onChange={(mode) => updateSettings({ mode })} />
          <SettingsSheet />
        </div>
      </div>

      <ServiceBanner health={health} reachable={reachable} className="mb-6" />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <CameraStage
            videoRef={cam.videoRef}
            canvasRef={canvasRef}
            camera={cam.state}
            cameraError={cam.error}
            engineStatus={vision.status}
            engineError={vision.error}
            engineLabel={engineLabel}
            fps={vision.fps}
            handsVisible={handsVisible}
            onStart={cam.start}
            onStop={cam.stop}
          >
            {cam.state === "on" && reachable && rec.connection !== "open" && (
              <div role="status" className="absolute bottom-3 left-3 rounded-full bg-[#fbf5f2]/90 px-3 py-1.5 text-xs font-medium text-cocoa backdrop-blur">
                {rec.detail ?? "Connecting to recognition service…"}
              </div>
            )}
          </CameraStage>
          {modelsLoaded && <LiveCandidates live={rec.live} threshold={settings.threshold} />}
          <Utterance
            glosses={glosses}
            threshold={settings.threshold}
            unclear={unclear}
            busy={busy}
            onUndo={() => setGlosses(undoLast)}
            onClear={() => {
              setGlosses([]);
              setUnclear(null);
              rec.reset();
            }}
            onFinish={() => {
              rec.flush();
              finalize();
            }}
            onReplace={(id, text) => setGlosses((g) => replaceGloss(g, id, text))}
            onRemove={(id) => setGlosses((g) => g.filter((x) => x.id !== id))}
            onAcceptUnclear={(label, confidence) => {
              setGlosses((g) =>
                appendToken(g, {
                  kind: unclear?.kind ?? "sign",
                  value: label,
                  confidence,
                  alternatives: unclear?.candidates ?? [],
                  nonManual: { browsRaised: null },
                }),
              );
              setUnclear(null);
            }}
            onDismissUnclear={() => setUnclear(null)}
          />
        </div>

        <div className="space-y-6 lg:col-span-5">
          <OutputCard
            message={latestSigned}
            outputLang={settings.outputLang}
            onLangChange={changeOutputLang}
            speaking={speakingId !== null && speakingId === latestSigned?.id}
            onSpeak={speakMessage}
            onStop={() => {
              stopSpeaking();
              setSpeakingId(null);
            }}
            pom={{ mood: pomMood, message: pomMessage, pulse: pomPulse }}
          />
          <Conversation
            messages={messages}
            speechLang={settings.speechInputLang}
            onSpeechLangChange={(speechInputLang) => updateSettings({ speechInputLang })}
            onSpoken={onSpoken}
            onReplay={speakMessage}
            onListeningChange={setListening}
          />
          {config && (
            <p className="px-2 text-xs text-muted-foreground">
              Grammar: {config.compose === "llm" ? "language model" : "rule-based"} · Translation:{" "}
              {config.translation === "none" ? "not configured" : config.translation} · Speech:{" "}
              {config.serverTts ? "browser voices + cloud fallback" : "browser voices"}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
