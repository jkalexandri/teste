// Proxy de saída do WhatsApp (decisão #217).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ProxiesWhatsapp, rotuloDoProxy, validarProxy } from "../src/proxy.js";

test("sem configuração: nenhum proxy (sai pelo IP da VPS)", () => {
  const p = new ProxiesWhatsapp(undefined, undefined);
  assert.equal(p.ativo, false);
  assert.equal(p.para("qualquer"), null);
  assert.equal(new ProxiesWhatsapp("", "").ativo, false);
});

test("proxy geral vale para todos; o da sessão vale mais", () => {
  const p = new ProxiesWhatsapp("socks5://u:s@geral.exemplo:1080", JSON.stringify({ plataforma: "http://a:b@plat.exemplo:8080" }));
  assert.equal(p.ativo, true);
  assert.equal(p.para("outro")!.rotulo, "socks5://geral.exemplo:1080");
  assert.equal(p.para("plataforma")!.rotulo, "http://plat.exemplo:8080");
  assert.equal(p.para("outro")!.agente, p.para("outro2")!.agente, "o agente é reaproveitado entre os números do mesmo proxy");
});

test("só a lista de sessões: só os números dela usam proxy", () => {
  const p = new ProxiesWhatsapp(undefined, JSON.stringify({ teste1: "socks5://u:s@h.exemplo:1080" }));
  assert.ok(p.para("teste1"));
  assert.equal(p.para("outro"), null);
});

test("o rótulo nunca mostra usuário nem senha", () => {
  const r = rotuloDoProxy("socks5://meuusuario:minhasenha@host.exemplo:1080");
  assert.equal(r, "socks5://host.exemplo:1080");
  assert.doesNotMatch(r, /meuusuario|minhasenha/);
  const p = new ProxiesWhatsapp("socks5://meuusuario:minhasenha@host.exemplo:1080");
  assert.doesNotMatch(JSON.stringify(p.resumo()), /meuusuario|minhasenha/);
});

test("endereço inválido dá erro claro e sem credenciais", () => {
  for (const ruim of ["isto não é um endereço", "ftp://u:segredo123@h.exemplo:21", "socks5://"]) {
    assert.throws(() => validarProxy(ruim, "PROXY_WHATSAPP"), (e: Error) => /PROXY_WHATSAPP/.test(e.message) && !/segredo123/.test(e.message));
  }
  assert.throws(() => new ProxiesWhatsapp(undefined, "{não é json"), /JSON/);
  assert.throws(() => new ProxiesWhatsapp(undefined, "[1]"), /objeto/);
  assert.throws(() => new ProxiesWhatsapp(undefined, JSON.stringify({ a: 5 })), /texto/);
});
