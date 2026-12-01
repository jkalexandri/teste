// Versão do WhatsApp Web lida do site do WhatsApp, com reserva do Baileys (decisão #215).
import { test } from "node:test";
import assert from "node:assert/strict";
import { escolherVersao, lerRevisao, versaoDoWhatsapp } from "../src/versao-whatsapp.js";

const SW = 'x;client_revision\\":1056633114,\\"push_phas';
const ok = (texto: string) => async () => ({ ok: true, text: async () => texto });

test("lê a revisão do sw.js (com e sem barra nas aspas)", () => {
  assert.equal(lerRevisao(SW), 1056633114);
  assert.equal(lerRevisao('{"client_revision":1056633114}'), 1056633114);
  assert.equal(lerRevisao("nada aqui"), null);
  assert.equal(lerRevisao('"client_revision":123'), null, "número curto demais é ignorado");
});

test("versão real vira [2, 3000, revisão]", async () => {
  assert.deepEqual(await versaoDoWhatsapp(ok(SW)), [2, 3000, 1056633114]);
});

test("HTTP 400, erro de rede ou página diferente: null", async () => {
  assert.equal(await versaoDoWhatsapp(async () => ({ ok: false, text: async () => "" })), null);
  assert.equal(await versaoDoWhatsapp(async () => { throw new Error("rede"); }), null);
  assert.equal(await versaoDoWhatsapp(ok("<html>")), null);
});

test("escolhe a do WhatsApp quando é maior ou igual à do Baileys", async () => {
  const r = await escolherVersao(async () => [2, 3000, 1043857760], ok(SW));
  assert.equal(r.origem, "whatsapp");
  assert.deepEqual(r.versao, [2, 3000, 1056633114]);
});

test("se o WhatsApp não responde, usa a do Baileys; sem nenhuma, a padrão", async () => {
  const falha = async () => { throw new Error("x"); };
  assert.deepEqual(await escolherVersao(async () => [2, 3000, 1043857760], falha), { versao: [2, 3000, 1043857760], origem: "baileys" });
  assert.deepEqual(await escolherVersao(async () => undefined, falha), { versao: undefined, origem: "padrão" });
  assert.equal((await escolherVersao(async () => { throw new Error("y"); }, falha)).origem, "padrão");
});

test("nunca usa uma versão menor do que a reserva", async () => {
  const r = await escolherVersao(async () => [2, 3000, 1099999999], ok(SW));
  assert.equal(r.origem, "baileys");
});

import { GestorVersao } from "../src/versao-whatsapp.js";

test("gestor: lê na primeira vez, avisa a mudança e guarda a versão", async () => {
  const avisos: string[] = [];
  let rev = 100;
  const g = new GestorVersao(async () => ({ versao: [2, 3000, rev] as [number, number, number], origem: "whatsapp" as const }), (n, a, _o, motivo) => avisos.push(`${motivo}:${a?.[2]}>${n?.[2]}`));
  assert.deepEqual(await g.atual(), [2, 3000, 100]);
  assert.deepEqual(avisos, ["início:undefined>100"]);
  rev = 200;
  assert.equal(await g.renovar("teste", true), true, "mudou");
  assert.deepEqual(await g.atual(), [2, 3000, 200]);
});

test("gestor: intervalo mínimo e uma leitura por vez", async () => {
  let agora = 0, leituras = 0;
  const g = new GestorVersao(async () => { leituras++; await new Promise((r) => setTimeout(r, 20)); return { versao: [2, 3000, 100 + leituras] as [number, number, number], origem: "whatsapp" as const }; }, undefined, () => agora);
  await g.atual(); // 1ª leitura
  agora = 30_000;
  assert.equal(await g.renovar("x"), false, "dentro de 2 minutos não relê");
  assert.equal(leituras, 1);
  agora = 200_000;
  const [a, b] = await Promise.all([g.renovar("y"), g.renovar("z")]);
  assert.equal(leituras, 2, "duas chamadas juntas = uma leitura só");
  assert.equal(a, b);
});

test("gestor: leitura que falha ou devolve versão menor mantém a que funciona", async () => {
  let modo: "ok" | "erro" | "menor" = "ok";
  const g = new GestorVersao(async () => {
    if (modo === "erro") throw new Error("rede");
    return { versao: [2, 3000, modo === "menor" ? 50 : 100] as [number, number, number], origem: "baileys" as const };
  });
  await g.atual();
  modo = "erro"; assert.equal(await g.renovar("a", true), false);
  modo = "menor"; assert.equal(await g.renovar("b", true), false);
  assert.deepEqual(await g.atual(), [2, 3000, 100]);
});
