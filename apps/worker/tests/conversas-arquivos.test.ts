// A IA do Conversas IA envia arquivos ao lead (decisão #250): produto certo, trava do sistema, limite do dia e falhas.
// Servidor de IA falso (a resposta é escolhida em cada teste), WhatsApp falso e banco real.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { prisma, AutorMensagem, Cargo, Modulo, StatusLead } from "@filapro/db";
import { criptografar } from "@filapro/ia/src/index.ts";
import { limparCacheIA } from "../src/ia-plataforma.js";
import { Atendente } from "../src/conversas.js";
import type { Conteudo, Remetente } from "../src/disparos.js";

const EMP = "teste-arq-emp", USU = "teste-arq-usu", TEL = "5511990002222";
process.env.CHAVE_CRIPTO ??= "teste-arq";

class Falso implements Remetente {
  /** Falha todo envio que tem anexo (simula erro só no arquivo) */
  falharAnexo = false;
  enviados: { jid: string; conteudo: Conteudo }[] = [];
  conectado() { return true; }
  async verificarNumero(_s: string, tel: string) { return `${tel}@s.whatsapp.net`; }
  async digitando() {}
  async enviar(_s: string, jid: string, conteudo: Conteudo) {
    if (this.falharAnexo && conteudo.anexo) throw new Error("falha simulada no arquivo");
    this.enviados.push({ jid, conteudo });
  }
}

let wa: Falso, at: Atendente, pasta = "", srv: http.Server;
/** O que a IA falsa responde agora, e o que ela recebeu */
let resposta: Record<string, unknown> = {};
let pedidos: string[] = [];
let configAntes: Awaited<ReturnType<typeof prisma.configIA.findUnique>> = null;
let fichaId = "", pA = "", pB = "", apA = "", apB = "", apAudio = "";
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function aguardar() { for (let i = 0; i < 100 && at.pendentes(); i++) await espera(20); await espera(150); }
const iaDiz = (extra: Record<string, unknown>) => { resposta = { resposta: "Claro! Vou te enviar o book agora.", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "t", enviarArquivo: null, pedidoDoLead: false, ...extra }; };
const msgs = (leadId: string) => prisma.mensagem.findMany({ where: { leadId }, orderBy: { criadoEm: "asc" } });
const novoLead = (extra: Record<string, unknown> = {}) =>
  prisma.lead.create({ data: { codigo: "TAV1", nome: "Maria Souza", telefone: TEL, usuarioId: USU, empresaId: EMP, codigoUsuario: "TAU", codigoEmpresa: "TAE", status: StatusLead.EM_CONVERSA, ...extra } });
/** O lead já escreveu `n` mensagens antes da que vai chegar */
const historico = async (leadId: string, n: number) => { for (let i = 0; i < n; i++) await prisma.mensagem.create({ data: { leadId, autor: AutorMensagem.LEAD, texto: `mensagem ${i + 1} do lead`, criadoEm: new Date(Date.now() - (n - i) * 1000) } }); };
const arquivosEnviados = (leadId: string) => prisma.mensagem.count({ where: { leadId, autor: AutorMensagem.IA, arquivoId: { not: null } } });

async function criarArquivo(nome: string, tipo: string) {
  const a = await prisma.arquivo.create({ data: { usuarioId: USU, nome, tipo, tamanho: 10 } });
  writeFileSync(join(pasta, a.id), "conteudo");
  return a;
}

before(async () => {
  pasta = mkdtempSync(join(tmpdir(), "arq-ia-"));
  srv = http.createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d));
    req.on("end", () => {
      pedidos.push(b);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ model: "m", choices: [{ message: { content: JSON.stringify(resposta) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  configAntes = await prisma.configIA.findUnique({ where: { tarefa: "conversar" } });
  const d = { provedor: "compativel", modelo: "m", urlBase: url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 };
  await prisma.configIA.upsert({ where: { tarefa: "conversar" }, update: d, create: { tarefa: "conversar", ...d } });
  limparCacheIA();
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "TAE", nome: "Construtora Teste", modulo: Modulo.INDIVIDUAL, pacote: "Teste", limiteUsuarios: 1, expiraEm: new Date("2030-01-01") } });
  await prisma.usuario.create({ data: { id: USU, codigo: "TAU", nome: "Vendedor", email: "arq@teste.local", whatsapp: "(11) 97777-1111", cargo: Cargo.USUARIO, empresaId: EMP } });
  const f = await prisma.fichaEmpresa.create({ data: { empresaId: EMP, nome: "Construtora Teste", resumo: "Construtora de imóveis.", comoQualificar: "Pergunte o objetivo." } });
  fichaId = f.id;
  pA = (await prisma.produto.create({ data: { fichaId, nome: "VM268 Vila Mariana" } })).id;
  pB = (await prisma.produto.create({ data: { fichaId, nome: "Jardim Azul" } })).id;
  const bookA = await criarArquivo("Book VM268.pdf", "application/pdf");
  const bookB = await criarArquivo("Book Jardim Azul.pdf", "application/pdf");
  const audio = await criarArquivo("Audio.mp3", "audio/mpeg");
  apA = (await prisma.arquivoProduto.create({ data: { produtoId: pA, arquivoId: bookA.id, descricao: "Book completo do VM268" } })).id;
  apB = (await prisma.arquivoProduto.create({ data: { produtoId: pB, arquivoId: bookB.id, descricao: "Book completo do Jardim Azul" } })).id;
  apAudio = (await prisma.arquivoProduto.create({ data: { produtoId: pA, arquivoId: audio.id, descricao: "Áudio (não deve ser oferecido)" } })).id;
});
beforeEach(async () => {
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.usuario.update({ where: { id: USU }, data: { iaConversas: true } });
  wa = new Falso();
  pedidos = [];
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: pasta, esperaMs: () => 0, notificar: async () => {} });
});
after(async () => {
  srv.close();
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.usoIA.deleteMany({ where: { usuarioId: USU } });
  if (configAntes) { const { tarefa, ...r } = configAntes; await prisma.configIA.update({ where: { tarefa }, data: r }); }
  else await prisma.configIA.deleteMany({ where: { tarefa: "conversar" } });
  limparCacheIA();
  rmSync(pasta, { recursive: true, force: true });
  await prisma.$disconnect();
});

test("lead qualificado, com 4 mensagens, aceitou a oferta: o texto sai e depois o arquivo do produto dele, sem legenda, e fica registrado", async () => {
  const l = await novoLead({ produtoId: pA });
  await historico(l.id, 3);
  iaDiz({ enviarArquivo: apA });
  await at.receber(USU, USU, TEL, { texto: "Sim, pode mandar o book", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 2, "texto + arquivo");
  assert.match(wa.enviados[0]!.conteudo.texto, /Vou te enviar o book/);
  assert.equal(wa.enviados[0]!.conteudo.anexo, undefined);
  assert.equal(wa.enviados[1]!.conteudo.texto, "", "o arquivo vai sem legenda");
  assert.equal(wa.enviados[1]!.conteudo.anexo?.nome, "Book VM268.pdf");
  const m = (await msgs(l.id)).filter((x) => x.arquivoId);
  assert.equal(m.length, 1);
  assert.equal(m[0]!.autor, AutorMensagem.IA);
  assert.equal(m[0]!.tipo, "documento");
  assert.equal(m[0]!.arquivoNome, "Book VM268.pdf");
  assert.equal(m[0]!.texto, "A IA enviou: Book VM268.pdf");
});

test("a IA só recebe os arquivos do produto do lead (e nunca áudio)", async () => {
  const l = await novoLead({ produtoId: pA });
  await historico(l.id, 3);
  iaDiz({});
  await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
  await aguardar();
  const p = pedidos[0]!;
  assert.ok(p.includes("Book VM268.pdf") && p.includes(apA), "arquivo do produto do lead");
  assert.ok(!p.includes("Book Jardim Azul.pdf"), "arquivo de outro produto não vai");
  assert.ok(!p.includes("Áudio (não deve ser oferecido)"), "áudio não é oferecido");
  assert.equal(await arquivosEnviados(l.id), 0, "sem pedir, nada é enviado");
});

test("menos de 4 mensagens do lead e sem pedido: NÃO envia, mesmo a IA pedindo e o lead Quente", async () => {
  const l = await novoLead({ produtoId: pA });
  iaDiz({ enviarArquivo: apA, temperatura: "QUENTE", status: "QUALIFICADO" });
  await at.receber(USU, USU, TEL, { texto: "Oi, tudo bem?", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 1, "só o texto");
  assert.equal(await arquivosEnviados(l.id), 0);
});

test("4 mensagens mas lead Frio: NÃO envia; Morno envia", async () => {
  const l = await novoLead({ produtoId: pA });
  await historico(l.id, 3);
  iaDiz({ enviarArquivo: apA, temperatura: "FRIO" });
  await at.receber(USU, USU, TEL, { texto: "Pode mandar", tipo: "texto" });
  await aguardar();
  assert.equal(await arquivosEnviados(l.id), 0, "Frio não recebe");
  iaDiz({ enviarArquivo: apA, temperatura: "MORNO" });
  await at.receber(USU, USU, TEL, { texto: "Pode mandar sim", tipo: "texto" });
  await aguardar();
  assert.equal(await arquivosEnviados(l.id), 1, "Morno recebe");
});

test("o lead pede o material: envia mesmo com 1 mensagem e sem qualificação", async () => {
  const l = await novoLead({ produtoId: pA });
  iaDiz({ enviarArquivo: apA, pedidoDoLead: true, temperatura: "FRIO" });
  await at.receber(USU, USU, TEL, { texto: "Me manda o book do VM268?", tipo: "texto" });
  await aguardar();
  assert.equal(await arquivosEnviados(l.id), 1);
  assert.equal(wa.enviados.length, 2);
});

test("limite: até 2 arquivos por conversa por dia, mesmo se o lead pedir de novo", async () => {
  const l = await novoLead({ produtoId: pA });
  iaDiz({ enviarArquivo: apA, pedidoDoLead: true });
  for (const t of ["Manda o book", "Manda de novo", "E mais uma vez"]) {
    await at.receber(USU, USU, TEL, { texto: t, tipo: "texto" });
    await aguardar();
  }
  assert.equal(await arquivosEnviados(l.id), 2, "o 3º não sai");
  assert.equal(wa.enviados.filter((e) => e.conteudo.anexo).length, 2);
  assert.equal(wa.enviados.filter((e) => !e.conteudo.anexo).length, 3, "o texto das 3 respostas sai normalmente");
});

test("id que não está na lista é ignorado (a conversa segue normal)", async () => {
  const l = await novoLead({ produtoId: pA });
  iaDiz({ enviarArquivo: "inventado-123", pedidoDoLead: true });
  await at.receber(USU, USU, TEL, { texto: "Manda o book", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 1);
  assert.equal(await arquivosEnviados(l.id), 0);
});

test("arquivo de OUTRO produto (o lead é do VM268 e a IA pede o do Jardim Azul): não envia, nem o áudio do produto certo", async () => {
  const l = await novoLead({ produtoId: pA });
  iaDiz({ enviarArquivo: apB, pedidoDoLead: true });
  await at.receber(USU, USU, TEL, { texto: "Manda o book", tipo: "texto" });
  await aguardar();
  iaDiz({ enviarArquivo: apAudio, pedidoDoLead: true });
  await at.receber(USU, USU, TEL, { texto: "Manda o áudio", tipo: "texto" });
  await aguardar();
  assert.equal(await arquivosEnviados(l.id), 0);
  assert.equal(wa.enviados.filter((e) => e.conteudo.anexo).length, 0);
});

test("lead sem produto e conta com 2 produtos: na recepção não vê nem envia arquivo; citou o produto, envia o dele (decisão #452)", async () => {
  const l = await novoLead();
  iaDiz({ enviarArquivo: apA, pedidoDoLead: true });
  await at.receber(USU, USU, TEL, { texto: "Manda o book por favor", tipo: "texto" });
  await aguardar();
  assert.equal(await arquivosEnviados(l.id), 0, "produto não confirmado: só a pergunta, sem arquivo");
  assert.ok(!pedidos[0]!.includes("Book VM268.pdf") && !pedidos[0]!.includes("Book Jardim Azul.pdf"), "a recepção não recebe arquivos: ela só identifica o produto");
  await at.receber(USU, USU, TEL, { texto: "É o do VM268", tipo: "texto" });
  await aguardar();
  assert.equal(await arquivosEnviados(l.id), 1, "citou o VM268: envia o do VM268");
  assert.equal(wa.enviados.filter((e) => e.conteudo.anexo)[0]!.conteudo.anexo!.nome, "Book VM268.pdf");
});

test("falha só no arquivo: o texto não é repetido e o envio não conta no limite", async () => {
  const l = await novoLead({ produtoId: pA });
  iaDiz({ enviarArquivo: apA, pedidoDoLead: true });
  wa.falharAnexo = true;
  await at.receber(USU, USU, TEL, { texto: "Manda o book", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 1, "o texto saiu uma vez só");
  assert.equal((await msgs(l.id)).filter((m) => m.autor === AutorMensagem.IA).length, 1, "só a mensagem de texto da IA");
  assert.equal(await arquivosEnviados(l.id), 0, "não conta no limite");
  wa.falharAnexo = false;
  await at.receber(USU, USU, TEL, { texto: "Manda o book de novo", tipo: "texto" });
  await aguardar();
  assert.equal(await arquivosEnviados(l.id), 1, "na vez seguinte sai normalmente");
});

test("chat sem arquivos cadastrados: a IA nem recebe o bloco de arquivos", async () => {
  await prisma.arquivoProduto.deleteMany({ where: { produto: { fichaId } } });
  try {
    await novoLead({ produtoId: pA });
    iaDiz({});
    await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
    await aguardar();
    assert.ok(pedidos.length >= 1 && pedidos.every((p) => !p.includes("Arquivos que você pode enviar")));
  } finally {
    const a = await prisma.arquivo.findMany({ where: { usuarioId: USU, nome: { in: ["Book VM268.pdf", "Book Jardim Azul.pdf", "Audio.mp3"] } } });
    const por = (n: string) => a.find((x) => x.nome === n)!.id;
    apA = (await prisma.arquivoProduto.create({ data: { produtoId: pA, arquivoId: por("Book VM268.pdf"), descricao: "Book completo do VM268" } })).id;
    apB = (await prisma.arquivoProduto.create({ data: { produtoId: pB, arquivoId: por("Book Jardim Azul.pdf"), descricao: "Book completo do Jardim Azul" } })).id;
    apAudio = (await prisma.arquivoProduto.create({ data: { produtoId: pA, arquivoId: por("Audio.mp3"), descricao: "Áudio (não deve ser oferecido)" } })).id;
  }
});

test("Testar pergunta: mostra o arquivo que a IA enviaria e a trava, sem enviar nada", async () => {
  iaDiz({ enviarArquivo: apA, pedidoDoLead: true });
  const t = await at.testar(USU, "Me manda o book do VM268", pA);
  assert.equal(t.ok, true);
  if (!t.ok) return;
  assert.equal(t.arquivoQueSeriaEnviado?.nome, "Book VM268.pdf");
  assert.equal(t.arquivoQueSeriaEnviado?.enviaria, true, "pediu o material: liberado");
  iaDiz({ enviarArquivo: apA, pedidoDoLead: false, temperatura: "QUENTE" });
  const t2 = await at.testar(USU, "Quero comprar o VM268", pA);
  assert.ok(t2.ok && t2.arquivoQueSeriaEnviado && t2.arquivoQueSeriaEnviado.enviaria === false && /mensagem/.test(t2.arquivoQueSeriaEnviado.motivo), "só 1 mensagem: o sistema seguraria");
  iaDiz({});
  const t3 = await at.testar(USU, "Qual o endereço?", pA);
  assert.ok(t3.ok && t3.arquivoQueSeriaEnviado === null);
  assert.equal(wa.enviados.length, 0, "o teste não envia nada");
});
