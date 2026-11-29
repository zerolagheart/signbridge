import "server-only";

import { LlmSdk, llmConfigured } from "../llm";
import { composeWithLanguageModel } from "./llm";
import { composeWithRules } from "./rules";
import type { ComposeRequest, ComposeResult } from "./types";

export type ComposeProvider = "llm" | "rules";

export function composeProvider(): ComposeProvider {
  const explicit = process.env.COMPOSE_PROVIDER;
  if (explicit === "rules") return "rules";
  return llmConfigured() ? "llm" : "rules";
}

/** Gloss → sentence. Falls back to rules if the language model is unavailable or declines. */
export async function compose(req: ComposeRequest): Promise<ComposeResult> {
  if (composeProvider() === "llm") {
    try {
      const result = await composeWithLanguageModel(req.glosses, req.context);
      if (result) return result;
    } catch (err) {
      if (err instanceof LlmSdk.AuthenticationError) console.error("[compose] invalid language-model credentials");
      else if (err instanceof LlmSdk.RateLimitError) console.warn("[compose] rate limited; using rules");
      else if (err instanceof LlmSdk.APIError) console.error("[compose] API error", err.status, err.message);
      else console.error("[compose] unexpected error", err);
    }
    const fallback = composeWithRules(req.glosses);
    return { ...fallback, note: "Language model unavailable — used the rule-based fallback." };
  }
  return composeWithRules(req.glosses);
}
