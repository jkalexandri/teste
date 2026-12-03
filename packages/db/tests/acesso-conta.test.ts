// Testes da decisão #256: acesso da conta ao FilaPro e ao SDR.
// Uso: cd packages/db && ../../apps/worker/node_modules/.bin/tsx --test tests/acesso-conta.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { acessoDaConta, novoSdrAte, DIAS_SDR } from "../src/acesso-conta";

const agora = new Date("2026-12-10T12:00:00-03:00");
const dia = (n: number) => new Date(agora.getTime() + n * 86400_000);

test("plano principal em dia, sem SDR: tudo liberado menos o SDR", () => {
  assert.deepEqual(acessoDaConta({ ativa: true, expiraEm: dia(10) }, agora), { principal: true, sdr: false, entra: true });
});
test("plano principal em dia e SDR em dia: tudo liberado", () => {
  assert.deepEqual(acessoDaConta({ ativa: true, expiraEm: dia(10), sdrAte: dia(20) }, agora), { principal: true, sdr: true, entra: true });
});
test("plano principal vencido e SDR em dia (ou conta só com SDR): entra, só o SDR", () => {
  assert.deepEqual(acessoDaConta({ ativa: true, expiraEm: dia(-2), sdrAte: dia(24) }, agora), { principal: false, sdr: true, entra: true });
});
test("SDR vencido com plano principal em dia: SDR bloqueado, resto normal", () => {
  assert.deepEqual(acessoDaConta({ ativa: true, expiraEm: dia(10), sdrAte: dia(-1) }, agora), { principal: true, sdr: false, entra: true });
});
test("os dois vencidos: sem acesso", () => {
  assert.equal(acessoDaConta({ ativa: true, expiraEm: dia(-5), sdrAte: dia(-1) }, agora).entra, false);
  assert.equal(acessoDaConta({ ativa: true, expiraEm: dia(-5) }, agora).entra, false);
});
test("conta inativa nunca entra", () => {
  assert.equal(acessoDaConta({ ativa: false, expiraEm: dia(10), sdrAte: dia(10) }, agora).entra, false);
});
test("novo vencimento do SDR: 30 dias a partir de hoje; renovação antes de vencer soma", () => {
  assert.equal(Math.round((novoSdrAte(null, agora).getTime() - agora.getTime()) / 86400_000), DIAS_SDR);
  const atual = dia(5);
  assert.ok(novoSdrAte(atual, agora).getTime() > dia(34).getTime());
  assert.ok(novoSdrAte(dia(-3), agora).getTime() < dia(31).getTime());
});
