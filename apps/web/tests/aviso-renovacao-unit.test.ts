// Aviso de renovação (Módulo 3, M4 — decisão #277): não afirma mais que o pagamento é só por PIX.
import { test } from "node:test";
import assert from "node:assert/strict";
import { montarAvisoRenovacao } from "../lib/aviso-renovacao";

test("aviso de renovação traz o link e não diz que o pagamento é por PIX", () => {
  const { texto, html } = montarAvisoRenovacao({ nome: "Ana", empresa: "Clínica X", pacote: "Individual", quando: "vence em 3 dias (07/12/2026)", link: "https://filaproleads.com.br/renovar/abc" });
  for (const t of [texto, html]) {
    assert.match(t, /https:\/\/filaproleads\.com\.br\/renovar\/abc/);
    assert.match(t, /vence em 3 dias/);
    assert.doesNotMatch(t, /por PIX/);
    assert.match(t, /forma de pagamento/);
  }
});
