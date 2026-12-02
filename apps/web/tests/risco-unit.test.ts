// Testes da Camada 11 (decisão #240): score de risco em pontos e faixas.
// Uso: npx tsx --test apps/web/tests/risco-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularRisco, capacidadeDoDia, nivelDoRisco, type EntradaRisco } from "@filapro/db/src/risco";

const bom: EntradaRisco = { totalLeads: 100, textos: 4, modo: "CONSERVADOR", descadastro: true, usaNome: true, numeros: [{ dias: 60 }], imagens: 0, links: 0 };

test("configuração segura: 0 pontos e nenhum fator", () => {
  const r = calcularRisco(bom);
  assert.equal(r.pontos, 0); assert.equal(r.nivel, "SEGURO"); assert.deepEqual(r.fatores, []);
});

test("faixas: 0 a 40 Seguro, 41 a 70 Médio, 71 a 100 Alto", () => {
  assert.equal(nivelDoRisco(40), "SEGURO"); assert.equal(nivelDoRisco(41), "MEDIO");
  assert.equal(nivelDoRisco(70), "MEDIO"); assert.equal(nivelDoRisco(71), "ALTO"); assert.equal(nivelDoRisco(100), "ALTO");
});

test("poucos textos: pontos proporcionais ao que falta e a dica diz quantas versões criar", () => {
  const r = calcularRisco({ ...bom, totalLeads: 500, textos: 1 }); // recomendado 8
  const f = r.fatores.find((x) => x.id === "textos")!;
  assert.equal(f.pontos, Math.round(30 * (1 - 1 / 8)));
  assert.match(f.dica, /7 versões/);
  assert.equal(calcularRisco({ ...bom, totalLeads: 500, textos: 8 }).fatores.some((x) => x.id === "textos"), false);
});

test("cada fator vale o que foi combinado", () => {
  assert.equal(calcularRisco({ ...bom, totalLeads: 10, textos: 3, numeros: [{ dias: 3 }] }).pontos, 15);
  assert.equal(calcularRisco({ ...bom, descadastro: false }).pontos, 15);
  assert.equal(calcularRisco({ ...bom, modo: "RAPIDO" }).pontos, 10);
  assert.equal(calcularRisco({ ...bom, modo: "EQUILIBRADO" }).pontos, 5);
  assert.equal(calcularRisco({ ...bom, usaNome: false }).pontos, 5);
  assert.equal(calcularRisco({ ...bom, totalLeads: 600, textos: 10, imagens: 1, links: 1 }).fatores.find((f) => f.id === "repeticao")!.pontos, 10);
  assert.equal(calcularRisco({ ...bom, totalLeads: 600, textos: 10, imagens: 2, links: 0 }).fatores.some((f) => f.id === "repeticao"), false);
});

test("capacidade: o número novo limita o dia e leads acima dela somam pontos (até 15)", () => {
  assert.equal(capacidadeDoDia("CONSERVADOR", [{ dias: 60 }]), 200);
  assert.equal(capacidadeDoDia("CONSERVADOR", [{ dias: 1 }]), 20);
  assert.equal(capacidadeDoDia("CONSERVADOR", [{ dias: 60 }, { dias: 60 }]), 400);
  const r = calcularRisco({ ...bom, totalLeads: 400, textos: 7 }); // cap 200: dobro
  assert.equal(r.fatores.find((f) => f.id === "capacidade")!.pontos, 15);
  assert.equal(calcularRisco({ ...bom, totalLeads: 200, textos: 4 }).fatores.some((f) => f.id === "capacidade"), false);
});

test("pior caso soma 98 (com 1 texto) e nunca passa de 100; Alto trava", () => {
  const r = calcularRisco({ totalLeads: 5000, textos: 1, modo: "RAPIDO", descadastro: false, usaNome: false, numeros: [{ dias: 1 }], imagens: 1, links: 1 });
  assert.equal(r.pontos, 98); // 28 (textos: 1 de 12) + 15 + 15 + 15 + 10 + 10 + 5
  assert.ok(r.pontos <= 100); assert.equal(r.nivel, "ALTO");
});
