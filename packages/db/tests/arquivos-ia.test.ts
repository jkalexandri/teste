// Regras do envio de arquivos pela IA (decisão #250)
import test from "node:test";
import assert from "node:assert/strict";
import { podeEnviarArquivo, tipoAceitoPelaIA, MAX_ARQUIVOS_DIA, MIN_MENSAGENS_LEAD } from "../src/arquivos-ia";

const base = { mensagensDoLead: 5, qualificacao: "MORNO", status: "EM_CONVERSA", enviadosHoje: 0, pedidoDoLead: false };

test("lead qualificado com mensagens suficientes: pode", () => {
  assert.equal(podeEnviarArquivo(base).pode, true);
  assert.equal(podeEnviarArquivo({ ...base, qualificacao: "QUENTE" }).pode, true);
  assert.equal(podeEnviarArquivo({ ...base, qualificacao: "FRIO", status: "QUALIFICADO" }).pode, true);
});
test("menos mensagens que o mínimo: não pode, mesmo quente", () => {
  const r = podeEnviarArquivo({ ...base, mensagensDoLead: MIN_MENSAGENS_LEAD - 1, qualificacao: "QUENTE" });
  assert.equal(r.pode, false);
  assert.match(r.motivo, /mensagem/);
});
test("sem qualificação (Frio/vazio) e sem qualificado: não pode", () => {
  assert.equal(podeEnviarArquivo({ ...base, qualificacao: "FRIO" }).pode, false);
  assert.equal(podeEnviarArquivo({ ...base, qualificacao: null }).pode, false);
});
test("pedido do lead libera mesmo com poucas mensagens e sem qualificação", () => {
  assert.equal(podeEnviarArquivo({ ...base, mensagensDoLead: 1, qualificacao: null, pedidoDoLead: true }).pode, true);
});
test("limite do dia vale até com pedido do lead", () => {
  assert.equal(podeEnviarArquivo({ ...base, enviadosHoje: MAX_ARQUIVOS_DIA }).pode, false);
  assert.equal(podeEnviarArquivo({ ...base, enviadosHoje: MAX_ARQUIVOS_DIA, pedidoDoLead: true }).pode, false);
  assert.equal(podeEnviarArquivo({ ...base, enviadosHoje: MAX_ARQUIVOS_DIA - 1 }).pode, true);
});
test("tipos: imagem, PDF e vídeo sim; áudio e outros não", () => {
  for (const t of ["image/jpeg", "image/png", "application/pdf", "video/mp4"]) assert.equal(tipoAceitoPelaIA(t), true, t);
  for (const t of ["audio/mpeg", "text/plain", "application/zip"]) assert.equal(tipoAceitoPelaIA(t), false, t);
});
