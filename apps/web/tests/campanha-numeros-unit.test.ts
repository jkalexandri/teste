// Número de WhatsApp usado na campanha (decisão #278). Rodar: cd apps/web && node_modules/.bin/tsx --test tests/campanha-numeros-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { numerosDaCampanha } from "../lib/campanha-numeros";

const todas = [
  { id: "u1", apelido: "Vendas", numero: "5511932849999" },
  { id: "s2", apelido: "", numero: "5511988887777" },
  { id: "s3", apelido: "Reserva", numero: null },
];

test("campanha sem números escolhidos usa o principal", () => {
  assert.deepEqual(numerosDaCampanha([], "u1", todas), ["+55 (11) 93284-9999 (Vendas)"]);
});
test("rodízio: lista cada número escolhido", () => {
  assert.deepEqual(numerosDaCampanha(["u1", "s2"], "u1", todas), ["+55 (11) 93284-9999 (Vendas)", "+55 (11) 98888-7777"]);
});
test("número sem leitura ou sem registro: mostra o nome", () => {
  assert.deepEqual(numerosDaCampanha(["s3", "x9"], "u1", todas), ["WhatsApp — Reserva", "WhatsApp"]);
  assert.deepEqual(numerosDaCampanha([], "u9", []), ["WhatsApp principal"]);
});
