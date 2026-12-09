// Testes da decisão #254: o sistema decide se a IA pode usar o nome do lead hoje.
// Uso: cd packages/db && ../../apps/worker/node_modules/.bin/tsx --test tests/nome-lead.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { decidirNome, inicioDoDiaBrasilia, jaUsouONome, lerUsoNome, primeiroNome } from "../src/nome-lead";

test("primeiro nome", () => {
  assert.equal(primeiroNome("Maria Souza"), "Maria");
  assert.equal(primeiroNome("  João  "), "João");
  assert.equal(primeiroNome("11999990000"), "");
  assert.equal(primeiroNome(""), "");
});

test("detecta o nome (sem acento, maiúscula ou pontuação) só como palavra inteira", () => {
  assert.ok(jaUsouONome("João Silva", ["Oi, joao! Tudo bem?"]));
  assert.ok(jaUsouONome("Ana", ["Claro, Ana."]));
  assert.ok(!jaUsouONome("Ana", ["Banana é boa", "Mariana, tudo bem?"]));
  assert.ok(!jaUsouONome("Ana", []));
});

test("1 vez por dia: usou hoje → nome some e a linha avisa; não usou → nome vai", () => {
  const usou = decidirNome({ uso: "DIA", nome: "Maria Souza", textosDaIAHoje: ["Olá, Maria!"] });
  assert.equal(usou.nomeLead, ""); assert.match(usou.aviso, /JÁ usou/);
  const nao = decidirNome({ uso: "DIA", nome: "Maria Souza", textosDaIAHoje: ["Olá! Tudo bem?"] });
  assert.equal(nao.nomeLead, "Maria Souza"); assert.match(nao.aviso, /NÃO usou/);
  const vazio = decidirNome({ uso: "DIA", nome: "Maria", textosDaIAHoje: [] });
  assert.equal(vazio.nomeLead, "Maria");
});

test("sempre e nunca", () => {
  assert.deepEqual(decidirNome({ uso: "SEMPRE", nome: "Maria", textosDaIAHoje: ["Maria"] }), { nomeLead: "Maria", aviso: "" });
  assert.equal(decidirNome({ uso: "NUNCA", nome: "Maria", textosDaIAHoje: [] }).nomeLead, "");
});

test("o dia vira à meia-noite de Brasília (03:00 UTC)", () => {
  assert.equal(inicioDoDiaBrasilia(new Date("2026-12-03T02:59:00Z")).toISOString(), "2026-12-02T03:00:00.000Z");
  assert.equal(inicioDoDiaBrasilia(new Date("2026-12-03T03:00:00Z")).toISOString(), "2026-12-03T03:00:00.000Z");
  assert.equal(inicioDoDiaBrasilia(new Date("2026-12-03T20:00:00Z")).toISOString(), "2026-12-03T03:00:00.000Z");
});

test("valor inválido volta ao padrão", () => {
  assert.equal(lerUsoNome("XYZ"), "DIA"); assert.equal(lerUsoNome("NUNCA"), "NUNCA"); assert.equal(lerUsoNome(undefined), "DIA");
});

test("sufixo ' - Tel N' (importação de planilha) nunca chega ao disparo nem à IA (decisão #369)", () => {
  assert.equal(primeiroNome("Jackson - Tel 2"), "Jackson");
  assert.equal(primeiroNome("Maria Souza - Tel 3"), "Maria");
  assert.equal(decidirNome({ uso: "SEMPRE", nome: "Jackson - Tel 2", textosDaIAHoje: [] }).nomeLead, "Jackson");
});
