// Monitor de bloqueio de IP (decisão #218).
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma } from "@filapro/db";
import { MonitorIp, textoProblema, type Resultado } from "../src/monitor-ip.js";

const ALVO = "teste-monitor";
const OK: Resultado = { ok: true, tipo: "ok", detalhe: "101 Switching Protocols" };
const RECUSADO: Resultado = { ok: false, tipo: "recusado", detalhe: "HTTP 405" };
const REDE: Resultado = { ok: false, tipo: "rede", detalhe: "ETIMEDOUT" };
let proximo: Resultado = OK;
let alvos = [{ alvo: ALVO, rotulo: "IP de teste" }];
const avisos: string[] = [];
const monitor = () => new MonitorIp(pino({ level: "silent" }), { alvos: () => alvos, testar: async () => proximo, enviar: async (t) => { avisos.push(t); } });
const linha = () => prisma.saudeRede.findUnique({ where: { alvo: ALVO } });

beforeEach(async () => { avisos.length = 0; proximo = OK; alvos = [{ alvo: ALVO, rotulo: "IP de teste" }]; await prisma.saudeRede.deleteMany({ where: { alvo: { startsWith: "teste-" } } }); });
after(async () => { await prisma.saudeRede.deleteMany({ where: { alvo: { startsWith: "teste-" } } }); await prisma.$disconnect(); });

test("teste ok: grava o estado e não avisa", async () => {
  await monitor().verificar();
  const l = await linha();
  assert.equal(l?.ok, true); assert.equal(l?.falhasSeguidas, 0); assert.equal(avisos.length, 0);
});

test("3 falhas seguidas avisam UMA vez; mais falhas não repetem; voltar avisa que voltou", async () => {
  const m = monitor();
  proximo = RECUSADO;
  await m.verificar(); await m.verificar();
  assert.equal(avisos.length, 0, "2 falhas ainda não alertam");
  await m.verificar();
  assert.equal(avisos.length, 1);
  assert.match(avisos[0]!, /RECUSANDO/);
  await m.verificar(); await m.verificar();
  assert.equal(avisos.length, 1, "sem alerta repetido");
  assert.equal((await linha())?.falhasSeguidas, 5);
  proximo = OK;
  await m.verificar();
  assert.equal(avisos.length, 2);
  assert.match(avisos[1]!, /voltou ao normal/);
  const l = await linha();
  assert.equal(l?.ok, true); assert.equal(l?.alertadoEm, null); assert.equal(l?.falhasSeguidas, 0);
});

test("uma falha isolada seguida de sucesso zera a contagem, sem alerta", async () => {
  const m = monitor();
  proximo = REDE; await m.verificar(); await m.verificar();
  proximo = OK; await m.verificar();
  proximo = REDE; await m.verificar(); await m.verificar();
  assert.equal(avisos.length, 0);
});

test("o estado vem do banco: reiniciar o serviço não repete o alerta", async () => {
  proximo = RECUSADO;
  for (let i = 0; i < 3; i++) await monitor().verificar(); // um monitor novo a cada vez (como após reinício)
  assert.equal(avisos.length, 1);
  await monitor().verificar();
  assert.equal(avisos.length, 1);
});

test("falha de rede e recusa têm textos diferentes; o texto diz o que fazer", () => {
  assert.match(textoProblema("IP da VPS", RECUSADO), /trocar o IP/);
  assert.match(textoProblema("IP da VPS", REDE), /rede da VPS/);
});

test("saída que deixou de existir (proxy removido) some da lista", async () => {
  alvos = [{ alvo: ALVO, rotulo: "a" }, { alvo: "teste-proxy", rotulo: "b" }];
  await monitor().verificar();
  assert.equal(await prisma.saudeRede.count({ where: { alvo: { startsWith: "teste-" } } }), 2);
  alvos = [{ alvo: ALVO, rotulo: "a" }];
  await monitor().verificar();
  // o monitor limpa tudo que não está na lista, inclusive linhas de produção: aqui só conferimos as de teste
  assert.equal(await prisma.saudeRede.count({ where: { alvo: "teste-proxy" } }), 0);
});

test("IP real: grava o IP medido e mantém o último se a próxima medição falhar (decisão #413)", async () => {
  let lido = "185.14.238.241";
  const m = new MonitorIp(pino({ level: "silent" }), { alvos: () => alvos, testar: async () => OK, lerIp: async () => lido, enviar: async () => undefined });
  await m.verificar();
  assert.equal((await linha())?.ipReal, "185.14.238.241");
  lido = ""; // medição falhou
  await m.verificar();
  assert.equal((await linha())?.ipReal, "185.14.238.241");
  lido = "189.24.4.150";
  await m.verificar();
  assert.equal((await linha())?.ipReal, "189.24.4.150");
});
