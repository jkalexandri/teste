// Materiais completos para a IA (decisão #244): tudo inteiro quando cabe; senão os menores inteiros e trechos relevantes dos grandes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIMITE_MATERIAIS_CHARS, MAX_TRECHOS, dividirEmTrechos, montarMateriais, radicais } from "../src/materiais";

const R2V = "R2V significa Ready to Value: o investidor compra na planta e a construtora cuida da revenda. ".repeat(2);
const AIRBNB = "O imóvel pode ser usado para locação por temporada no Airbnb, com gestão profissional e mobília inclusa. ";

test("radicais: sem acento, sem palavras vazias, plural e singular se encontram", () => {
  assert.deepEqual(radicais("Quais são os preços?"), ["sao", "preco"]);
  assert.deepEqual(radicais("preço"), radicais("preços"));
  assert.ok(radicais("Airbnb e R2V").includes("airbn") && radicais("Airbnb e R2V").includes("r2v"));
});

test("cabendo no limite, TODOS os materiais vão inteiros e nada vai como trecho", () => {
  const r = montarMateriais([{ tipo: "TEXTO", origem: "texto", texto: R2V + AIRBNB }, { tipo: "LINK", origem: "https://site.com", texto: "Entrega em novembro de 2029." }], "como funciona o airbnb?");
  assert.match(r.completo, /Ready to Value/);
  assert.match(r.completo, /Airbnb/);
  assert.match(r.completo, /novembro de 2029/);
  assert.equal(r.trechos, "");
  assert.deepEqual(r.usados.map((u) => u.modo), ["completo", "completo"]);
});

test("material vazio é ignorado; sem materiais não há blocos", () => {
  assert.equal(montarMateriais([], "oi").completo, "");
  assert.equal(montarMateriais([{ tipo: "TEXTO", origem: "x", texto: "   " }], "oi").usados.length, 0);
});

test("passando do limite: o pequeno vai inteiro e do grande vêm os trechos da pergunta (Airbnb e R2V)", () => {
  const enchimento = "Texto de enchimento sobre acabamento, vagas e elevadores. ".repeat(1500); // ~87 mil letras
  const grande = `${enchimento}\n\n${R2V}\n\n${enchimento}\n\n${AIRBNB}\n\n${enchimento}`;
  const r = montarMateriais([{ tipo: "TEXTO", origem: "pequeno", texto: "Prazo de entrega: novembro de 2029." }, { tipo: "PDF", origem: "livro.pdf", texto: grande }], "O imóvel pode ser alugado no Airbnb? E o que é R2V?");
  assert.match(r.completo, /novembro de 2029/, "o material pequeno entra inteiro");
  assert.doesNotMatch(r.completo, /enchimento/, "o grande não vai inteiro");
  assert.match(r.trechos, /Airbnb/);
  assert.match(r.trechos, /Ready to Value/);
  assert.ok(r.trechos.length <= 11_000);
  assert.deepEqual(r.usados.map((u) => u.modo), ["completo", "trechos"]);
  assert.ok(grande.length > LIMITE_MATERIAIS_CHARS);
});

test("passando do limite sem nenhuma palavra em comum, o material grande fica de fora (e é dito)", () => {
  const grande = "Texto sobre acabamento e vagas de garagem. ".repeat(2000);
  const r = montarMateriais([{ tipo: "PDF", origem: "g.pdf", texto: grande }], "qual o prazo de pagamento?");
  assert.equal(r.trechos, "");
  assert.equal(r.usados[0]!.modo, "fora");
});

test("trechos: no máximo 8 e cada um com cerca de 1.200 letras", () => {
  const grande = Array.from({ length: 200 }, (_, i) => `Parágrafo ${i} fala do Airbnb e da locação por temporada com detalhes. `.repeat(8)).join("\n");
  const r = montarMateriais([{ tipo: "TEXTO", origem: "g", texto: grande }], "airbnb temporada", 10_000);
  assert.ok(r.trechos.split("\n\n").length <= MAX_TRECHOS);
  assert.ok(dividirEmTrechos(grande).every((t) => t.length <= 1200 + 80));
});
