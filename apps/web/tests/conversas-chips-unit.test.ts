// Regras das abas por chip em Conversas IA (decisão #282)
import { test } from "node:test";
import assert from "node:assert/strict";
import { CORES_CHIP, chipDaConversa, filtroDoChip, montarChips } from "../lib/conversas-chips";

const S = (id: string, apelido = "", numero: string | null = null) => ({ id, apelido, numero });

test("Com um só WhatsApp não há abas", () => {
  assert.deepEqual(montarChips("u1", [S("u1")]), []);
  assert.deepEqual(montarChips("u1", []), []);
});

test("O principal vem primeiro, com a 1ª cor; os outros seguem a ordem e têm cores diferentes", () => {
  const c = montarChips("u1", [S("s2", "Vendas", "5511971550412"), S("u1", "", "5511932849999")]);
  assert.equal(c.length, 2);
  assert.equal(c[0]!.id, "u1");
  assert.equal(c[0]!.rotulo, "WhatsApp principal");
  assert.equal(c[0]!.numero, "+55 11 9.3284-9999");
  assert.equal(c[1]!.rotulo, "WhatsApp 2 — Vendas");
  assert.equal(c[0]!.cor, CORES_CHIP[0]);
  assert.notEqual(c[0]!.cor, c[1]!.cor);
});

test("Conversa sem número gravado é do principal", () => {
  assert.equal(chipDaConversa(null, "u1"), "u1");
  assert.equal(chipDaConversa("s2", "u1"), "s2");
});

test("Filtro: vazio = todos; principal pega também as antigas sem número; outro chip só o seu", () => {
  assert.equal(filtroDoChip("", "u1"), null);
  assert.deepEqual(filtroDoChip("u1", "u1"), { OR: [{ sessaoId: null }, { sessaoId: "u1" }] });
  assert.deepEqual(filtroDoChip("s2", "u1"), { sessaoId: "s2" });
});
