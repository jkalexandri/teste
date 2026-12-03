// Testes do item A2 do Módulo 3: quando o estorno inativa a empresa.
// Uso: npx tsx --test apps/web/tests/estorno-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { decidirInativarNoEstorno } from "../lib/estorno";

const plano = { id: "p1", somenteExtras: false, pacotesDisparos: 0, valor: 2990, forma: "PIX", parcelas: 1 };

test("estorno total do último pedido de plano inativa", () => {
  assert.equal(decidirInativarNoEstorno({ pedido: plano, valorEstornado: 2990, ultimoPedidoDePlanoId: "p1" }).inativa, true);
  assert.equal(decidirInativarNoEstorno({ pedido: plano, valorEstornado: 2990, ultimoPedidoDePlanoId: null }).inativa, true);
});
test("extra e disparos não inativam", () => {
  assert.equal(decidirInativarNoEstorno({ pedido: { ...plano, somenteExtras: true }, valorEstornado: 2990, ultimoPedidoDePlanoId: "p1" }).inativa, false);
  assert.equal(decidirInativarNoEstorno({ pedido: { ...plano, pacotesDisparos: 2, somenteExtras: true }, valorEstornado: 2990, ultimoPedidoDePlanoId: "p1" }).inativa, false);
});
test("renovação antiga (existe pedido de plano mais novo) não inativa", () => {
  const r = decidirInativarNoEstorno({ pedido: plano, valorEstornado: 2990, ultimoPedidoDePlanoId: "p2" });
  assert.equal(r.inativa, false); assert.match(r.motivo, /mais novo/);
});
test("estorno parcial não inativa; cartão parcelado: a parcela inteira é total", () => {
  assert.equal(decidirInativarNoEstorno({ pedido: plano, valorEstornado: 1000, ultimoPedidoDePlanoId: "p1" }).inativa, false);
  const par = { ...plano, forma: "CARTAO", parcelas: 3, valor: 9000 };
  assert.equal(decidirInativarNoEstorno({ pedido: par, valorEstornado: 3000, ultimoPedidoDePlanoId: "p1" }).inativa, true);
});

test("pedido do SDR nunca inativa a conta (decisão #257)", () => {
  assert.equal(decidirInativarNoEstorno({ pedido: { ...plano, sdr: true }, valorEstornado: 2990, ultimoPedidoDePlanoId: null }).inativa, false);
});
