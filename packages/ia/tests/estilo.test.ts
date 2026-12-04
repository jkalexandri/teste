// Estilo de conversa (decisão #271): bloco para a IA, lista de frases proibidas e detecção de frase proibida
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { blocoEstilo, listarProibidas, proibidasUsadas, estiloVazio, lerTamanhoEstilo } from "../src/estilo";
import http from "node:http";
import { prisma } from "@filapro/db";
import { criptografar } from "../src/index";
import { responderConversa } from "../src/conversa";

process.env.CHAVE_CRIPTO ??= "teste-ia";
// Servidor falso no lugar do provedor de IA: guarda o que a IA recebeu, sem gastar crédito
const pedidos: string[] = [];
let servidor: http.Server;
let antes: Awaited<ReturnType<typeof prisma.configIA.findUnique>> = null;
const JSON_OK = JSON.stringify({ resposta: "Oi!", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "teste" });
before(async () => {
  antes = await prisma.configIA.findUnique({ where: { tarefa: "conversar" } });
  servidor = http.createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d));
    req.on("end", () => { pedidos.push(b); res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ model: "m", choices: [{ message: { content: JSON_OK } }], usage: { prompt_tokens: 1, completion_tokens: 1 } })); });
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(servidor.address() as { port: number }).port}`;
  const d = { provedor: "compativel", modelo: "m", urlBase: url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 };
  await prisma.configIA.upsert({ where: { tarefa: "conversar" }, update: d, create: { tarefa: "conversar", ...d } });
});
after(async () => {
  servidor.close();
  if (antes) { const { tarefa, ...r } = antes; await prisma.configIA.update({ where: { tarefa }, data: r }); } else await prisma.configIA.deleteMany({ where: { tarefa: "conversar" } });
  await prisma.$disconnect();
});

test("sem estilo configurado: bloco vazio", () => {
  assert.equal(blocoEstilo({ exemplos: "", proibidas: "  \n", tamanho: "NORMAL" }), "");
  assert.equal(blocoEstilo(undefined), "");
  assert.ok(estiloVazio(null));
});

test("bloco traz tamanho, frases proibidas e exemplos", () => {
  const b = blocoEstilo({ exemplos: "Lead: oi\nVocê: Oi! Tudo bem?", proibidas: "Fico à disposição\n- Prezado", tamanho: "CURTA" });
  assert.match(b, /CURTAS/);
  assert.match(b, /Fico à disposição/);
  assert.match(b, /Prezado/);
  assert.match(b, /Você: Oi! Tudo bem\?/);
});

test("lista de proibidas: tira vazias, repetidas e marcadores", () => {
  assert.deepEqual(listarProibidas("• Olá\n\nolá\n- Fico à disposição\n x "), ["Olá", "Fico à disposição"]);
});

test("detecta frase proibida ignorando acento e maiúsculas", () => {
  assert.deepEqual(proibidasUsadas("Qualquer coisa, FICO A DISPOSICAO!", "Fico à disposição\nPrezado"), ["Fico à disposição"]);
  assert.deepEqual(proibidasUsadas("Oi, tudo bem?", "Fico à disposição"), []);
});

test("tamanho inválido vira NORMAL", () => {
  assert.equal(lerTamanhoEstilo("xx"), "NORMAL");
  assert.equal(lerTamanhoEstilo("CURTA"), "CURTA");
});

test("o estilo chega à IA nas conversas de leads e NUNCA no chat do site", async () => {
  const base = { ficha: "Empresa X", comoQualificar: "", resumo: "", recentes: [], nomeLead: "Ana", estilo: { exemplos: "", proibidas: "Frase Robo Unica", tamanho: "CURTA" as const } };
  const quem = { empresaId: null, usuarioId: "teste-estilo" };
  await responderConversa(base, quem);
  assert.match(pedidos.at(-1)!, /Frase Robo Unica/);
  assert.match(pedidos.at(-1)!, /CURTAS/);
  await responderConversa({ ...base, visitanteSite: true }, quem);
  assert.doesNotMatch(pedidos.at(-1)!, /Frase Robo Unica/);
  await responderConversa({ ...base, estilo: undefined }, quem);
  assert.doesNotMatch(pedidos.at(-1)!, /Estilo de conversa da empresa/);
});
