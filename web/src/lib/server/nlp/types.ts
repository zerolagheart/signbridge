import { z } from "zod";

export const ComposeGlossSchema = z.object({
  kind: z.enum(["sign", "fingerspell"]),
  text: z.string().min(1).max(60),
  confidence: z.number().min(0).max(1).optional(),
  alternatives: z.array(z.object({ label: z.string().max(60), confidence: z.number() })).max(5).optional(),
  browsRaised: z.boolean().nullable().optional(),
});

export const ComposeRequestSchema = z.object({
  glosses: z.array(ComposeGlossSchema).min(1).max(80),
  /** Previous English sentences in this conversation, for pronoun / topic continuity. */
  context: z.array(z.string().max(500)).max(5).optional(),
});

export type ComposeGloss = z.infer<typeof ComposeGlossSchema>;
export type ComposeRequest = z.infer<typeof ComposeRequestSchema>;

export interface ComposeResult {
  sentence: string;
  /** The model's own judgement of how faithful the sentence is to the glosses. */
  certainty: "high" | "medium" | "low";
  provider: "llm" | "rules";
  note?: string;
}
