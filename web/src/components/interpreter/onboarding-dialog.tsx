"use client";

import { useState } from "react";
import { Check, ShieldCheck } from "lucide-react";

import { Pom } from "@/components/pom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LANGUAGES } from "@/lib/languages";
import { updateSettings, useSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

const TILTS = [-2.5, 1.5, -1, 2, -1.8, 1, 2.4, -0.6];

/** First run: ask which language interpretations should be translated into and spoken in. */
export function OnboardingDialog() {
  const settings = useSettings();
  const [picked, setPicked] = useState<string | null>(null);
  const choice = picked ?? settings.outputLang;
  const setChoice = setPicked;
  const open = !settings.onboarded;

  const confirm = () => updateSettings({ outputLang: choice, onboarded: true });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && confirm()}>
      <DialogContent className="sm:max-w-2xl" showCloseButton={false}>
        <div className="flex items-center gap-4">
          <Pom mood="idle" size={92} className="shrink-0" />
          <DialogHeader className="text-left">
            <DialogTitle className="display text-3xl">
              Hi, I’m Pom. <span className="serif-accent text-terracotta">Which language should I speak?</span>
            </DialogTitle>
            <DialogDescription className="text-sm">
              Your signing becomes a sentence, translated into this language and read aloud. Change it any time.
            </DialogDescription>
          </DialogHeader>
        </div>
        <div role="radiogroup" aria-label="Output language" className="grid max-h-[46vh] grid-cols-2 gap-2.5 overflow-y-auto p-1.5 sm:grid-cols-4">
          {LANGUAGES.map((l, i) => {
            const active = l.code === choice;
            return (
              <button
                key={l.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setChoice(l.code)}
                style={{ ["--tilt" as string]: `${TILTS[i % TILTS.length]}deg`, rotate: `${TILTS[i % TILTS.length]}deg` }}
                className={cn(
                  "relative rounded-2xl px-3 py-3 text-left transition-[transform,box-shadow,background-color] duration-200 hover:z-10 hover:scale-105 motion-safe:hover:animate-[wiggle_0.6s_ease-in-out]",
                  active ? "felt-terracotta" : "felt hover:shadow-[var(--shadow-lift)]",
                )}
              >
                <span className="block font-semibold">{l.name}</span>
                <span className={cn("block text-sm", active ? "text-[#fff1ea]" : "text-muted-foreground")} lang={l.code}>
                  {l.native}
                </span>
                {active && <Check className="absolute top-2.5 right-2.5 size-4" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" />
          Your camera video stays on this device. Only hand and body coordinates go to the recognition service, and only text goes to the
          translation service. History is kept in this browser.
        </p>
        <DialogFooter>
          <Button onClick={confirm} size="lg">
            Let’s go
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
