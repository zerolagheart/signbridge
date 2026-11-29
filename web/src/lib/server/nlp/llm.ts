import "server-only";

import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

import { FALLBACK_OPTIONS, LLM_MODEL, getLlm } from "../llm";
import type { ComposeGloss, ComposeResult } from "./types";

const SYSTEM = `You convert American Sign Language (ASL) gloss sequences, produced by a sign recognition model, into one natural English sentence.

How to read the input:
- Each gloss is an ASL sign written in capitals (e.g. YOUR NAME WHAT). Hyphenated glosses are a single sign (THANK-YOU).
- fs-WORD is a fingerspelled word, usually a name, place or loan word.
- [brows raised] after a gloss is a non-manual marker that often signals a yes/no question.
- (conf 0.42; alt: X, Y) marks a sign the recogniser was unsure about, with its alternatives.

How to write the sentence:
- Apply ASL grammar knowledge: topic-comment order, WH-words placed at the end, omitted copulas and articles, time signs at the start setting tense, repetition or modifiers for plurality/aspect, pronoun pointing (IX).
- Stay faithful. Never add facts, names, feelings or details that the glosses do not support. If the glosses are too sparse or contradictory to form a sentence, write the most literal readable rendering and set certainty to "low".
- If a low-confidence sign makes the sentence implausible and one of its alternatives fits clearly better, you may use the alternative, and say so in the note.
- Previous sentences, if given, are context for pronouns and topic only; do not repeat them.
- Output English only, as one sentence (or two very short ones), with normal punctuation.`;

const Output = z.object({
  sentence: z.string(),
  certainty: z.enum(["high", "medium", "low"]),
  note: z.string().describe("Empty, or one short sentence about any ambiguity or substituted alternative."),
});

function render(g: ComposeGloss): string {
  let s = g.kind === "fingerspell" ? `fs-${g.text}` : g.text;
  if (g.browsRaised) s += " [brows raised]";
  if (g.confidence !== undefined && g.confidence < 0.7) {
    const alts = (g.alternatives ?? []).filter((a) => a.label !== g.text).slice(0, 2).map((a) => a.label);
    s += ` (conf ${g.confidence.toFixed(2)}${alts.length ? `; alt: ${alts.join(", ")}` : ""})`;
  }
  return s;
}

export async function composeWithLanguageModel(glosses: ComposeGloss[], context: string[] = []): Promise<ComposeResult | null> {
  const prompt = [
    context.length ? `Previous sentences:\n${context.map((c) => `- ${c}`).join("\n")}\n` : "",
    `Glosses:\n${glosses.map(render).join(" ")}`,
  ].join("\n");

  const response = await getLlm().beta.messages.parse({
    model: LLM_MODEL,
    max_tokens: 2048,
    system: SYSTEM,
    messages: [{ role: "user", content: prompt }],
    output_config: { effort: "low", format: betaZodOutputFormat(Output) },
    ...FALLBACK_OPTIONS,
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) return null;
  const out = response.parsed_output;
  return {
    sentence: out.sentence.trim(),
    certainty: out.certainty,
    provider: "llm",
    note: out.note?.trim() || undefined,
  };
}
