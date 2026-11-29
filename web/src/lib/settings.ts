"use client";

import type { RecognitionMode } from "./recognition/protocol";
import { createLocalStore } from "./store";

export interface Settings {
  onboarded: boolean;
  outputLang: string;
  speechInputLang: string;
  autoSpeak: boolean;
  speechRate: number;
  voiceByLang: Record<string, string>;
  mode: RecognitionMode;
  threshold: number;
  pauseMs: number;
  autoFinalize: boolean;
  showLandmarks: boolean;
  inferenceUrl: string;
  adminToken: string;
}

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  outputLang: "en",
  speechInputLang: "en",
  autoSpeak: true,
  speechRate: 1,
  voiceByLang: {},
  mode: "auto",
  threshold: 0.6,
  pauseMs: 900,
  autoFinalize: true,
  showLandmarks: true,
  inferenceUrl: "",
  adminToken: "",
};

// During SSR/hydration report "onboarded" so the first-run dialog never flashes for returning users.
const SERVER_SNAPSHOT: Settings = { ...DEFAULT_SETTINGS, onboarded: true };
export const settingsStore = createLocalStore<Settings>("signbridge.settings.v1", DEFAULT_SETTINGS, undefined, SERVER_SNAPSHOT);
export const useSettings = settingsStore.useStore;

export function updateSettings(patch: Partial<Settings>) {
  settingsStore.set((s) => ({ ...s, ...patch }));
}
