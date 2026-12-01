// Testes das regras puras da Camada 1 — versões da mensagem (decisão #232).
// Uso: npx tsx --test apps/web/tests/versoes-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_VERSOES, candidatos, escolherSemRepetir, lerVersoes, minimoVersoes, type Versao } from "@filapro/db/src/versoes";

const v = (texto: string, origem: "ia" | "manual" = "ia"): Versao => ({ texto, estrutura: "DIRETO", origem });

test("lerVersoes: aceita só versões válidas e nunca quebra", () => {
  assert.deepEqual(lerVersoes(null), []);
  assert.deepEqual(lerVersoes("texto"), []);
  assert.deepEqual(lerVersoes([1, null, "x", { texto: "  " }, { texto: 5 }]), []);
  const r = lerVersoes([{ texto: "A", estrutura: "PERGUNTA", origem: "ia" }, { texto: "B", estrutura: "INVENTADA", origem: "qualquer" }]);
  assert.deepEqual(r, [{ texto: "A", estrutura: "PERGUNTA", origem: "ia" }, { texto: "B", estrutura: "DIRETO", origem: "manual" }]);
});

test("lerVersoes: limita a 30 versões e 4.000 letras cada", () => {
  const muitas = Array.from({ length: 50 }, (_, i) => ({ texto: `v${i}` }));
  assert.equal(lerVersoes(muitas).length, MAX_VERSOES);
  assert.equal(lerVersoes([{ texto: "x".repeat(9000) }])[0]!.texto.length, 4000);
});

test("candidatos: ligada = principal + versões (sem vazios); desligada = só a principal", () => {
  const vs = [v("V1"), v("V2")];
  assert.deepEqual(candidatos("Principal", vs, true), [{ texto: "Principal", indice: 0 }, { texto: "V1", indice: 1 }, { texto: "V2", indice: 2 }]);
  assert.deepEqual(candidatos("Principal", vs, false), [{ texto: "Principal", indice: 0 }]);
  // principal vazia: a primeira versão existente vale (e o índice continua o da lista)
  assert.deepEqual(candidatos("  ", vs, false), [{ texto: "V1", indice: 1 }]);
  assert.deepEqual(candidatos("", [], true), []);
});

test("escolherSemRepetir: nunca devolve o último usado quando há outro texto", () => {
  const pool = candidatos("P", [v("A"), v("B"), v("C")], true); // índices 0..3
  for (let ultimo = 0; ultimo <= 3; ultimo++) {
    for (let s = 0; s <= 1; s += 0.05) {
      assert.notEqual(escolherSemRepetir(pool, ultimo, s)!.indice, ultimo, `ultimo=${ultimo} sorteio=${s}`);
    }
  }
});

test("escolherSemRepetir: o sorteio percorre todas as opções e aceita 0 e 1", () => {
  const pool = candidatos("P", [v("A"), v("B")], true);
  const vistos = new Set([0, 0.34, 0.67, 0.999, 1].map((s) => escolherSemRepetir(pool, null, s)!.indice));
  assert.deepEqual([...vistos].sort(), [0, 1, 2]);
  assert.equal(escolherSemRepetir(pool, null, NaN)!.indice, 0);
});

test("escolherSemRepetir: com um texto só usa esse; sem texto devolve null", () => {
  assert.equal(escolherSemRepetir(candidatos("Só eu", [], true), 0, 0.5)!.indice, 0);
  assert.equal(escolherSemRepetir([], null, 0.5), null);
});

test("escolherSemRepetir: em 1.000 envios seguidos nunca repete a anterior e usa todas", () => {
  const pool = candidatos("P", Array.from({ length: 9 }, (_, i) => v(`V${i}`)), true);
  let ultimo: number | null = null; const usos = new Map<number, number>();
  for (let i = 0; i < 1000; i++) {
    const c: { indice: number } = escolherSemRepetir(pool, ultimo, Math.random())!;
    assert.notEqual(c.indice, ultimo);
    usos.set(c.indice, (usos.get(c.indice) ?? 0) + 1); ultimo = c.indice;
  }
  assert.equal(usos.size, 10);
  for (const n of usos.values()) assert.ok(n > 50, "distribuição razoável"); // ~100 cada
});

test("minimoVersoes: 1 a cada 65 leads, mínimo 3, máximo 12 (500 leads → 8)", () => {
  assert.equal(minimoVersoes(0), 3);
  assert.equal(minimoVersoes(100), 3);
  assert.equal(minimoVersoes(500), 8);
  assert.equal(minimoVersoes(65 * 5 + 1), 6);
  assert.equal(minimoVersoes(5000), 12);
});
