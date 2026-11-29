/** Messages exchanged with the inference service over /ws/recognize. */

export type RecognitionMode = "auto" | "spelling" | "signs";

export interface Candidate {
  label: string;
  confidence: number;
}

export interface ModelInfo {
  loaded: boolean;
  labels?: string[];
  has_none_class?: boolean;
  arch?: string;
  trained_at?: string;
  num_samples?: number;
  val_accuracy?: number | null;
  val_top5?: number | null;
  source?: string;
  error?: string;
}

export interface ModelsStatus {
  static: ModelInfo;
  sequence: ModelInfo;
}

export interface ReadyMsg {
  type: "ready";
  spec_version: number;
  models: ModelsStatus;
}

export interface LiveMsg {
  type: "live";
  t: number;
  hands: boolean;
  motion: number;
  path: "spelling" | "signs" | null;
  top: Candidate[];
}

export interface TokenMsg {
  type: "token";
  t: number;
  kind: "sign" | "letter";
  value: string;
  confidence: number;
  alternatives: Candidate[];
  nonManual: { browsRaised: boolean | null };
}

export interface UnclearMsg {
  type: "unclear";
  t: number;
  kind: "sign" | "letter";
  candidates: Candidate[];
}

export interface PauseMsg {
  type: "pause";
  t: number;
}

export interface ErrorMsg {
  type: "error";
  message: string;
}

export interface ConfigMsg {
  type: "config";
  mode: RecognitionMode;
  threshold: number;
  pauseMs: number;
}

export type ServerMsg = ReadyMsg | LiveMsg | TokenMsg | UnclearMsg | PauseMsg | ErrorMsg | ConfigMsg | { type: "pong" };

export interface HealthResponse {
  status: string;
  spec_version: number;
  models: ModelsStatus;
  training_enabled: boolean;
  training_requires_token: boolean;
}

export const INFERENCE_URL = (process.env.NEXT_PUBLIC_INFERENCE_URL ?? "http://localhost:8000").replace(/\/$/, "");

export function wsUrl(base = INFERENCE_URL): string {
  return base.replace(/^http/, "ws") + "/ws/recognize";
}

export function anyModelLoaded(models: ModelsStatus | null | undefined): boolean {
  return Boolean(models?.static.loaded || models?.sequence.loaded);
}
