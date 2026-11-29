"use client";

import type { Gloss } from "./recognition/gloss";
import { INFERENCE_URL, type HealthResponse } from "./recognition/protocol";

export interface ComposeResponse {
  sentence: string;
  certainty: "high" | "medium" | "low";
  provider: "llm" | "rules";
  note?: string;
}

export interface TranslateResponse {
  text: string;
  provider: string;
}

export interface AppConfig {
  compose: "llm" | "rules";
  translation: "llm" | "google" | "libretranslate" | "mymemory" | "none";
  serverTts: boolean;
}

async function post<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

export function composeSentence(glosses: Gloss[], context: string[] = [], signal?: AbortSignal) {
  return post<ComposeResponse>(
    "/api/compose",
    {
      glosses: glosses.map(({ kind, text, confidence, alternatives, browsRaised }) => ({
        kind,
        text,
        confidence,
        alternatives,
        browsRaised,
      })),
      context: context.slice(-3),
    },
    signal,
  );
}

export function translateText(text: string, target: string, source = "en", signal?: AbortSignal) {
  return post<TranslateResponse>("/api/translate", { text, target, source }, signal);
}

export async function fetchAppConfig(): Promise<AppConfig> {
  const res = await fetch("/api/config");
  return res.json();
}

// ------------------------------------------------------------------ inference service (Studio)

export function inferenceBase(override?: string) {
  return (override || INFERENCE_URL).replace(/\/$/, "");
}

async function inference<T>(path: string, init: RequestInit & { base?: string; token?: string } = {}): Promise<T> {
  const { base, token, ...rest } = init;
  const res = await fetch(inferenceBase(base) + path, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...rest.headers,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { detail?: string }).detail ?? `Service error (${res.status})`);
  return data as T;
}

export const service = {
  health: (base?: string) => inference<HealthResponse>("/health", { base }),
  sampleStats: (base?: string, token?: string) =>
    inference<{ static: Record<string, number>; sequence: Record<string, number> }>("/samples", { base, token }),
  addSample: (body: unknown, base?: string, token?: string) =>
    inference<{ id: string; frames: number; hand_frames: number; label: string }>("/samples", {
      method: "POST",
      body: JSON.stringify(body),
      base,
      token,
    }),
  deleteLabel: (kind: string, label: string, base?: string, token?: string) =>
    inference<{ deleted: number }>(`/samples/${kind}/${encodeURIComponent(label)}`, { method: "DELETE", base, token }),
  train: (body: { kind: string; epochs?: number; arch?: string }, base?: string, token?: string) =>
    inference<TrainStatus>("/train", { method: "POST", body: JSON.stringify(body), base, token }),
  trainStatus: (base?: string, token?: string) => inference<TrainStatus>("/train", { base, token }),
};

export interface TrainStatus {
  state: "idle" | "running" | "done" | "error";
  kind: string | null;
  epoch: number;
  epochs: number;
  train_loss: number | null;
  val_accuracy: number | null;
  message: string | null;
  result: {
    labels: string[];
    val_accuracy: number | null;
    num_samples: number;
    per_class_val_accuracy: Record<string, number>;
    skipped_labels: Record<string, number>;
  } | null;
}
