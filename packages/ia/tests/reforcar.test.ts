// Tenta de novo com limite maior quando a resposta da IA é cortada (decisão #225).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ErroIA } from "../src/tipos";
import { reforcarSeCortada } from "../src/index";

test("cortada no limite: repete com o limite maior e devolve o resultado", async () => {
  const usados: number[] = [];
  const r = await reforcarSeCortada(async (m) => { usados.push(m); if (m < 5000) throw new ErroIA("A resposta da IA foi cortada no limite de tamanho.", true); return "ok"; }, [2000, 8000]);
  assert.equal(r, "ok"); assert.deepEqual(usados, [2000, 8000]);
});
test("outro erro não repete", async () => {
  let n = 0;
  await assert.rejects(reforcarSeCortada(async () => { n++; throw new ErroIA("Chave da Anthropic inválida."); }, [2000, 8000]), /Chave/);
  assert.equal(n, 1);
});
test("cortada em todos os limites: devolve o último erro", async () => {
  await assert.rejects(reforcarSeCortada(async () => { throw new ErroIA("A resposta da IA foi cortada no limite de tamanho.", true); }, [2000, 8000]), /cortada/);
});
test("deu certo de primeira: um tentativa só", async () => {
  let n = 0; await reforcarSeCortada(async () => { n++; return 1; }, [2000, 8000]); assert.equal(n, 1);
});
