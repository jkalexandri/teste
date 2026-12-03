// Comparação visual de imagens (Camada 6): igual/ajustada = parecida; diferente = ok.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dhashDeCinza, distancia, selosDasImagens, LARGURA_DHASH, ALTURA_DHASH, LIMITE_PARECIDA } from "../lib/imagem-similar";

const N = LARGURA_DHASH * ALTURA_DHASH;
// Imagem sintética pseudo-aleatória repetível
const img = (semente: number) => { let s = semente; return Array.from({ length: N }, () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % 256; }); };

test("mesma imagem: distância 0; com leve ruído continua parecida", () => {
  const a = img(1);
  const ruido = a.map((v, i) => (i % 17 === 0 ? Math.min(255, v + 2) : v));
  assert.equal(distancia(dhashDeCinza(a), dhashDeCinza(a)), 0);
  assert.ok(distancia(dhashDeCinza(a), dhashDeCinza(ruido)) <= LIMITE_PARECIDA);
});

test("imagens diferentes passam do limite", () => {
  assert.ok(distancia(dhashDeCinza(img(1)), dhashDeCinza(img(2))) > LIMITE_PARECIDA);
});

test("selos: a primeira fica verde, a cópia fica vermelha e aponta a imagem original", () => {
  const a = dhashDeCinza(img(1)), b = dhashDeCinza(img(2));
  const s = selosDasImagens([a, b, a, null]);
  assert.deepEqual(s[0], { ok: true });
  assert.deepEqual(s[1], { ok: true });
  assert.equal(s[2] && !s[2].ok && s[2].parecidaCom, 1);
  assert.equal(s[3], null);
});

test("imagens lisas de cores diferentes são diferentes; da mesma cor, parecidas", () => {
  const lisa = new Array(N).fill(100);
  const vermelha = dhashDeCinza(lisa, [220, 40, 40]), azul = dhashDeCinza(lisa, [40, 60, 220]), vermelha2 = dhashDeCinza(lisa, [222, 42, 40]);
  const s = selosDasImagens([vermelha, azul, vermelha2]);
  assert.deepEqual(s[1], { ok: true });
  assert.equal(s[2] && !s[2].ok && s[2].parecidaCom, 1);
});
