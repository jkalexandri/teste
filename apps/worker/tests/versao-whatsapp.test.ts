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
