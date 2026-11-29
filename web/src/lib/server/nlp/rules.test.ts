import assert from "node:assert/strict";
import { test } from "node:test";

import { composeWithRules } from "./rules.ts";

const s = (text: string, browsRaised: boolean | null = null) => ({ kind: "sign" as const, text, browsRaised });
const fs = (text: string) => ({ kind: "fingerspell" as const, text });

test("WH-word moves to the front and gets a copula", () => {
  assert.equal(composeWithRules([s("YOUR"), s("NAME"), s("WHAT")]).sentence, "What is your name?");
});

test("pronoun mapping and fingerspelled names", () => {
  assert.equal(composeWithRules([s("MY"), s("NAME"), fs("AMY")]).sentence, "My name is Amy.");
});

test("adjective predicate gets a copula", () => {
  assert.equal(composeWithRules([s("ME"), s("HAPPY")]).sentence, "I am happy.");
});

test("raised brows mark a yes/no question", () => {
  assert.equal(composeWithRules([s("YOU", true), s("DEAF", true)]).sentence, "You are deaf?");
});

test("multi-word glosses", () => {
  assert.equal(composeWithRules([s("THANK-YOU")]).sentence, "Thank you.");
});
