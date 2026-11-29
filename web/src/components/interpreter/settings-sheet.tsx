"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Settings2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { getLanguage } from "@/lib/languages";
import { DEFAULT_SETTINGS, updateSettings, useSettings } from "@/lib/settings";
import { loadVoices } from "@/lib/speech/tts";

function Row({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="space-y-2 py-3">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={htmlFor} className="text-sm font-medium">
          {label}
        </label>
        {children}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function SliderRow(props: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-3 py-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium" id={`l-${props.label}`}>
          {props.label}
        </span>
        <span className="tabular text-sm font-semibold text-terracotta">{props.format(props.value)}</span>
      </div>
      <Slider
        aria-labelledby={`l-${props.label}`}
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step}
        onValueChange={(v) => props.onChange(Array.isArray(v) ? v[0] : v)}
      />
      {props.hint && <p className="text-xs text-muted-foreground">{props.hint}</p>}
    </div>
  );
}

export function SettingsSheet() {
  const s = useSettings();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const lang = getLanguage(s.outputLang);

  useEffect(() => {
    loadVoices().then(setVoices);
  }, []);
  const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(lang.code));
  const voiceItems = [{ value: "auto", label: "Automatic" }, ...langVoices.map((v) => ({ value: v.voiceURI, label: v.name }))];

  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" size="sm" aria-label="Interpreter settings" />}>
        <Settings2 data-icon="inline-start" /> Settings
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Interpreter settings</SheetTitle>
          <SheetDescription>Stored in this browser only.</SheetDescription>
        </SheetHeader>
        <div className="divide-y divide-border px-4 pb-8">
          <section aria-label="Recognition">
            <h3 className="pt-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Recognition</h3>
            <SliderRow
              label="Confidence threshold"
              hint="Signs below this probability are never accepted; you are asked to repeat them instead."
              value={s.threshold}
              min={0.3}
              max={0.95}
              step={0.05}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(threshold) => updateSettings({ threshold })}
            />
            <SliderRow
              label="End-of-sentence pause"
              hint="How long your hands must be lowered before the sentence is finished."
              value={s.pauseMs}
              min={400}
              max={3000}
              step={100}
              format={(v) => `${(v / 1000).toFixed(1)} s`}
              onChange={(pauseMs) => updateSettings({ pauseMs })}
            />
            <Row label="Finish sentence automatically" htmlFor="auto-fin" hint="When off, press Finish sentence yourself.">
              <Switch id="auto-fin" checked={s.autoFinalize} onCheckedChange={(autoFinalize) => updateSettings({ autoFinalize })} />
            </Row>
            <Row label="Show landmark overlay" htmlFor="overlay">
              <Switch id="overlay" checked={s.showLandmarks} onCheckedChange={(showLandmarks) => updateSettings({ showLandmarks })} />
            </Row>
          </section>

          <section aria-label="Speech">
            <h3 className="pt-4 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Speech</h3>
            <Row label="Speak interpretations automatically" htmlFor="auto-speak">
              <Switch id="auto-speak" checked={s.autoSpeak} onCheckedChange={(autoSpeak) => updateSettings({ autoSpeak })} />
            </Row>
            <SliderRow
              label="Speaking rate"
              value={s.speechRate}
              min={0.6}
              max={1.6}
              step={0.1}
              format={(v) => `${v.toFixed(1)}×`}
              onChange={(speechRate) => updateSettings({ speechRate })}
            />
            <Row label={`${lang.name} voice`} hint={langVoices.length ? undefined : `This browser has no ${lang.name} voice; server speech is used if configured.`}>
              <Select
                items={voiceItems}
                value={s.voiceByLang[lang.code] ?? "auto"}
                onValueChange={(v) => {
                  const next = { ...s.voiceByLang };
                  if (!v || v === "auto") delete next[lang.code];
                  else next[lang.code] = v as string;
                  updateSettings({ voiceByLang: next });
                }}
              >
                <SelectTrigger className="max-w-48" aria-label={`${lang.name} voice`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {voiceItems.map((v) => (
                    <SelectItem key={v.value} value={v.value}>
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Row>
          </section>

          <section aria-label="Connection">
            <h3 className="pt-4 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Connection</h3>
            <div className="space-y-2 py-3">
              <label htmlFor="inf-url" className="text-sm font-medium">
                Recognition service URL
              </label>
              <Input
                id="inf-url"
                placeholder={process.env.NEXT_PUBLIC_INFERENCE_URL ?? "http://localhost:8000"}
                defaultValue={s.inferenceUrl}
                onBlur={(e) => updateSettings({ inferenceUrl: e.target.value.trim() })}
              />
              <p className="text-xs text-muted-foreground">Leave empty to use the deployment default.</p>
            </div>
            <div className="pt-3">
              <Button variant="ghost" size="sm" onClick={() => updateSettings({ ...DEFAULT_SETTINGS, onboarded: true, outputLang: s.outputLang })}>
                Reset to defaults
              </Button>
            </div>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
