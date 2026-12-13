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
  assert.deepEqual(numerosDaCampanha([], "u1", todas), ["+55 11 9.3284-9999"]);
});
test("rodízio: lista cada número escolhido", () => {
  assert.deepEqual(numerosDaCampanha(["u1", "s2"], "u1", todas), ["+55 11 9.3284-9999", "+55 11 9.8888-7777"]);
});
test("número sem leitura ou sem registro: mostra o nome", () => {
  assert.deepEqual(numerosDaCampanha(["s3", "x9"], "u1", todas), ["WhatsApp", "WhatsApp"]);
  assert.deepEqual(numerosDaCampanha([], "u9", []), ["WhatsApp principal"]);
});
test("todos os números da campanha (até 10) e formato fora do padrão brasileiro", () => {
  const muitas = ["a", "b", "c", "d", "e"].map((id, i) => ({ id, apelido: "", numero: `551190000000${i}` }));
  assert.equal(numerosDaCampanha(["a", "b", "c", "d", "e"], "u1", muitas).length, 5);
  assert.deepEqual(numerosDaCampanha(["z"], "u1", [{ id: "z", apelido: "", numero: "14155550123" }]), ["+14155550123"]);
});
