// Testes do item A1 do Módulo 3: eventos de cobrança não paga e texto do e-mail ao cliente.
// Uso: npx tsx --test apps/web/tests/cobranca-recusada-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENTOS_COBRANCA_RECUSADA, emailCobrancaRecusada, motivoDaRecusa } from "../lib/cobranca-recusada";

test("três eventos de cobrança não paga e cada um com seu motivo", () => {
  assert.equal(EVENTOS_COBRANCA_RECUSADA.length, 3);
  assert.equal(motivoDaRecusa("PAYMENT_CREDIT_CARD_CAPTURE_REFUSED"), "cartão recusado");
  assert.equal(motivoDaRecusa("PAYMENT_REPROVED_BY_RISK_ANALYSIS"), "reprovada na análise de risco");
  assert.equal(motivoDaRecusa("PAYMENT_OVERDUE"), "cobrança em atraso");
});

test("e-mail traz valor, vencimento e link de renovação", () => {
  const m = emailCobrancaRecusada({ nome: "Ana", empresa: "Loja", valor: "R$ 99,90", vencimento: "10/12/2026", link: "https://x/renovar/abc" });
  for (const t of [m.texto, m.html]) {
    assert.match(t, /R\$ 99,90/); assert.match(t, /10\/12\/2026/); assert.match(t, /https:\/\/x\/renovar\/abc/);
  }
  assert.match(m.assunto, /cobrar seu cartão/);
});
