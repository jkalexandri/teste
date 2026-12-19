// Recepção e atendimento por produto (decisão #452): a regra pura que decide onde o lead é atendido. Sem banco e sem IA.
// Rodar: npx tsx --test tests/atendimento.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { decidirAtendimento, produtoCitado, produtoPeloNome, limparApelidos } from "../src/atendimento";

// Produtos de exemplo só para o teste
const A = { id: "a", nome: "Residencial Jardim", apelidos: ["prédio da praça", "RJ"] };
const B = { id: "b", nome: "Loteamento Serra", apelidos: ["lotes"] };
const C = { id: "c", nome: "Consórcio Casa", apelidos: [] };
const base = { produtos: [A, B, C], atualId: null, atualEm: null, campanhaId: null, campanhaEm: null, anuncioId: null, anuncioEm: null, textoNovo: "" };
const t = (iso: string) => new Date(iso);

test("conta sem produto: atende como antes (legado); com 1 produto vai direto a ele", () => {
  assert.deepEqual(decidirAtendimento({ ...base, produtos: [] }), { modo: "legado" });
  assert.deepEqual(decidirAtendimento({ ...base, produtos: [B], textoNovo: "oi" }), { modo: "produto", produtoId: "b", motivo: "unico", troca: false });
});

test("sem vínculo e sem citar: fica na recepção", () => {
  assert.deepEqual(decidirAtendimento({ ...base, textoNovo: "oi, tudo bem?" }), { modo: "recepcao", perguntarEntre: [] });
});

test("cita o apelido ou o nome: vai para o produto", () => {
  assert.deepEqual(decidirAtendimento({ ...base, textoNovo: "quanto custa o apê do Prédio da Praça?" }), { modo: "produto", produtoId: "a", motivo: "citado", troca: false });
  assert.deepEqual(decidirAtendimento({ ...base, textoNovo: "tem lotes ainda?" }), { modo: "produto", produtoId: "b", motivo: "citado", troca: false });
  assert.deepEqual(decidirAtendimento({ ...base, textoNovo: "quero saber do consórcio casa" }), { modo: "produto", produtoId: "c", motivo: "citado", troca: false });
});

test("cita dois produtos: não decide (recepção pergunta)", () => {
  assert.equal(decidirAtendimento({ ...base, textoNovo: "prefiro lotes ou o RJ?" }).modo, "recepcao");
});

test("vínculo da campanha ou do anúncio; os dois diferentes = pergunta qual", () => {
  assert.deepEqual(decidirAtendimento({ ...base, campanhaId: "b", campanhaEm: t("2026-12-01") }), { modo: "produto", produtoId: "b", motivo: "vinculo", troca: false });
  assert.deepEqual(decidirAtendimento({ ...base, anuncioId: "c", anuncioEm: t("2026-12-01") }), { modo: "produto", produtoId: "c", motivo: "vinculo", troca: false });
  assert.deepEqual(decidirAtendimento({ ...base, campanhaId: "a", anuncioId: "a" }), { modo: "produto", produtoId: "a", motivo: "vinculo", troca: false });
  assert.deepEqual(decidirAtendimento({ ...base, campanhaId: "a", anuncioId: "b" }), { modo: "recepcao", perguntarEntre: ["Residencial Jardim", "Loteamento Serra"] });
});

test("já no produto: continua; citou outro = troca; campanha de outro produto DEPOIS = troca", () => {
  const no = { ...base, atualId: "a", atualEm: t("2026-12-10") };
  assert.deepEqual(decidirAtendimento({ ...no, textoNovo: "e o valor?" }), { modo: "produto", produtoId: "a", motivo: "mantido", troca: false });
  assert.deepEqual(decidirAtendimento({ ...no, textoNovo: "na verdade quero ver os lotes" }), { modo: "produto", produtoId: "b", motivo: "citado", troca: true });
  assert.deepEqual(decidirAtendimento({ ...no, campanhaId: "c", campanhaEm: t("2026-12-12") }), { modo: "produto", produtoId: "c", motivo: "vinculo", troca: true });
  // Campanha antiga (antes do produto atual) não tira o lead do produto
  assert.deepEqual(decidirAtendimento({ ...no, campanhaId: "c", campanhaEm: t("2026-12-01") }), { modo: "produto", produtoId: "a", motivo: "mantido", troca: false });
});

test("produto excluído: o atual some e volta para a recepção", () => {
  assert.equal(decidirAtendimento({ ...base, atualId: "x-excluido", atualEm: t("2026-12-10"), textoNovo: "oi" }).modo, "recepcao");
});

test("citação: palavra inteira, sem acento e sem maiúsculas; ambíguo = null", () => {
  assert.equal(produtoCitado([A, B, C], "QUERO O RJ")?.id, "a");
  assert.equal(produtoCitado([A, B, C], "ourjardim"), null, "pedaço de palavra não conta");
  assert.equal(produtoCitado([A, B, C], "lotes e RJ"), null);
});

test("nome devolvido pela IA liga ao produto; desconhecido = null", () => {
  assert.equal(produtoPeloNome([A, B, C], "loteamento serra")?.id, "b");
  assert.equal(produtoPeloNome([A, B, C], "Prédio da praça")?.id, "a");
  assert.equal(produtoPeloNome([A, B, C], "Fazenda Azul"), null);
  assert.equal(produtoPeloNome([A, B, C], null), null);
});

test("apelidos: limpa espaços, repetidos (sem acento/maiúsculas) e vazios", () => {
  assert.deepEqual(limparApelidos(["  RJ ", "rj", "", "Prédio  da praça", "predio da praca"]), ["RJ", "Prédio da praça"]);
  assert.equal(limparApelidos(Array.from({ length: 30 }, (_, i) => `a${i}`)).length, 20);
});
