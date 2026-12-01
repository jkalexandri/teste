// Alerta de quedas em massa (decisão #216).
import { test } from "node:test";
import assert from "node:assert/strict";
import { QuedaEmMassa } from "../src/queda-em-massa.js";

function novo() {
  const enviados: string[] = []; let agora = 1_000_000;
  const q = new QuedaEmMassa(async (t) => { enviados.push(t); }, () => agora);
  return { q, enviados, avancar: (ms: number) => { agora += ms; } };
}

test("3 números caindo em 10 minutos avisam uma vez (405 cita a versão)", async () => {
  const { q, enviados, avancar } = novo();
  await q.registrar("a", 405); avancar(60_000);
  await q.registrar("b", 405); assert.equal(enviados.length, 0, "2 números ainda não é em massa");
  avancar(60_000); await q.registrar("c", 405);
  assert.equal(enviados.length, 1);
  assert.match(enviados[0]!, /405/);
  avancar(60_000); await q.registrar("d", 405);
  assert.equal(enviados.length, 1, "silêncio de 1 hora");
});

test("quedas de outros motivos: aviso genérico; e quedas antigas não somam", async () => {
  const { q, enviados, avancar } = novo();
  await q.registrar("a", 428); avancar(11 * 60_000); // saiu da janela
  await q.registrar("b", 428); await q.registrar("c", 428);
  assert.equal(enviados.length, 0, "a 1ª já saiu da janela de 10 minutos");
  await q.registrar("d", 503);
  assert.equal(enviados.length, 1);
  assert.doesNotMatch(enviados[0]!, /405/);
});

test("reinício normal pós-QR (515) e conexão aberta em outro lugar (440) não contam", async () => {
  const { q, enviados } = novo();
  for (const id of ["a", "b", "c", "d"]) await q.registrar(id, 515);
  for (const id of ["e", "f", "g"]) await q.registrar(id, 440);
  assert.equal(enviados.length, 0);
});

test("o mesmo número caindo várias vezes conta uma vez só", async () => {
  const { q, enviados } = novo();
  for (let i = 0; i < 5; i++) await q.registrar("a", 405);
  assert.equal(enviados.length, 0);
});
