// Recepção e atendimento por produto (decisão #452): o que a IA recebe em cada modo e os campos novos da resposta.
// Servidor falso no lugar do provedor, sem gastar crédito. Produtos de exemplo só para o teste.
// Rodar: DATABASE_URL=... CHAVE_CRIPTO=x npx tsx --test --test-concurrency=1 tests/*.test.ts  (SERIAL: este teste e o status-atendimento mexem na mesma configuração de IA "conversar")
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { prisma } from "@filapro/db";
import { criptografar } from "../src/index";
import { responderConversa, esquemaConversa } from "../src/conversa";

process.env.CHAVE_CRIPTO ??= "teste-ia";

let pedidos: { corpo: any }[] = [];
let servidor: http.Server;
let url = "";
let antes: Awaited<ReturnType<typeof prisma.configIA.findUnique>> = null;
let JSON_OK = JSON.stringify({ resposta: "Oi! Me conta o que você vende?", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "teste" });

before(async () => {
  antes = await prisma.configIA.findUnique({ where: { tarefa: "conversar" } });
  servidor = http.createServer((req, res) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => {
      pedidos.push({ corpo: b ? JSON.parse(b) : null });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ model: "m", choices: [{ message: { content: JSON_OK } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  url = `http://127.0.0.1:${(servidor.address() as { port: number }).port}`;
  const d = { provedor: "compativel", modelo: "m", urlBase: url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 };
  await prisma.configIA.upsert({ where: { tarefa: "conversar" }, update: d, create: { tarefa: "conversar", ...d } });
});
after(async () => {
  servidor.close();
  if (antes) { const { tarefa, ...r } = antes; await prisma.configIA.update({ where: { tarefa }, data: r }); } else await prisma.configIA.deleteMany({ where: { tarefa: "conversar" } });
  await prisma.usoIA.deleteMany({ where: { usuarioId: "teste-atendimento" } });
  await prisma.$disconnect();
});

const base = { ficha: "Empresa: Exemplo", comoQualificar: "", resumo: "", nomeLead: "Ana", recentes: [{ autor: "LEAD" as const, texto: "oi" }], scriptAtendimento: "SCRIPT-RECEPCAO: sou a Camila", produtos: ["Residencial Jardim", "Loteamento Serra"] };
const quem = { empresaId: null, usuarioId: "teste-atendimento" };
const conteudo = () => String(pedidos.at(-1)!.corpo.messages.map((m: any) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n"));
const PRODS = [{ nome: "Residencial Jardim", apelidos: ["prédio da praça"] }, { nome: "Loteamento Serra", apelidos: [] }];

test("recepção: recebe a lista de produtos com apelidos, a regra de não falar de preço, o script da recepção e NADA de materiais ou arquivos", async () => {
  pedidos = [];
  JSON_OK = JSON.stringify({ resposta: "Oi! Sou a Camila. O que você procura?", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "t", produtoIdentificado: null, nenhumProdutoServe: false });
  const r = await responderConversa({ ...base, materiais: "MATERIAL-QUE-NAO-ENTRA", arquivosParaEnviar: [{ id: "x", nome: "tabela.pdf", tipo: "application/pdf", produto: "Residencial Jardim", descricao: "d" }], atendimento: { modo: "recepcao", produtos: PRODS, perguntarEntre: [] } }, quem);
  const c = conteudo();
  assert.match(c, /ATENDIMENTO: RECEPÇÃO/);
  assert.match(c, /NÃO fale de preço, prazo, condição/);
  assert.match(c, /Residencial Jardim \(o lead também pode chamar de: prédio da praça\)/);
  assert.match(c, /SCRIPT-RECEPCAO/);
  assert.match(c, /MATERIAL-QUE-NAO-ENTRA/, "o serviço é quem deixa de mandar materiais; aqui o texto só não pode ter a regra antiga dos produtos");
  assert.doesNotMatch(c, /tabela\.pdf/, "recepção não recebe arquivos");
  assert.doesNotMatch(c, /Regra dos produtos: cada bloco/, "a regra antiga (#247) sai quando há recepção");
  assert.equal(r.produtoIdentificado, null);
});

test("recepção: devolve o produto identificado e o 'nenhum produto serve'; campanha e anúncio diferentes = pergunta qual", async () => {
  pedidos = [];
  JSON_OK = JSON.stringify({ resposta: "Perfeito!", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "t", produtoIdentificado: "Loteamento Serra", nenhumProdutoServe: true });
  const r = await responderConversa({ ...base, atendimento: { modo: "recepcao", produtos: PRODS, perguntarEntre: ["Residencial Jardim", "Loteamento Serra"] } }, quem);
  assert.equal(r.produtoIdentificado, "Loteamento Serra");
  assert.equal(r.nenhumProdutoServe, true);
  assert.match(conteudo(), /DOIS produtos de interesse: Residencial Jardim e Loteamento Serra/);
});

test("produto: o script do produto entra depois do da recepção, com os outros produtos para detectar troca; 'nenhum serve' não vale aqui", async () => {
  pedidos = [];
  JSON_OK = JSON.stringify({ resposta: "As plantas são...", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "t", produtoIdentificado: null, nenhumProdutoServe: true });
  const r = await responderConversa({ ...base, materiais: "=== PRODUTO: Residencial Jardim ===\nMATERIAL-JARDIM", atendimento: { modo: "produto", produto: "Residencial Jardim", scriptProduto: "SCRIPT-DO-JARDIM: pergunte morar ou investir", outros: [PRODS[1]!] } }, quem);
  const c = conteudo();
  assert.match(c, /ATENDIMENTO: PRODUTO "Residencial Jardim"/);
  assert.match(c, /Outros produtos da empresa:\n- Loteamento Serra/);
  assert.match(c, /MATERIAL-JARDIM/);
  assert.ok(c.indexOf("SCRIPT-RECEPCAO") < c.indexOf("SCRIPT-DO-JARDIM"), "o script do produto vem depois (vale para o COMO)");
  assert.doesNotMatch(c, /Produto deste lead:/, "as linhas antigas de produto do lead não entram");
  assert.equal(r.nenhumProdutoServe, false);
});

test("produto sem script próprio: só o script da recepção (o geral de antes)", async () => {
  pedidos = [];
  await responderConversa({ ...base, atendimento: { modo: "produto", produto: "Loteamento Serra", scriptProduto: "  ", outros: [] } }, quem);
  assert.doesNotMatch(conteudo(), /Script do atendimento do produto/);
  assert.match(conteudo(), /SCRIPT-RECEPCAO/);
});

test("sem atendimento (conta sem produto ou como antes): nada muda e os campos novos não vêm", async () => {
  pedidos = [];
  JSON_OK = JSON.stringify({ resposta: "Oi", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "t", produtoIdentificado: "Loteamento Serra", nenhumProdutoServe: true });
  const r = await responderConversa({ ...base }, quem);
  assert.doesNotMatch(conteudo(), /ATENDIMENTO: /);
  assert.equal(r.produtoIdentificado, null);
  assert.equal(r.nenhumProdutoServe, false);
});

test("esquema da resposta: os campos novos só entram com atendimento; juntos com os de arquivo", () => {
  assert.ok(!("produtoIdentificado" in esquemaConversa(false, false).properties));
  const e = esquemaConversa(true, true) as { properties: Record<string, unknown>; required: string[] };
  for (const k of ["produtoIdentificado", "nenhumProdutoServe", "enviarArquivo", "pedidoDoLead"]) { assert.ok(k in e.properties, k); assert.ok(e.required.includes(k), k); }
});
