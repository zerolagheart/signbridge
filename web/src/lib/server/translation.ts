import "server-only";

import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

import { getLanguage } from "../languages";
import { FALLBACK_OPTIONS, LLM_MODEL, LlmSdk, getLlm, llmConfigured } from "./llm";

export type TranslationProvider = "llm" | "google" | "libretranslate" | "mymemory" | "none";

export interface TranslationResult {
  text: string;
  provider: TranslationProvider;
}

export class TranslationUnavailable extends Error {}

/**
 * Provider selection: TRANSLATION_PROVIDER if set, otherwise the first configured
 * of llm → google → libretranslate. "mymemory" (free public API, sends
 * text as a URL parameter to a third party) is used only when chosen explicitly.
 */
export function translationProvider(): TranslationProvider {
  const explicit = process.env.TRANSLATION_PROVIDER as TranslationProvider | undefined;
  if (explicit) return explicit;
  if (llmConfigured()) return "llm";
  if (process.env.GOOGLE_TRANSLATE_API_KEY) return "google";
  if (process.env.LIBRETRANSLATE_URL) return "libretranslate";
  return "none";
}

const TranslationOutput = z.object({ translation: z.string() });

async function viaLlm(text: string, source: string, target: string): Promise<string> {
  const from = getLanguage(source).name;
  const to = getLanguage(target);
  const response = await getLlm().beta.messages.parse({
    model: LLM_MODEL,
    max_tokens: 2048,
    system:
      "You are a professional translator for a sign-language interpreter app. Translate the user's message faithfully and naturally, " +
      "preserving meaning, tone, names and punctuation (questions stay questions). Do not add, explain or omit anything. " +
      "Use the everyday spoken register of the target language and its native script.",
    messages: [{ role: "user", content: `Translate from ${from} to ${to.name} (${to.native}):\n\n${text}` }],
    output_config: { effort: "low", format: betaZodOutputFormat(TranslationOutput) },
    ...FALLBACK_OPTIONS,
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new TranslationUnavailable("The translation model declined this request");
  }
  return response.parsed_output.translation.trim();
}

async function viaGoogle(text: string, source: string, target: string): Promise<string> {
  const res = await fetch("https://translation.googleapis.com/language/translate/v2", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": process.env.GOOGLE_TRANSLATE_API_KEY ?? "" },
    body: JSON.stringify({ q: text, source, target, format: "text" }),
  });
  if (!res.ok) throw new Error(`Google Translate HTTP ${res.status}`);
  const data = (await res.json()) as { data: { translations: { translatedText: string }[] } };
  return data.data.translations[0].translatedText;
}

async function viaLibre(text: string, source: string, target: string): Promise<string> {
  const base = (process.env.LIBRETRANSLATE_URL ?? "").replace(/\/$/, "");
  const res = await fetch(`${base}/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: text, source, target, format: "text", api_key: process.env.LIBRETRANSLATE_API_KEY }),
  });
  if (!res.ok) throw new Error(`LibreTranslate HTTP ${res.status}`);
  return ((await res.json()) as { translatedText: string }).translatedText;
}

async function viaMyMemory(text: string, source: string, target: string): Promise<string> {
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", text);
  url.searchParams.set("langpair", `${source}|${target}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
  const data = (await res.json()) as { responseData: { translatedText: string }; responseStatus: number };
  if (data.responseStatus !== 200) throw new Error(`MyMemory status ${data.responseStatus}`);
  return data.responseData.translatedText;
}

export async function translate(text: string, target: string, source = "en"): Promise<TranslationResult> {
  if (target === source) return { text, provider: "none" };
  const provider = translationProvider();
  try {
    switch (provider) {
      case "llm":
        return { text: await viaLlm(text, source, target), provider };
      case "google":
        return { text: await viaGoogle(text, source, target), provider };
      case "libretranslate":
        return { text: await viaLibre(text, source, target), provider };
      case "mymemory":
        return { text: await viaMyMemory(text, source, target), provider };
      default:
        throw new TranslationUnavailable(
          "No translation provider is configured. Set LLM_API_KEY and LLM_MODEL, GOOGLE_TRANSLATE_API_KEY, or LIBRETRANSLATE_URL.",
        );
    }
  } catch (err) {
    if (err instanceof TranslationUnavailable) throw err;
    if (err instanceof LlmSdk.APIError) console.error("[translate] language-model API error", err.status, err.message);
    else console.error("[translate]", err);
    throw new TranslationUnavailable(`Translation via ${provider} failed. Please try again.`);
  }
}
