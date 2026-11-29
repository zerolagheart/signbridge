import "server-only";

import Anthropic from "@anthropic-ai/sdk";

/**
 * Optional language-model provider (Anthropic Messages API) used for sentence
 * reconstruction and translation. Enabled only when both LLM_API_KEY and
 * LLM_MODEL are set; otherwise the app uses its rule-based and other providers.
 */

let client: Anthropic | null = null;
let warned = false;

export const LLM_MODEL = process.env.LLM_MODEL ?? "";

export function llmConfigured(): boolean {
  const configured = Boolean(process.env.LLM_API_KEY && LLM_MODEL);
  if (!configured && process.env.LLM_API_KEY && !warned) {
    warned = true;
    console.warn("[llm] LLM_API_KEY is set but LLM_MODEL is empty; the language-model provider stays disabled.");
  }
  return configured;
}

export function getLlm(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: process.env.LLM_API_KEY, timeout: 20_000, maxRetries: 1 });
  return client;
}

/** Server-side refusal fallback: the API retries a declined request on a suitable model. */
export const FALLBACK_OPTIONS = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default" as const,
};

export { Anthropic as LlmSdk };
