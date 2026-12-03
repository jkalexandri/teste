// Testes do item A4 do Módulo 3: conferência do valor pago.
// Uso: npx tsx --test apps/web/tests/valor-pago-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirValorPago, valorEsperado } from "../lib/valor-pago";

const pix = { valor: 2990, forma: "PIX", parcelas: 1 };
test("valor igual e dentro de 1 centavo: ok", () => {
  assert.equal(conferirValorPago(pix, 2990).situacao, "ok");
  assert.equal(conferirValorPago(pix, 2989).situacao, "ok");
});
test("menor não confirma; maior confirma e avisa", () => {
  assert.equal(conferirValorPago(pix, 1990).situacao, "menor");
  assert.equal(conferirValorPago(pix, 3500).situacao, "maior");
});
test("boleto: o pedido já traz os 2%", () => {
  assert.equal(conferirValorPago({ valor: 3050, forma: "BOLETO", parcelas: 1 }, 3050).situacao, "ok");
});
test("cartão parcelado: o aviso vem por parcela", () => {
  const p = { valor: 9000, forma: "CARTAO", parcelas: 3 };
  assert.equal(valorEsperado(p), 3000);
  assert.equal(conferirValorPago(p, 3000).situacao, "ok");
  assert.equal(conferirValorPago(p, 9000).situacao, "maior");
});
