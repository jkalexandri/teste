// "Digitando…" sem número fixo (decisão #362): proporcional ao texto, com variação e teto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tempoDigitando } from "../src/digitacao.js";

test("texto curto digita menos que texto longo", () => {
  assert.ok(tempoDigitando("Oi!", 0.5) < tempoDigitando("x".repeat(150), 0.5));
});
test("tem variação: o mesmo texto não dá sempre o mesmo tempo", () => {
  const t = "Você procura algo para morar ou investir?";
  assert.ok(tempoDigitando(t, 0) < tempoDigitando(t, 1));
});
test("respeita o mínimo e o teto", () => {
  assert.ok(tempoDigitando("", 0) >= 1200);
  assert.equal(tempoDigitando("x".repeat(5000), 1), 9000);
  assert.equal(tempoDigitando("x".repeat(5000), 1, 8000), 8000);
});
