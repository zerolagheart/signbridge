import type { ComposeGloss, ComposeResult } from "./types";

/**
 * Deterministic gloss → English fallback, used when no LLM is configured.
 * It handles the most common ASL ↔ English differences and nothing more;
 * results are labelled as approximate in the UI.
 */

const LEXICON: Record<string, string> = {
  ME: "I", I: "I", "IX-1": "I", "IX-ME": "I", MINE: "mine",
  YOU: "you", "IX-2": "you", "IX-YOU": "you",
  "IX-3": "they", HE: "he", SHE: "she", THEY: "they", WE: "we", US: "us",
  MY: "my", "POSS-1": "my", YOUR: "your", "POSS-2": "your", HIS: "his", HER: "her", OUR: "our", THEIR: "their",
  "THANK-YOU": "thank you", THANKYOU: "thank you", "NICE-MEET-YOU": "nice to meet you",
  "SEE-YOU-LATER": "see you later", "GOOD-MORNING": "good morning", "GOOD-NIGHT": "good night",
  FINISH: "already", "NOT-YET": "not yet", WANT: "want", NOT: "not", "DON'T": "don't",
  YES: "yes", NO: "no", PLEASE: "please", SORRY: "sorry", HELLO: "hello", HI: "hi", BYE: "bye",
};

const WH = new Set(["WHAT", "WHERE", "WHO", "WHY", "WHEN", "HOW", "WHICH", "HOW-MANY", "HOW-MUCH"]);
const QUESTION_MARKERS = new Set(["QUESTION", "QM", "Q"]);
const DETERMINERS = new Set(["your", "my", "his", "her", "their", "our", "the", "this", "that"]);
const ADJECTIVES = new Set([
  "happy", "sad", "tired", "hungry", "thirsty", "fine", "good", "bad", "sick", "ready", "sorry", "deaf",
  "hearing", "busy", "late", "early", "cold", "hot", "excited", "angry", "scared", "bored", "here", "home",
]);
const BE: Record<string, string> = { I: "am", you: "are", we: "are", they: "are", he: "is", she: "is" };

function word(g: ComposeGloss): string {
  if (g.kind === "fingerspell") {
    // fingerspelled words are usually names or loan words: Title-case them
    return g.text.charAt(0).toUpperCase() + g.text.slice(1).toLowerCase();
  }
  const key = g.text.toUpperCase();
  if (LEXICON[key]) return LEXICON[key];
  return key.toLowerCase().replace(/[-_]+/g, " ");
}

export function composeWithRules(glosses: ComposeGloss[]): ComposeResult {
  const content = glosses.filter((g) => !QUESTION_MARKERS.has(g.text.toUpperCase()));
  const explicitQuestion = content.length !== glosses.length;
  const words = content.map(word);
  const upper = content.map((g) => (g.kind === "sign" ? g.text.toUpperCase() : ""));

  // ASL places WH-words at the end ("YOUR NAME WHAT"); English fronts them.
  const whIdx = upper.findIndex((u) => WH.has(u));
  const hasWh = whIdx >= 0;
  if (hasWh && whIdx > 0) {
    const [wh] = words.splice(whIdx, 1);
    words.unshift(wh.replace(/ /g, " "));
  }

  // minimal copula insertion: "what your name" → "what is your name", "I happy" → "I am happy"
  if (hasWh && words.length > 1 && DETERMINERS.has(words[1])) {
    words.splice(1, 0, "is");
  } else if (words.length >= 2 && BE[words[0]] && ADJECTIVES.has(words[1])) {
    words.splice(1, 0, BE[words[0]]);
  } else if (
    words.length === 3 &&
    DETERMINERS.has(words[0]) &&
    content[1].kind === "sign" &&
    content[2].kind === "fingerspell"
  ) {
    // "MY NAME fs-AMY" -> "my name is Amy"
    words.splice(2, 0, "is");
  }

  const raised = content.filter((g) => g.browsRaised).length;
  const yesNoQuestion = content.length > 0 && raised / content.length >= 0.5;
  const isQuestion = hasWh || explicitQuestion || yesNoQuestion;

  let sentence = words.join(" ").replace(/\s+/g, " ").trim();
  if (!sentence) sentence = "…";
  sentence = sentence.charAt(0).toUpperCase() + sentence.slice(1);
  sentence += isQuestion ? "?" : ".";

  const low = glosses.some((g) => (g.confidence ?? 1) < 0.6);
  return {
    sentence,
    certainty: low ? "low" : "medium",
    provider: "rules",
    note: "Rule-based reconstruction (no language model configured) — grammar is approximate.",
  };
}
