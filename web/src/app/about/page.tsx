import type { Metadata } from "next";
import Link from "next/link";
import { Brain, Camera, Languages, MessagesSquare, ShieldCheck, Volume2 } from "lucide-react";

import { Headline, PillHeading, ScallopBadge, Watermark } from "@/components/felt";

import { ModelStatus } from "./model-status";

export const metadata: Metadata = { title: "How it works" };

const STEPS = [
  {
    icon: Camera,
    title: "On-device vision",
    body: "MediaPipe Holistic runs in your browser and finds 21 points per hand, your upper body and key face points. Lips and eyebrows carry grammar in ASL.",
  },
  {
    icon: Brain,
    title: "Sign recognition",
    body: "Only those coordinates stream to the inference service. A handshape classifier reads fingerspelling; a sequence model reads moving signs. A sign is accepted only when it wins repeated windows above your confidence threshold.",
  },
  {
    icon: MessagesSquare,
    title: "Sentence reconstruction",
    body: "ASL isn’t English word for word. Glosses like YOUR NAME WHAT become “What is your name?”, with raised eyebrows read as a question cue.",
  },
  {
    icon: Languages,
    title: "Translation",
    body: "The English sentence is translated into the language you chose, through a pluggable provider.",
  },
  {
    icon: Volume2,
    title: "Speech, both ways",
    body: "The result is read aloud in that language. Hearing partners reply by voice or typing, shown in large text.",
  },
];

function Code({ children }: { children: string }) {
  return (
    <pre className="felt-cocoa overflow-x-auto rounded-2xl p-4 font-mono text-[13px] leading-relaxed">
      <code>{children}</code>
    </pre>
  );
}

function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="space-y-2.5 text-[15px] text-cocoa/85">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3">
          <span className="mt-2 size-2 shrink-0 rounded-full bg-terracotta" aria-hidden="true" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-16 px-4 py-10 sm:px-6 lg:py-14">
      <header className="relative isolate space-y-4">
        <Watermark className="-top-12 -left-6 hidden md:block">gently,</Watermark>
        <Headline lead="How SignBridge" accent="works." />
        <p className="max-w-2xl text-lg text-muted-foreground">
          A real-time path from signing to speech, built from independent parts, and honest about what its current model can and can’t
          recognise.
        </p>
      </header>

      <section aria-labelledby="pipeline" className="space-y-6">
        <PillHeading id="pipeline">The pipeline</PillHeading>
        <ol className="grid gap-4 sm:grid-cols-2">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className={`felt rounded-[1.75rem] p-5 transition-transform duration-300 hover:-translate-y-1 hover:rotate-0 ${
                i % 2 ? "sm:rotate-[0.8deg]" : "sm:rotate-[-0.8deg]"
              } ${i === STEPS.length - 1 ? "sm:col-span-2" : ""}`}
            >
              <div className="mb-3 flex items-center gap-3">
                <ScallopBadge size={40}>
                  <span className="sr-only">Step {i + 1}: </span>
                  <span aria-hidden="true">{i + 1}</span>
                </ScallopBadge>
                <s.icon className="size-5 text-terracotta" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-semibold tracking-tight">{s.title}</h3>
              <p className="mt-1.5 text-[15px] text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="model" className="space-y-5">
        <h2 id="model" className="display text-4xl">
          What Pom <span className="serif-accent text-terracotta">knows right now</span>
        </h2>
        <ModelStatus />
        <p className="text-[15px] text-muted-foreground">
          SignBridge ships one small model: A–Z fingerspelling handshapes, trained on the MIT-licensed ASLNow! dataset. Its accuracy
          above was measured on handshapes from the same signers it learned from, so expect it to be lower for you. J and Z are signed
          with motion, so they are less reliable. No whole-sign model ships: full ASL recognition needs large, diverse training data,
          and a model only recognises the signs it was trained on. Ways to add more:
        </p>
        <Bullets
          items={[
            <>
              <Link href="/studio" className="font-semibold text-primary underline">
                Training Studio
              </Link>
              : record about 20 takes per sign and train in under a minute on a laptop.
            </>,
            <>
              Google Isolated Sign Language Recognition (Kaggle “asl-signs”, 250 signs, already in MediaPipe format) via{" "}
              <code className="font-mono text-[13px]">ml/import_gislr.py</code>.
            </>,
            <>
              Image or video datasets in <code className="font-mono text-[13px]">label/file</code> folders via{" "}
              <code className="font-mono text-[13px]">ml/extract_landmarks.py</code> (OpenCV + MediaPipe).
            </>,
          ]}
        />
      </section>

      <section aria-labelledby="privacy" className="felt-terracotta space-y-4 rounded-[2rem] p-7 sm:p-9">
        <h2 id="privacy" className="display flex items-center gap-3 text-4xl text-white">
          <ShieldCheck className="size-8" aria-hidden="true" /> Private <span className="serif-accent">by design</span>
        </h2>
        <ul className="grid gap-3 text-[15px] text-[#fff1ea] sm:grid-cols-2">
          <li>Camera video never leaves your device. Only about 110 landmark coordinates per frame are sent for recognition.</li>
          <li>The recognition service keeps frames in memory for the live session only, unless you record Studio samples.</li>
          <li>Sentence and translation providers receive text only.</li>
          <li>Voice input uses your browser’s speech recognition, which some browsers (like Chrome) process on the vendor’s servers.</li>
          <li className="sm:col-span-2">History and settings stay in this browser’s local storage. Export or delete them on the History page.</li>
        </ul>
      </section>

      <section aria-labelledby="run" className="space-y-4">
        <h2 id="run" className="display text-4xl">
          Run the <span className="serif-accent text-terracotta">recognition service</span>
        </h2>
        <p className="text-[15px] text-muted-foreground">From the repository root:</p>
        <Code>{`cd services/inference
python -m venv .venv && .venv/Scripts/activate   # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --port 8000 --reload`}</Code>
        <p className="text-[15px] text-muted-foreground">
          This app connects to <code className="font-mono text-[13px]">http://localhost:8000</code> by default. Change it in interpreter
          settings or with <code className="font-mono text-[13px]">NEXT_PUBLIC_INFERENCE_URL</code>.
        </p>
      </section>

      <section aria-labelledby="a11y" className="space-y-4">
        <h2 id="a11y" className="display text-4xl">
          Built for <span className="serif-accent text-terracotta">everyone at the table</span>
        </h2>
        <Bullets
          items={[
            "Every control works by keyboard, and a skip link jumps to the main content.",
            "Recognised signs, repeat prompts and interpretations are announced to screen readers.",
            "Sound is never the only signal: speech playback and listening always show on screen.",
            "Confidence is written in words, never shown by colour alone.",
            "Animations calm down when your system asks for reduced motion.",
          ]}
        />
      </section>
    </div>
  );
}
