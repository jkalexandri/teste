// Regras de quem marca Comprou / Sem interesse nos leads do SDR (decisão #268).
import { test } from "node:test";
import assert from "node:assert/strict";
import { podeMarcar, linkWhatsapp } from "../lib/sdr-leads-status";

test("membro: só marca lead INTERESSADO que está com ele", () => {
  assert.equal(podeMarcar({ dono: false, meuLead: true, status: "INTERESSADO", resultadoManual: false }, "COMPROU"), true);
  assert.equal(podeMarcar({ dono: false, meuLead: true, status: "INTERESSADO", resultadoManual: false }, "SEM_INTERESSE"), true);
  assert.equal(podeMarcar({ dono: false, meuLead: false, status: "INTERESSADO", resultadoManual: false }, "COMPROU"), false);
  assert.equal(podeMarcar({ dono: false, meuLead: true, status: "EM_CONVERSA", resultadoManual: false }, "COMPROU"), false);
  assert.equal(podeMarcar({ dono: false, meuLead: true, status: "COMPROU", resultadoManual: true }, "DESFAZER"), false);
});

test("dono: marca em qualquer status (menos número inválido) e é o único que desfaz", () => {
  assert.equal(podeMarcar({ dono: true, meuLead: false, status: "EM_CONVERSA", resultadoManual: false }, "COMPROU"), true);
  assert.equal(podeMarcar({ dono: true, meuLead: false, status: "NUMERO_INVALIDO", resultadoManual: false }, "COMPROU"), false);
  assert.equal(podeMarcar({ dono: true, meuLead: false, status: "COMPROU", resultadoManual: true }, "COMPROU"), false);
  assert.equal(podeMarcar({ dono: true, meuLead: false, status: "COMPROU", resultadoManual: true }, "DESFAZER"), true);
  assert.equal(podeMarcar({ dono: true, meuLead: false, status: "SEM_INTERESSE", resultadoManual: false }, "DESFAZER"), false, "sem interesse marcado pela IA/cliente não se desfaz");
});

test("link do WhatsApp acrescenta o 55", () => {
  assert.equal(linkWhatsapp("11999998888"), "https://wa.me/5511999998888");
  assert.equal(linkWhatsapp("5511999998888"), "https://wa.me/5511999998888");
});
