import assert from "node:assert/strict";
import { test } from "node:test";

import { appendToken, glossLine, undoLast, type Gloss } from "./gloss.ts";

const tok = (kind: "sign" | "letter", value: string, confidence = 0.9) => ({
  kind,
  value,
  confidence,
  alternatives: [],
  nonManual: { browsRaised: null },
});

test("consecutive letters merge into a fingerspelled word", () => {
  let g: Gloss[] = [];
  for (const t of [tok("sign", "MY"), tok("sign", "NAME"), tok("letter", "A"), tok("letter", "M", 0.7), tok("letter", "Y")]) {
    g = appendToken(g, t);
  }
  assert.equal(glossLine(g), "MY NAME fs-AMY");
  assert.equal(g[2].confidence, 0.7);
});

test("a sign between letters starts a new word", () => {
  let g: Gloss[] = [];
  for (const t of [tok("letter", "A"), tok("sign", "AND"), tok("letter", "B")]) g = appendToken(g, t);
  assert.equal(glossLine(g), "fs-A AND fs-B");
});

test("undo removes the last letter, then the last word", () => {
  let g: Gloss[] = [];
  for (const t of [tok("sign", "HELLO"), tok("letter", "J"), tok("letter", "O")]) g = appendToken(g, t);
  g = undoLast(g);
  assert.equal(glossLine(g), "HELLO fs-J");
  g = undoLast(undoLast(g));
  assert.equal(glossLine(g), "");
});
