import type { Candidate, TokenMsg } from "./protocol";

/** A unit the composer receives: a recognised sign or a fingerspelled word. */
export interface Gloss {
  id: string;
  kind: "sign" | "fingerspell";
  text: string;
  confidence: number; // min confidence of the parts — the weakest link
  alternatives: Candidate[];
  browsRaised: boolean | null;
}

let counter = 0;
const nextId = () => `g${Date.now().toString(36)}${(counter++).toString(36)}`;

/**
 * Append a token to an utterance. Consecutive letters merge into one
 * fingerspelled word (ASL names and rare words are spelled letter by letter).
 */
export function appendToken(glosses: Gloss[], token: Pick<TokenMsg, "kind" | "value" | "confidence" | "alternatives" | "nonManual">): Gloss[] {
  const browsRaised = token.nonManual?.browsRaised ?? null;
  const last = glosses[glosses.length - 1];
  if (token.kind === "letter" && last?.kind === "fingerspell") {
    const merged: Gloss = {
      ...last,
      text: last.text + token.value,
      confidence: Math.min(last.confidence, token.confidence),
      browsRaised: last.browsRaised || browsRaised,
    };
    return [...glosses.slice(0, -1), merged];
  }
  return [
    ...glosses,
    {
      id: nextId(),
      kind: token.kind === "letter" ? "fingerspell" : "sign",
      text: token.value,
      confidence: token.confidence,
      alternatives: token.alternatives ?? [],
      browsRaised,
    },
  ];
}

/** Remove the last unit; for a fingerspelled word only its last letter. */
export function undoLast(glosses: Gloss[]): Gloss[] {
  const last = glosses[glosses.length - 1];
  if (!last) return glosses;
  if (last.kind === "fingerspell" && last.text.length > 1) {
    return [...glosses.slice(0, -1), { ...last, text: last.text.slice(0, -1) }];
  }
  return glosses.slice(0, -1);
}

/** Replace a gloss with one of its alternatives (user correction). */
export function replaceGloss(glosses: Gloss[], id: string, text: string): Gloss[] {
  return glosses.map((g) => (g.id === id ? { ...g, text, confidence: 1 } : g));
}

export function averageConfidence(glosses: Gloss[]): number | null {
  if (!glosses.length) return null;
  return glosses.reduce((s, g) => s + g.confidence, 0) / glosses.length;
}

export function glossLine(glosses: Gloss[]): string {
  return glosses.map((g) => (g.kind === "fingerspell" ? `fs-${g.text}` : g.text)).join(" ");
}
