import assert from "node:assert/strict";
import test from "node:test";
import { estimateTokens, formatPack, validateChatBody } from "../lib/validate.js";

test("rejects empty or invalid payloads", () => {
  assert.equal(validateChatBody(null).ok, false);
  assert.equal(validateChatBody([]).ok, false);
  assert.equal(validateChatBody({}).ok, false);
  assert.equal(validateChatBody({ model: "grok-4.7", messages: [] }).ok, false);
});

test("accepts a normal chat turn", () => {
  const result = validateChatBody({
    model: "grok-4.7",
    temperature: 0.4,
    messages: [
      { role: "system", content: "Be brief." },
      { role: "user", content: "Pack this repo." },
    ],
  });
  assert.equal(result.ok, true);
  assert.equal(result.value.model, "grok-4.7");
  assert.equal(result.value.messages.length, 2);
});

test("rejects unknown roles and bad models", () => {
  assert.equal(
    validateChatBody({
      model: "grok 4.7",
      messages: [{ role: "user", content: "hi" }],
    }).ok,
    false,
  );
  assert.equal(
    validateChatBody({
      model: "grok-4.7",
      messages: [{ role: "tool", content: "hi" }],
    }).ok,
    false,
  );
});

test("formats a context pack and estimates tokens", () => {
  const packed = formatPack([
    { path: "README.md", content: "# Hello" },
    { path: "src/index.js", content: "export const n = 1;\n" },
  ]);
  assert.match(packed, /files="2"/);
  assert.match(packed, /path="README.md"/);
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("abcdefgh"), 2);
});
