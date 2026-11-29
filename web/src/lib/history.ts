"use client";

import { createLocalStore } from "./store";

export interface HistoryEntry {
  id: string;
  createdAt: number;
  /** "signed": ASL → text; "spoken": speech → text (hearing participant). */
  direction: "signed" | "spoken";
  inputMethod?: "voice" | "typed";
  glosses?: string;
  source: string; // English (or spoken-language) text
  sourceLang: string;
  translation?: string;
  targetLang?: string;
  provider?: { compose?: string; translation?: string };
  confidence?: number | null;
  certainty?: "high" | "medium" | "low";
}

const MAX_ENTRIES = 500;

export const historyStore = createLocalStore<HistoryEntry[]>("signbridge.history.v1", [], (raw) =>
  Array.isArray(raw) ? (raw as HistoryEntry[]) : [],
);
export const useHistory = historyStore.useStore;

export function addHistory(entry: Omit<HistoryEntry, "id" | "createdAt">): HistoryEntry {
  const full: HistoryEntry = { ...entry, id: crypto.randomUUID(), createdAt: Date.now() };
  historyStore.set((h) => [full, ...h].slice(0, MAX_ENTRIES));
  return full;
}

export function updateHistory(id: string, patch: Partial<HistoryEntry>) {
  historyStore.set((h) => h.map((e) => (e.id === id ? { ...e, ...patch } : e)));
}

export function removeHistory(id: string) {
  historyStore.set((h) => h.filter((e) => e.id !== id));
}

export function clearHistory() {
  historyStore.set([]);
}

export function exportHistory(entries: HistoryEntry[]) {
  const blob = new Blob([JSON.stringify(entries, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `signbridge-history-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
