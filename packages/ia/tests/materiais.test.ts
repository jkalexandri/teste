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

// ===== Por produto (decisão #247) =====
import { acharProduto, montarMateriaisPorProduto, produtosCitados } from "../src/materiais";

const prod = (id: string, nome: string, ...textos: string[]) => ({ id, nome, materiais: textos.map((t, i) => ({ tipo: "TEXTO", origem: `${nome} m${i + 1}`, texto: t })) });

test("por produto: cada bloco diz de qual produto é e a lista de nomes vem junto", () => {
  const r = montarMateriaisPorProduto([prod("a", "VM268 Vila Mariana", "Entrega em novembro de 2029."), prod("b", "Jardim Azul", "Entrega em 2027.")], "qual o prazo?");
  assert.match(r.completo, /=== PRODUTO: VM268 Vila Mariana ===\n\(tudo abaixo, até o próximo PRODUTO, é sobre VM268 Vila Mariana\)/);
  assert.match(r.completo, /=== PRODUTO: Jardim Azul ===/);
  assert.ok(r.completo.indexOf("novembro de 2029") < r.completo.indexOf("=== PRODUTO: Jardim Azul"), "o texto de cada produto fica no bloco dele");
  assert.deepEqual(r.nomes, ["VM268 Vila Mariana", "Jardim Azul"]);
  assert.equal(r.trechos, "");
  assert.deepEqual(r.usados.map((u) => [u.produto, u.modo]), [["VM268 Vila Mariana", "completo"], ["Jardim Azul", "completo"]]);
});

test("por produto: produto sem material legível só aparece na lista de nomes", () => {
  const r = montarMateriaisPorProduto([prod("a", "Com texto", "Algum texto."), prod("b", "Vazio", "   ")], "oi");
  assert.doesNotMatch(r.completo, /PRODUTO: Vazio/);
  assert.deepEqual(r.nomes, ["Com texto", "Vazio"]);
});

test("produtosCitados: o lead escreve o nome ou parte dele (sem acento), nunca por uma palavra solta qualquer", () => {
  const nomes = [{ id: "a", nome: "VM268 Vila Mariana" }, { id: "b", nome: "Jardim Azul" }, { id: "c", nome: "Studio Paulista 45" }];
  assert.deepEqual(produtosCitados(nomes, "Quero saber do VM268"), ["a"]);
  assert.deepEqual(produtosCitados(nomes, "preço do jardim azul?"), ["b"]);
  assert.deepEqual(produtosCitados(nomes, "vila mariana"), ["a"]);
  assert.deepEqual(produtosCitados(nomes, "qual o preço?"), []);
});

test("por produto, passando do limite: o produto do lead entra inteiro primeiro e o outro vem por trechos marcados com o produto", () => {
  const enchimento = "Texto de enchimento sobre acabamento, vagas e elevadores. ".repeat(600); // ~35 mil letras cada
  const a = prod("a", "Produto A", enchimento + " Prazo do Produto A: novembro de 2029.");
  const b = prod("b", "Produto B", enchimento + " Prazo do Produto B: março de 2027.");
  const r = montarMateriaisPorProduto([a, b], "qual o prazo de entrega?", "b");
  assert.match(r.completo, /Prazo do Produto B: março de 2027/, "o produto do lead (B) vai inteiro");
  assert.doesNotMatch(r.completo, /PRODUTO: Produto A/, "o outro não cabe inteiro");
  assert.match(r.trechos, /\[PRODUTO Produto A • TEXTO: Produto A m1\]/);
  assert.match(r.trechos, /Prazo do Produto A: novembro de 2029/);
  assert.deepEqual(r.usados.map((u) => [u.produto, u.modo]), [["Produto A", "trechos"], ["Produto B", "completo"]]);
});

test("por produto, passando do limite: o produto citado pelo lead tem prioridade mesmo sem vínculo", () => {
  const enchimento = "Texto de enchimento sobre acabamento, vagas e elevadores. ".repeat(600);
  const a = prod("a", "Produto Alfa", enchimento + " fim A.");
  const b = prod("b", "Produto Beta", enchimento + " fim B.");
  const r = montarMateriaisPorProduto([a, b], "me fale do produto beta", null);
  assert.match(r.completo, /PRODUTO: Produto Beta/);
  assert.doesNotMatch(r.completo, /PRODUTO: Produto Alfa/);
});

test("acharProduto: nome igual (sem acento e maiúsculas), parte distintiva do nome, e nunca ligar na dúvida (decisão #248)", () => {
  const ps = [{ id: "a", nome: "VM268 Vila Mariana" }, { id: "b", nome: "Residencial Jardim Azul" }, { id: "c", nome: "Residencial Parque Verde" }];
  assert.equal(acharProduto(ps, "VM268 Vila Mariana")?.id, "a");
  assert.equal(acharProduto(ps, "vm268   VILA mariana ")?.id, "a", "maiúsculas e espaços não contam");
  assert.equal(acharProduto(ps, "Residencial Jardim Azul")?.id, "b");
  assert.equal(acharProduto(ps, "VM268")?.id, "a", "uma parte que distingue o produto");
  assert.equal(acharProduto(ps, "jardim azul")?.id, "b");
  assert.equal(acharProduto(ps, "Residencial"), null, "palavra comum a vários produtos: não liga");
  assert.equal(acharProduto(ps, "Produto que não existe"), null);
  assert.equal(acharProduto(ps, "   "), null);
  assert.equal(acharProduto([{ id: "x", nome: "Igual" }, { id: "y", nome: "igual" }], "Igual"), null, "dois nomes iguais: ambíguo");
});

test("por produto: o produto da campanha E o do anúncio entram inteiros primeiro quando passa do limite", () => {
  const enchimento = "Texto de enchimento sobre acabamento, vagas e elevadores. ".repeat(450); // ~26 mil letras cada
  const ps = [prod("a", "Alfa", enchimento + " fim A."), prod("b", "Beta", enchimento + " fim B."), prod("c", "Gama", enchimento + " fim C.")];
  const r = montarMateriaisPorProduto(ps, "qual o preço?", ["c", "a"]);
  assert.match(r.completo, /PRODUTO: Alfa/);
  assert.match(r.completo, /PRODUTO: Gama/);
  assert.doesNotMatch(r.completo, /PRODUTO: Beta/);
});

test("Tempo de espera da IA: 20 s por padrão e o pedido pode pedir mais (resumo de PDF longo)", async () => {
  const { tempoDaChamada, TEMPO_PADRAO_MS } = await import("../src/conectores/anthropic");
  assert.equal(tempoDaChamada({}), TEMPO_PADRAO_MS);
  assert.equal(tempoDaChamada({ tempoMs: 90_000 }), 90_000);
  assert.equal(tempoDaChamada({ tempoMs: 0 }), TEMPO_PADRAO_MS);
});
