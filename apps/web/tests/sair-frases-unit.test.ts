// Módulo 5 (A2): pedido de saída por palavra solta ou frase clara e curta.
// Uso: npx tsx --test apps/web/tests/sair-frases-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { ehPedidoDeSair } from "@filapro/db/src/envio";

test("palavras soltas continuam valendo", () => {
  for (const t of ["SAIR", "sair", "Parar!", " stop ", "Cancelar.", "remover"]) assert.equal(ehPedidoDeSair(t), true, t);
});
test("frases claras e curtas pedem para sair", () => {
  for (const t of ["Não quero mais receber", "nao quero receber mensagens", "Pare de me mandar mensagem", "para de me enviar isso", "Não me envie mais", "me tire da lista", "Me remova dessa lista por favor", "quero sair da lista", "descadastrar", "Não quero ser incomodado"]) assert.equal(ehPedidoDeSair(t), true, t);
});
test("recusas e conversas normais NÃO pedem para sair", () => {
  for (const t of ["não quero agora, me chama amanhã", "Não tenho interesse", "não quero", "Quero saber o preço", "pode me mandar mais detalhes?", "bom dia", "não quero mais esse modelo, quero o outro que vocês têm em azul e preto", "", "   "]) assert.equal(ehPedidoDeSair(t), false, t);
});
test("mensagem longa que só cita a frase não conta", () => {
  assert.equal(ehPedidoDeSair("olha eu não quero mais receber cotação desse produto mas quero saber do outro produto da lista de vocês"), false);
});
