// Testes unitários da leitura de IP colado (decisão #356).
// Rodar: cd apps/web && ../worker/node_modules/.bin/tsx --test tests/ips-texto-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { enderecoValido, lerLinhaIp, portaValida } from "../lib/ips-texto";

test("ip:porta:usuario:senha preenche os quatro campos", () => {
  assert.deepEqual(lerLinhaIp("177.10.20.31:8080:usuario:senha123"), { endereco: "177.10.20.31", porta: 8080, usuario: "usuario", senha: "senha123" });
});

test("a senha pode ter dois-pontos: tudo depois do usuário é a senha", () => {
  assert.deepEqual(lerLinhaIp("10.0.0.1:8080:user:abc:def:ghi"), { endereco: "10.0.0.1", porta: 8080, usuario: "user", senha: "abc:def:ghi" });
});

test("usuario:senha@ip:porta também vale", () => {
  assert.deepEqual(lerLinhaIp("user:pass@10.0.0.1:3128"), { endereco: "10.0.0.1", porta: 3128, usuario: "user", senha: "pass" });
});

test("só ip:porta (sem usuário nem senha)", () => {
  assert.deepEqual(lerLinhaIp("10.0.0.1:3128"), { endereco: "10.0.0.1", porta: 3128, usuario: "", senha: "" });
});

test("espaços em volta são ignorados", () => {
  assert.deepEqual(lerLinhaIp("  10.0.0.1:3128:u:s  "), { endereco: "10.0.0.1", porta: 3128, usuario: "u", senha: "s" });
});

test("texto inválido devolve null", () => {
  assert.equal(lerLinhaIp(""), null);
  assert.equal(lerLinhaIp("texto qualquer"), null);
  assert.equal(lerLinhaIp("10.0.0.1"), null, "sem porta");
  assert.equal(lerLinhaIp("10.0.0.1:abc:u:s"), null, "porta não numérica");
  assert.equal(lerLinhaIp("10.0.0.1:0:u:s"), null, "porta 0");
  assert.equal(lerLinhaIp("10.0.0.1:70000:u:s"), null, "porta acima de 65535");
  assert.equal(lerLinhaIp("ip com espaço:80:u:s"), null);
});

test("validações de endereço e porta", () => {
  assert.equal(enderecoValido("177.10.20.31"), true);
  assert.equal(enderecoValido("proxy.exemplo.com"), true);
  assert.equal(enderecoValido("a b"), false);
  assert.equal(portaValida(1), true);
  assert.equal(portaValida(65535), true);
  assert.equal(portaValida(65536), false);
  assert.equal(portaValida(1.5), false);
});
