// Testes das Conversas IA (etapa 10 — decisão #92) com um WhatsApp falso, a IA "simulado" e o banco real.
// Rodar: DATABASE_URL=... pnpm --filter worker test
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import pino from "pino";
import { prisma, AutorMensagem, Cargo, Modulo, StatusLead } from "@filapro/db";
import { criptografar } from "@filapro/ia/src/index.ts";
import { limparCacheIA } from "../src/ia-plataforma.js";
import { Atendente, MAX_IA_DIA, MOTIVO_ASSUMIDA, MOTIVO_LIMITE, limiteDaFicha, ehMotivoLimite, motivoLimite, TEXTO_AUDIO, TEXTO_RESERVA, TETO_ESPERA_MS } from "../src/conversas.js";
import type { Conteudo, Remetente } from "../src/disparos.js";
import { limparCacheManutencao } from "../src/manutencao.js";

const EMP = "teste-conv-emp", USU = "teste-conv-usu", TEL = "5511990001111";

class Falso implements Remetente {
  conectadoAgora = true;
  /** Quantos envios seguidos falham (simula erro do WhatsApp) */
  falharEnvios = 0;
  enviados: { jid: string; conteudo: Conteudo }[] = [];
  /** Código que o "WhatsApp" devolve no próximo envio (estado de entrega — v1.123.0); vazio = não devolve */
  proximoId: string | undefined;
  conectado() { return this.conectadoAgora; }
  async verificarNumero(_s: string, tel: string) { return `${tel}@s.whatsapp.net`; }
  async digitando() {}
  async enviar(_s: string, jid: string, conteudo: Conteudo) {
    if (this.falharEnvios > 0) { this.falharEnvios--; throw new Error("falha simulada do WhatsApp"); }
    this.enviados.push({ jid, conteudo });
    const id = this.proximoId; this.proximoId = undefined;
    return id;
  }
}

let wa: Falso, at: Atendente, avisos: string[] = [];
let configAntes: Awaited<ReturnType<typeof prisma.configIA.findUnique>> = null;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Espera as respostas agendadas (espera 0) e a IA terminarem. */
async function aguardar() { for (let i = 0; i < 100 && at.pendentes(); i++) await espera(20); await espera(150); }
const msgs = (leadId: string) => prisma.mensagem.findMany({ where: { leadId }, orderBy: { criadoEm: "asc" } });
const novoLead = (extra: Record<string, unknown> = {}) =>
  prisma.lead.create({ data: { codigo: "TCV1", nome: "Maria Souza", telefone: TEL, usuarioId: USU, empresaId: EMP, codigoUsuario: "TCU", codigoEmpresa: "TCE", ...extra } });

before(async () => {
  configAntes = await prisma.configIA.findUnique({ where: { tarefa: "conversar" } });
  const d = { provedor: "simulado", modelo: "simulado", urlBase: "", chave: null, precoEntrada: 0, precoSaida: 0 };
  await prisma.configIA.upsert({ where: { tarefa: "conversar" }, update: d, create: { tarefa: "conversar", ...d } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "TCE", nome: "Clínica Teste", modulo: Modulo.INDIVIDUAL, pacote: "Teste", limiteUsuarios: 1, expiraEm: new Date("2030-01-01") } });
  await prisma.usuario.create({ data: { id: USU, codigo: "TCU", nome: "Vendedor", email: "conv@teste.local", whatsapp: "(11) 97777-0000", cargo: Cargo.USUARIO, empresaId: EMP } });
  await prisma.fichaEmpresa.create({ data: { empresaId: EMP, nome: "Clínica Teste", resumo: "Clínica de estética em Campinas.", comoQualificar: "Pergunte a data desejada." } });
});
beforeEach(async () => {
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.usuario.update({ where: { id: USU }, data: { iaConversas: true } });
  wa = new Falso();
  avisos = [];
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 0, notificar: async (_p, t) => { avisos.push(t); } });
});
after(async () => {
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.usoIA.deleteMany({ where: { usuarioId: USU } });
  if (configAntes) { const { tarefa, ...r } = configAntes; await prisma.configIA.update({ where: { tarefa }, data: r }); }
  else await prisma.configIA.deleteMany({ where: { tarefa: "conversar" } });
  await prisma.$disconnect();
});

test("quem não é lead é ignorado", async () => {
  await at.receber(USU, USU, "5511988887777", { texto: "Oi, tudo bem?", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 0);
  assert.equal(await prisma.mensagem.count({ where: { lead: { usuarioId: USU } } }), 0);
});

test("a IA responde, guarda o histórico e qualifica", async () => {
  const l = await novoLead({ status: StatusLead.EM_CONVERSA });
  await at.receber(USU, USU, TEL, { texto: "Oi, quero saber mais", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 1);
  assert.equal(wa.enviados[0]!.jid, `${TEL}@s.whatsapp.net`);
  const m = await msgs(l.id);
  assert.deepEqual(m.map((x) => x.autor), [AutorMensagem.LEAD, AutorMensagem.IA]);
  let lead = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
  assert.equal(lead.qualificacao, "MORNO");
  assert.equal(lead.naoLidas, 1);
  assert.ok(lead.ultimaMensagemEm);

  await at.receber(USU, USU, TEL, { texto: "Quero agendar para sábado", tipo: "texto" });
  await aguardar();
  lead = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
  assert.equal(lead.qualificacao, "QUENTE");
  assert.equal(lead.status, StatusLead.QUALIFICADO);
  assert.equal((await prisma.usoIA.count({ where: { usuarioId: USU, tarefa: "conversar" } })) >= 2, true, "uso da IA registrado");
});

test("script de atendimento (decisão #243): a IA recebe o script salvo da ficha e, sem script, o bloco não vai", async () => {
  process.env.CHAVE_CRIPTO ??= "teste-conv";
  const pedidos: string[] = [];
  const srv = http.createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d));
    req.on("end", () => {
      pedidos.push(b);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ model: "m", choices: [{ message: { content: JSON.stringify({ resposta: "Oi!", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "t" }) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const d = { provedor: "compativel", modelo: "m", urlBase: url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 };
  await prisma.configIA.update({ where: { tarefa: "conversar" }, data: d });
  limparCacheIA();
  try {
    await prisma.fichaEmpresa.update({ where: { empresaId: EMP }, data: { scriptAtendimento: "SCRIPT-DO-DONO-777: sempre pergunte o bairro" } });
    await novoLead({ status: StatusLead.EM_CONVERSA });
    await at.receber(USU, USU, TEL, { texto: "Oi, quero saber mais", tipo: "texto" });
    await aguardar();
    assert.ok(pedidos.length >= 1 && pedidos.every((p) => p.includes("SCRIPT-DO-DONO-777")), "o script vai em todo pedido de resposta");
    assert.match(pedidos[0]!, /Pergunte a data desejada/, "o Como qualificar continua indo");
    // Apagado o script, o bloco some
    await prisma.fichaEmpresa.update({ where: { empresaId: EMP }, data: { scriptAtendimento: "" } });
    await prisma.lead.deleteMany({ where: { usuarioId: USU } });
    pedidos.length = 0;
    await novoLead({ status: StatusLead.EM_CONVERSA });
    await at.receber(USU, USU, TEL, { texto: "Oi de novo", tipo: "texto" });
    await aguardar();
    assert.ok(pedidos.length >= 1 && pedidos.every((p) => !p.includes("SCRIPT-DO-DONO-777") && !p.includes("Script de atendimento da empresa")));
  } finally {
    srv.close();
    await prisma.configIA.update({ where: { tarefa: "conversar" }, data: { provedor: "simulado", modelo: "simulado", urlBase: "", chave: null } });
    limparCacheIA();
  }
});

test("materiais completos (decisão #244): a IA recebe o TEXTO original do material, não só o resumo, e o teste mostra os materiais usados", async () => {
  process.env.CHAVE_CRIPTO ??= "teste-conv";
  const pedidos: string[] = [];
  const srv = http.createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d));
    req.on("end", () => {
      pedidos.push(b);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ model: "m", choices: [{ message: { content: JSON.stringify({ resposta: "Pode sim!", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "t" }) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  await prisma.configIA.update({ where: { tarefa: "conversar" }, data: { provedor: "compativel", modelo: "m", urlBase: url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 } });
  limparCacheIA();
  const ficha = await prisma.fichaEmpresa.findUniqueOrThrow({ where: { empresaId: EMP } });
  try {
    await prisma.materialIA.create({ data: { fichaId: ficha.id, tipo: "TEXTO", origem: "texto colado", status: "PRONTO", conteudo: "R2V significa Ready to Value: compra na planta com revenda cuidada pela construtora. O imóvel pode ser usado em locação por temporada no Airbnb.", resumo: "Resumo curto sem os detalhes." } });
    await novoLead({ status: StatusLead.EM_CONVERSA });
    await at.receber(USU, USU, TEL, { texto: "Posso colocar no Airbnb? O que é R2V?", tipo: "texto" });
    await aguardar();
    assert.ok(pedidos.length >= 1 && pedidos.every((p) => p.includes("Ready to Value") && p.includes("Airbnb")), "o texto completo do material vai em todo pedido");
    assert.ok(pedidos[0]!.includes("TEXTO COMPLETO que a empresa enviou"));
    // "Testar pergunta" da tela Empresa | IA
    pedidos.length = 0;
    const t: any = await at.testar(USU, "O que é R2V?");
    assert.equal(t.ok, true);
    assert.equal(t.resposta, "Pode sim!");
    assert.deepEqual(t.materiais.map((m: any) => [m.origem, m.modo]), [["texto colado", "completo"]]);
    assert.ok(pedidos[0]!.includes("Ready to Value"));
    assert.equal((await at.testar(USU, "   ") as any).ok, false, "pergunta vazia é recusada");
    // Texto colado vale mesmo se o resumo da IA falhou (status ERRO): o conteúdo já está inteiro
    await prisma.materialIA.updateMany({ where: { fichaId: ficha.id }, data: { status: "ERRO", erro: "A IA não respondeu" } });
    pedidos.length = 0;
    const t2: any = await at.testar(USU, "E o Airbnb?");
    assert.ok(pedidos[0]!.includes("Ready to Value"), "texto em ERRO continua sendo usado");
    assert.equal(t2.materiais.length, 1);
    assert.deepEqual(t2.ignorados, []);
    // PDF em erro NÃO entra (não tem texto lido) e o teste diz isso, com o motivo
    await prisma.materialIA.create({ data: { fichaId: ficha.id, tipo: "PDF", origem: "book.pdf", status: "ERRO", erro: "Este PDF não tem texto" } });
    const t3: any = await at.testar(USU, "E o prazo?");
    assert.deepEqual(t3.ignorados.map((m: any) => [m.origem, m.status, m.erro]), [["book.pdf", "ERRO", "Este PDF não tem texto"]]);
  } finally {
    srv.close();
    await prisma.materialIA.deleteMany({ where: { fichaId: ficha.id } });
    await prisma.configIA.update({ where: { tarefa: "conversar" }, data: { provedor: "simulado", modelo: "simulado", urlBase: "", chave: null } });
    limparCacheIA();
  }
});

test("recepção e atendimento por produto (decisão #452): produto só com os seus materiais; recepção sem materiais; a recepção identifica e passa na mesma vez", async () => {
  process.env.CHAVE_CRIPTO ??= "teste-conv";
  const pedidos: string[] = [];
  // Respostas da IA falsa, em fila (a última se repete)
  let fila: Record<string, unknown>[] = [];
  const base = { resposta: "Certo!", temperatura: "MORNO", status: "EM_CONVERSA", naoSei: false, motivo: "t", produtoIdentificado: null, nenhumProdutoServe: false };
  const srv = http.createServer((req, res) => {
    let b = ""; req.on("data", (d) => (b += d));
    req.on("end", () => {
      pedidos.push(b);
      const r = fila.length > 1 ? fila.shift()! : (fila[0] ?? {});
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ model: "m", choices: [{ message: { content: JSON.stringify({ ...base, ...r }) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  await prisma.configIA.update({ where: { tarefa: "conversar" }, data: { provedor: "compativel", modelo: "m", urlBase: url, chave: criptografar("segredo"), precoEntrada: 0, precoSaida: 0 } });
  limparCacheIA();
  const ficha = await prisma.fichaEmpresa.findUniqueOrThrow({ where: { empresaId: EMP } });
  // Produtos de exemplo só para o teste
  const pA = await prisma.produto.create({ data: { fichaId: ficha.id, nome: "VM268 Vila Mariana", apelidos: ["prédio da praça"], script: "SCRIPT-DO-VM268" } });
  const pB = await prisma.produto.create({ data: { fichaId: ficha.id, nome: "Jardim Azul" } });
  try {
    await prisma.materialIA.create({ data: { fichaId: ficha.id, produtoId: pA.id, tipo: "TEXTO", origem: "Informações VM268", status: "PRONTO", conteudo: "Entrega em novembro de 2029. Studios de 20 e 30 m².", resumo: "r" } });
    await prisma.materialIA.create({ data: { fichaId: ficha.id, produtoId: pB.id, tipo: "TEXTO", origem: "Informações Jardim", status: "PRONTO", conteudo: "Entrega em março de 2027. Apartamentos de 60 m².", resumo: "r" } });
    // 1) Lead que recebeu a campanha do VM268: vai direto ao produto, só com os materiais dele e o script dele
    const l1 = await novoLead({ status: StatusLead.EM_CONVERSA, produtoId: pA.id });
    await at.receber(USU, USU, TEL, { texto: "Qual o prazo de entrega?", tipo: "texto" });
    await aguardar();
    const p1 = pedidos[0]!;
    assert.ok(p1.includes("ATENDIMENTO: PRODUTO \\\"VM268 Vila Mariana\\\""), "modo produto");
    assert.ok(p1.includes("novembro de 2029") && !p1.includes("março de 2027"), "só os materiais do produto em atendimento");
    assert.ok(p1.includes("SCRIPT-DO-VM268"));
    const g1 = await prisma.lead.findUniqueOrThrow({ where: { id: l1.id } });
    assert.equal(g1.produtoAtendimentoId, pA.id, "o produto em atendimento fica gravado");
    assert.equal(await prisma.trocaProdutoLead.count({ where: { leadId: l1.id } }), 1, "a passagem da recepção para o produto fica registrada");
    // 2) Lead sem vínculo: recepção, sem materiais; a recepção identifica o Jardim Azul e a IA é chamada de novo, já no produto
    await prisma.lead.deleteMany({ where: { usuarioId: USU } });
    pedidos.length = 0;
    fila = [{ resposta: "RESPOSTA-DA-RECEPCAO", produtoIdentificado: "Jardim Azul" }, { resposta: "RESPOSTA-DO-JARDIM" }];
    const l2 = await novoLead({ status: StatusLead.EM_CONVERSA });
    await at.receber(USU, USU, TEL, { texto: "quero um apartamento maior", tipo: "texto" });
    await aguardar();
    assert.equal(pedidos.length, 2, "duas chamadas: recepção e produto");
    assert.ok(pedidos[0]!.includes("ATENDIMENTO: RECEPÇÃO") && !pedidos[0]!.includes("novembro de 2029") && !pedidos[0]!.includes("março de 2027"), "recepção sem materiais");
    assert.ok(pedidos[1]!.includes("março de 2027") && !pedidos[1]!.includes("novembro de 2029"), "segunda chamada só com o Jardim Azul");
    assert.equal(wa.enviados.at(-1)!.conteudo.texto, "RESPOSTA-DO-JARDIM", "o lead recebe a resposta do produto");
    assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l2.id } })).produtoAtendimentoId, pB.id);
    const tr = await prisma.trocaProdutoLead.findFirstOrThrow({ where: { leadId: l2.id } });
    assert.deepEqual([tr.deNome, tr.paraNome, tr.motivo], ["", "Jardim Azul", "ia"]);
    // 3) O lead cita o apelido do outro produto: troca registrada (de Jardim Azul para VM268)
    fila = [{}];
    pedidos.length = 0;
    await at.receber(USU, USU, TEL, { texto: "e o do prédio da praça?", tipo: "texto" });
    await aguardar();
    assert.ok(pedidos[0]!.includes("ATENDIMENTO: PRODUTO \\\"VM268 Vila Mariana\\\""));
    const trocas = await prisma.trocaProdutoLead.findMany({ where: { leadId: l2.id }, orderBy: { criadoEm: "asc" } });
    assert.deepEqual(trocas.map((t) => [t.deNome, t.paraNome, t.motivo]), [["", "Jardim Azul", "ia"], ["Jardim Azul", "VM268 Vila Mariana", "citado"]]);
    // 4) Testar atendimento: mostra o modo e o produto; produto que não é da conta é ignorado (fica na recepção)
    pedidos.length = 0;
    fila = [{}];
    const t1: any = await at.testar(USU, "E o prazo?", pB.id);
    assert.deepEqual([t1.atendimento.modo, t1.atendimento.produto, t1.atendimento.motivo], ["produto", "Jardim Azul", "vinculo"]);
    assert.deepEqual(t1.materiais.map((m: any) => [m.produto, m.origem, m.modo]), [["Jardim Azul", "Informações Jardim", "completo"]]);
    const t2: any = await at.testar(USU, "E o prazo?", null);
    assert.equal(t2.atendimento.modo, "recepcao");
    assert.deepEqual(t2.materiais, []);
    const t3: any = await at.testar(USU, "E o prazo?", "produto-de-outra-conta");
    assert.equal(t3.atendimento.modo, "recepcao");
    // 5) Nenhum produto serve: aviso "Lead sem produto" 1 vez só por lead
    await prisma.lead.deleteMany({ where: { usuarioId: USU } });
    fila = [{ nenhumProdutoServe: true }];
    const l3 = await novoLead({ status: StatusLead.EM_CONVERSA });
    await at.receber(USU, USU, TEL, { texto: "procuro uma fazenda", tipo: "texto" });
    await aguardar();
    await at.receber(USU, USU, TEL, { texto: "de 100 hectares", tipo: "texto" });
    await aguardar();
    assert.ok((await prisma.lead.findUniqueOrThrow({ where: { id: l3.id } })).avisoSemProdutoEm, "aviso reservado para o lead");
    assert.equal(await prisma.avisoEnviado.count({ where: { chave: `sem-produto|${l3.id}` } }), 1, "um aviso só");
  } finally {
    srv.close();
    await prisma.produto.deleteMany({ where: { fichaId: ficha.id } });
    await prisma.configIA.update({ where: { tarefa: "conversar" }, data: { provedor: "simulado", modelo: "simulado", urlBase: "", chave: null } });
    limparCacheIA();
  }
});

test("várias mensagens seguidas recebem uma resposta só", async () => {
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 200 });
  await novoLead();
  await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
  await at.receber(USU, USU, TEL, { texto: "tudo bem?", tipo: "texto" });
  await at.receber(USU, USU, TEL, { texto: "queria informação", tipo: "texto" });
  await espera(500); await aguardar();
  assert.equal(wa.enviados.length, 1);
});

test("modo manutenção: a resposta da IA fica guardada e sai depois (decisão #103)", async () => {
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 100 });
  await novoLead();
  await prisma.manutencao.upsert({ where: { id: "geral" }, create: { id: "geral", ligada: true }, update: { ligada: true } });
  limparCacheManutencao();
  try {
    await at.receber(USU, USU, TEL, { texto: "Oi, quanto custa?", tipo: "texto" });
    await espera(400);
    assert.equal(wa.enviados.length, 0);
    assert.equal(at.pendentes(), 1);
  } finally {
    await prisma.manutencao.update({ where: { id: "geral" }, data: { ligada: false } });
    limparCacheManutencao();
  }
  await espera(300); await aguardar();
  assert.equal(wa.enviados.length, 1);
});

test("objeção marca o status Objeção", async () => {
  const l = await novoLead({ status: StatusLead.EM_CONVERSA });
  await at.receber(USU, USU, TEL, { texto: "Achei caro", tipo: "texto" });
  await aguardar();
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).status, StatusLead.OBJECAO);
});

test("não sabe responder: diz que vai confirmar, NÃO pausa e avisa o usuário (decisão #127)", async () => {
  const l = await novoLead();
  await at.receber(USU, USU, TEL, { texto: "Quanto custa a limpeza de pele?", tipo: "texto" });
  await aguardar();
  assert.match(wa.enviados[0]!.conteudo.texto, /confirmar/);
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
  assert.equal(lead.iaPausada, false);
  assert.equal(avisos.length, 1);
  // Continua: a próxima mensagem é respondida
  await at.receber(USU, USU, TEL, { texto: "Oi?", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 2);
  assert.equal((await msgs(l.id)).length, 4);
});

test("não sabe responder: 1 aviso por mensagem do lead; pergunta nova avisa de novo (decisão #422)", async () => {
  const l = await novoLead();
  await at.receber(USU, USU, TEL, { texto: "Quanto custa a limpeza de pele?", tipo: "texto" });
  await aguardar();
  assert.equal(avisos.length, 1);
  // A mesma mensagem processada de novo (repetição) NÃO avisa outra vez
  const m = (await msgs(l.id)).find((x) => x.autor === AutorMensagem.LEAD)!;
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).avisoNaoSeiMensagemId, m.id);
  const rep = await prisma.lead.updateMany({ where: { id: l.id, OR: [{ avisoNaoSeiMensagemId: null }, { avisoNaoSeiMensagemId: { not: m.id } }] }, data: { avisoNaoSeiMensagemId: m.id } });
  assert.equal(rep.count, 0, "a reserva da mesma mensagem não passa duas vezes");
  // Pergunta nova que a IA também não sabe: avisa da nova mensagem, 1 vez
  await at.receber(USU, USU, TEL, { texto: "E o preço do peeling?", tipo: "texto" });
  await aguardar();
  assert.equal(avisos.length, 2, "mensagem nova = novo aviso");
  // Mensagem que a IA sabe responder não avisa
  await at.receber(USU, USU, TEL, { texto: "Oi, tudo bem?", tipo: "texto" });
  await aguardar();
  assert.equal(avisos.length, 2);
  assert.equal(wa.enviados.length, 3, "a IA respondeu as três");
});

test("SAIR, IA desligada e venda concluída não mudam pela IA", async () => {
  await novoLead({ status: StatusLead.PEDIU_SAIR });
  await at.receber(USU, USU, TEL, { texto: "SAIR", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 0);

  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.usuario.update({ where: { id: USU }, data: { iaConversas: false } });
  await novoLead();
  await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 0, "IA desligada na conta");

  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.usuario.update({ where: { id: USU }, data: { iaConversas: true } });
  const l = await novoLead({ status: StatusLead.VENDA_CONCLUIDA });
  await at.receber(USU, USU, TEL, { texto: "Quero agendar outra sessão", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 1);
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).status, StatusLead.VENDA_CONCLUIDA, "só o usuário marca venda");
});

test("áudio: pede para escrever e avisa o usuário, sem chamar a IA", async () => {
  await novoLead();
  const antes = await prisma.usoIA.count({ where: { usuarioId: USU } });
  await at.receber(USU, USU, TEL, { texto: "", tipo: "audio" });
  await aguardar();
  assert.equal(wa.enviados[0]!.conteudo.texto, TEXTO_AUDIO);
  assert.equal(avisos.length, 1);
  assert.equal(await prisma.usoIA.count({ where: { usuarioId: USU } }), antes);
});

test("áudio e a IA para de atender durante a espera: o dono recebe o 'lead respondeu' (decisão #439)", async () => {
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 200, notificar: async (_p, t) => { avisos.push(t); } });
  await prisma.avisoEnviado.deleteMany({ where: { usuarioId: USU } });
  const l = await novoLead();
  await at.receber(USU, USU, TEL, { texto: "", tipo: "audio" });
  // O dono pausa a conversa antes de a IA responder: o aviso de áudio não sai
  await prisma.lead.update({ where: { id: l.id }, data: { iaPausada: true, iaPausaMotivo: "dono assumiu" } });
  await espera(400); await aguardar();
  assert.equal(wa.enviados.length, 0, "a IA não pediu para escrever");
  assert.equal(avisos.filter((t) => t.includes("respondeu: (áudio)")).length, 1, "o dono soube da mensagem");
  assert.equal(avisos.filter((t) => t.includes("mandou um áudio")).length, 0);
});

test("imagem vai para a IA", async () => {
  await novoLead();
  let baixou = false;
  await at.receber(USU, USU, TEL, { texto: "", tipo: "imagem", baixarImagem: async () => { baixou = true; return { tipo: "image/png", base64: "iVBORw0KGgo=" }; } });
  await aguardar();
  assert.equal(baixou, true);
  assert.equal(wa.enviados.length, 1);
});

test(`limite de ${MAX_IA_DIA} respostas da IA por dia: pausa e avisa`, async () => {
  const l = await novoLead();
  await prisma.mensagem.createMany({ data: Array.from({ length: MAX_IA_DIA }, () => ({ leadId: l.id, autor: AutorMensagem.IA, texto: "ok" })) });
  await at.receber(USU, USU, TEL, { texto: "Mais uma pergunta", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 0);
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
  assert.equal(lead.iaPausaMotivo, MOTIVO_LIMITE);
  assert.equal(avisos.length, 1);
});

test("limite da conta (decisão #272): o dono escolhe o limite; padrão 30; fora da faixa volta a 30", async () => {
  assert.equal(limiteDaFicha(undefined), 30);
  assert.equal(limiteDaFicha(5), 30);
  assert.equal(limiteDaFicha(500), 30);
  assert.equal(limiteDaFicha(60), 60);
  // Com limite 10 na conta, 10 respostas já pausam
  await prisma.fichaEmpresa.update({ where: { empresaId: EMP }, data: { limiteIaDia: 10 } });
  try {
    const l = await novoLead();
    await prisma.mensagem.createMany({ data: Array.from({ length: 10 }, () => ({ leadId: l.id, autor: AutorMensagem.IA, texto: "ok" })) });
    await at.receber(USU, USU, TEL, { texto: "Mais uma", tipo: "texto" });
    await aguardar();
    assert.equal(wa.enviados.length, 0);
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
    assert.equal(lead.iaPausaMotivo, motivoLimite(10));
  } finally { await prisma.fichaEmpresa.update({ where: { empresaId: EMP }, data: { limiteIaDia: 30 } }); }
});

test("pausa pelo limite volta sozinha no dia seguinte e responde o lead que ficou esperando; assumida não volta", async () => {
  assert.ok(ehMotivoLimite(MOTIVO_LIMITE) && ehMotivoLimite(motivoLimite(77)) && !ehMotivoLimite(MOTIVO_ASSUMIDA));
  // Ontem: 30 respostas da IA; hoje nenhuma. A última mensagem é do lead.
  const ontem = new Date(Date.now() - 26 * 3600_000);
  const l = await novoLead({ iaPausada: true, iaPausaMotivo: MOTIVO_LIMITE });
  await prisma.mensagem.createMany({ data: Array.from({ length: MAX_IA_DIA }, () => ({ leadId: l.id, autor: AutorMensagem.IA, texto: "ok", criadoEm: ontem })) });
  await prisma.mensagem.create({ data: { leadId: l.id, autor: AutorMensagem.LEAD, texto: "Oi, e aí?" } });
  // Outra conversa pausada pelo limite que ainda está no limite de hoje: não volta
  const l2 = await prisma.lead.create({ data: { codigo: "TCV2", nome: "João", telefone: "5511990002222", usuarioId: USU, empresaId: EMP, codigoUsuario: "TCU", codigoEmpresa: "TCE", iaPausada: true, iaPausaMotivo: MOTIVO_LIMITE } });
  await prisma.mensagem.createMany({ data: Array.from({ length: MAX_IA_DIA }, () => ({ leadId: l2.id, autor: AutorMensagem.IA, texto: "ok" })) });
  // Conversa assumida: não volta
  const l3 = await prisma.lead.create({ data: { codigo: "TCV3", nome: "Ana", telefone: "5511990003333", usuarioId: USU, empresaId: EMP, codigoUsuario: "TCU", codigoEmpresa: "TCE", iaPausada: true, iaPausaMotivo: MOTIVO_ASSUMIDA } });
  try {
    await at.retomarPausadasPeloLimite();
    const a = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
    assert.equal(a.iaPausada, false);
    assert.equal(a.iaPausaMotivo, null);
    assert.ok(a.respostaPendenteDesde, "o lead que ficou esperando entra na fila de resposta");
    assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l2.id } })).iaPausada, true);
    assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l3.id } })).iaPausada, true);
  } finally { await aguardar(); await prisma.lead.deleteMany({ where: { id: { in: [l.id, l2.id, l3.id] } } }); }
});

test("conversa longa: as mensagens antigas entram no resumo", async () => {
  const l = await novoLead();
  const base = Date.now() - 3600_000;
  await prisma.mensagem.createMany({ data: Array.from({ length: 24 }, (_, i) => ({ leadId: l.id, autor: i % 2 ? AutorMensagem.IA : AutorMensagem.LEAD, texto: `mensagem ${i}`, criadoEm: new Date(base + i * 1000) })) });
  await at.receber(USU, USU, TEL, { texto: "E aí?", tipo: "texto" });
  await aguardar();
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
  assert.match(lead.resumoConversa, /Resumo simulado/);
  assert.ok(lead.resumidoAte);
});

test("usuário escreve: envia e guarda, e a IA continua ativa (só \"Assumir conversa\" pausa)", async () => {
  const l = await novoLead({ naoLidas: 3 });
  const r = await at.enviarManual(l.id, USU, "Olá Maria, aqui é o Vendedor!");
  assert.equal(r.ok, true);
  assert.equal(wa.enviados[0]!.conteudo.texto, "Olá Maria, aqui é o Vendedor!");
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
  assert.equal(lead.iaPausada, false, "escrever não pausa a IA");
  assert.equal(lead.iaPausaMotivo, null);
  assert.equal(lead.naoLidas, 0);
  assert.equal((await msgs(l.id))[0]!.autor, AutorMensagem.USUARIO);
  assert.equal((await at.enviarManual(l.id, "outro-usuario", "oi")).ok, false, "só o dono envia");
  wa.conectadoAgora = false;
  assert.match((await at.enviarManual(l.id, USU, "oi")).mensagem, /desconectado/);
});

test("campanha enviada entra no histórico; mensagens com mais de 365 dias são apagadas", async () => {
  const l = await novoLead();
  await at.registrarCampanha(l.id, { texto: "Oi Maria, tudo bem?" });
  await prisma.mensagem.create({ data: { leadId: l.id, autor: AutorMensagem.LEAD, texto: "antiga", criadoEm: new Date(Date.now() - 366 * 86400_000) } });
  await at.limparAntigas();
  const m = await msgs(l.id);
  assert.deepEqual(m.map((x) => [x.autor, x.texto]), [[AutorMensagem.CAMPANHA, "Oi Maria, tudo bem?"]]);
});

// ===== Resposta pendente (decisão #127) =====

test("a resposta fica pendente no banco e fecha depois de responder", async () => {
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 150 });
  const l = await novoLead();
  await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
  const pendente = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
  assert.ok(pendente.respostaPendenteDesde && pendente.responderEm, "pendência gravada");
  await espera(300); await aguardar();
  assert.equal(wa.enviados.length, 1);
  const depois = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
  assert.equal(depois.respostaPendenteDesde, null);
  assert.equal(depois.responderEm, null);
});

test("serviço reiniciado: a varredura responde o que ficou pendente", async () => {
  const l = await novoLead();
  await prisma.mensagem.create({ data: { leadId: l.id, autor: AutorMensagem.LEAD, texto: "Oi, ainda está aí?" } });
  await prisma.lead.update({ where: { id: l.id }, data: { respostaPendenteDesde: new Date(Date.now() - 60_000), responderEm: new Date(Date.now() - 1_000) } });
  // Atendente novo (sem timers, como depois de um reinício)
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 0 });
  await at.varrerPendentes();
  await aguardar();
  assert.equal(wa.enviados.length, 1);
});

test("teto de espera: mensagens seguidas não adiam além de 30 s desde a primeira", async () => {
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 60_000 });
  const l = await novoLead();
  await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
  const p = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
  assert.ok(p.responderEm!.getTime() - p.respostaPendenteDesde!.getTime() <= TETO_ESPERA_MS);
  at.parar();
});

test("WhatsApp desconectado: a resposta continua pendente e sai quando reconecta", async () => {
  const l = await novoLead();
  wa.conectadoAgora = false;
  await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
  await espera(200);
  assert.equal(wa.enviados.length, 0);
  assert.ok((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).respostaPendenteDesde, "continua pendente");
  wa.conectadoAgora = true;
  await at.aoConectar(USU);
  await aguardar();
  assert.equal(wa.enviados.length, 1);
  at.parar();
});

test("envio falhou uma vez: tenta de novo e entrega", async () => {
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 0, reenvioMs: 10 });
  await novoLead();
  wa.falharEnvios = 1;
  await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 1);
});

test("IA falhou 3 vezes: manda a mensagem reserva e avisa o usuário", async () => {
  await prisma.configIA.update({ where: { tarefa: "conversar" }, data: { provedor: "anthropic", modelo: "claude-haiku-5-5", chave: null } });
  const global = await prisma.configIA.findUnique({ where: { tarefa: "_anthropic" } });
  if (global) await prisma.configIA.delete({ where: { tarefa: "_anthropic" } });
  try {
    at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 0, esperaTentativaMs: () => 30, notificar: async (_p, t) => { avisos.push(t); } });
    const l = await novoLead();
    await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
    for (let i = 0; i < 50 && wa.enviados.length === 0; i++) await espera(50);
    await aguardar();
    assert.equal(wa.enviados.length, 1);
    assert.equal(wa.enviados[0]!.conteudo.texto, TEXTO_RESERVA);
    assert.ok(avisos.some((a) => a.includes("3 tentativas")), "usuário avisado");
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
    assert.equal(lead.respostaPendenteDesde, null, "pendência fechada");
    assert.equal(lead.iaPausada, false);
  } finally {
    await prisma.configIA.update({ where: { tarefa: "conversar" }, data: { provedor: "simulado", modelo: "simulado", chave: null } });
    if (global) await prisma.configIA.create({ data: global });
  }
});

test("lead achado com ou sem o 9º dígito", async () => {
  await novoLead({ telefone: "5511990001111" });
  await at.receber(USU, USU, "551190001111", { texto: "Oi", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados.length, 1);
});

test("usuário escreve à mão: a resposta pendente da IA é cancelada", async () => {
  at = new Atendente(wa, pino({ level: "silent" }), { pastaArquivos: "/tmp", esperaMs: () => 200 });
  const l = await novoLead();
  await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto" });
  await at.enviarManual(l.id, USU, "Oi, aqui é o vendedor");
  await espera(400); await aguardar();
  assert.equal(wa.enviados.length, 1, "só a mensagem manual");
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).respostaPendenteDesde, null);
});

test("contato LID: a resposta vai para o endereço de onde ele escreveu (decisão #129)", async () => {
  const l = await novoLead();
  const LID = "123456789012345@lid";
  await at.receber(USU, USU, TEL, { texto: "Oi", tipo: "texto", jid: LID });
  await aguardar();
  assert.equal(wa.enviados.length, 1);
  assert.equal(wa.enviados[0]!.jid, LID, "a IA responde no endereço LID");
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).jidWhatsapp, LID);
  // A mensagem escrita pelo usuário também vai para o LID
  await at.enviarManual(l.id, USU, "Aqui é o vendedor");
  assert.equal(wa.enviados[1]!.jid, LID);
  // Se depois ele escrever pelo número normal, volta a responder no telefone
  await prisma.lead.update({ where: { id: l.id }, data: { iaPausada: false, iaPausaMotivo: null } });
  await at.receber(USU, USU, TEL, { texto: "Oi de novo", tipo: "texto" });
  await aguardar();
  assert.equal(wa.enviados[2]!.jid, `${TEL}@s.whatsapp.net`);
});

// ===== Ponto Leads ligado/desligado pelo Super Admin (decisão #149) =====
async function leadsLigado(v: boolean) {
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { iaLeadsLigada: v }, create: { id: "config", iaLeadsLigada: v } });
  limparCacheIA();
}

test("ponto Leads desligado pelo Super Admin: a IA não responde; ao religar responde quem ficou esperando, uma vez só (decisão #149)", async () => {
  const antes = (await prisma.configVenda.findUnique({ where: { id: "config" } }))?.iaLeadsLigada ?? true;
  const l = await novoLead({ status: StatusLead.EM_CONVERSA });
  await leadsLigado(false);
  try {
    await at.receber(USU, USU, TEL, { texto: "Oi, quero saber mais", tipo: "texto" });
    await aguardar();
    assert.equal(wa.enviados.length, 0, "IA desligada pela plataforma");
    assert.deepEqual((await msgs(l.id)).map((x) => x.autor), [AutorMensagem.LEAD]);
    // enquanto está desligado, religar "à força" não responde
    await at.religouLeads(); await aguardar();
    assert.equal(wa.enviados.length, 0);
    // o Super Admin liga: a IA responde quem ficou esperando
    await leadsLigado(true);
    await at.religouLeads(); await aguardar();
    assert.equal(wa.enviados.length, 1, "respondeu quem ficou esperando");
    assert.deepEqual((await msgs(l.id)).map((x) => x.autor), [AutorMensagem.LEAD, AutorMensagem.IA]);
    // religar de novo não responde duas vezes (o último recado já é da IA)
    await at.religouLeads(); await aguardar();
    assert.equal(wa.enviados.length, 1);
  } finally {
    await leadsLigado(antes);
  }
});

test("ao religar o ponto Leads, lead com a IA desligada na conta ou conversa assumida NÃO é respondido", async () => {
  const antes = (await prisma.configVenda.findUnique({ where: { id: "config" } }))?.iaLeadsLigada ?? true;
  const assumido = await novoLead({ status: StatusLead.EM_CONVERSA, iaPausada: true, iaPausaMotivo: MOTIVO_ASSUMIDA });
  await leadsLigado(false);
  try {
    await at.receber(USU, USU, TEL, { texto: "Oi, tem alguém aí?", tipo: "texto" });
    await aguardar();
    await leadsLigado(true);
    await at.religouLeads(); await aguardar();
    assert.equal(wa.enviados.length, 0, "conversa assumida pelo usuário continua com ele");
    assert.deepEqual((await msgs(assumido.id)).map((x) => x.autor), [AutorMensagem.LEAD]);
    await prisma.lead.update({ where: { id: assumido.id }, data: { iaPausada: false, iaPausaMotivo: null } });
    await prisma.usuario.update({ where: { id: USU }, data: { iaConversas: false } });
    await at.religouLeads(); await aguardar();
    assert.equal(wa.enviados.length, 0, "IA desligada na conta do usuário continua valendo");
  } finally {
    await leadsLigado(antes);
  }
});

// ===== Conta sem acesso (decisão #158 — S2c do Módulo 1) =====
const barrarConta: Record<string, () => Promise<unknown>> = {
  "plano vencido": () => prisma.empresa.update({ where: { id: EMP }, data: { expiraEm: new Date("2026-01-01") } }),
  "empresa inativa": () => prisma.empresa.update({ where: { id: EMP }, data: { ativa: false } }),
  "usuário bloqueado": () => prisma.usuario.update({ where: { id: USU }, data: { status: "BLOQUEADO" } }),
};
const liberarConta = async () => {
  await prisma.empresa.update({ where: { id: EMP }, data: { expiraEm: new Date("2030-01-01"), ativa: true } });
  await prisma.usuario.update({ where: { id: USU }, data: { status: "ATIVO" } });
};

for (const [nome, barrar] of Object.entries(barrarConta)) {
  test(`conta sem acesso (${nome}): a IA não responde e não avisa, mas o histórico é guardado; com o acesso de volta, responde`, async () => {
    const l = await novoLead({ status: StatusLead.EM_CONVERSA });
    await barrar();
    await at.receber(USU, USU, TEL, { texto: "Oi, quero saber mais", tipo: "texto" });
    await aguardar();
    assert.equal(wa.enviados.length, 0, "a IA não pode responder");
    assert.equal(avisos.length, 0, "conta barrada não recebe aviso");
    assert.equal((await msgs(l.id)).filter((m) => m.autor === AutorMensagem.LEAD).length, 1, "o histórico do lead é guardado");
    assert.equal((await msgs(l.id)).filter((m) => m.autor === AutorMensagem.IA).length, 0);
    await liberarConta();
    await at.receber(USU, USU, TEL, { texto: "Quero agendar para sábado", tipo: "texto" });
    await aguardar();
    assert.equal(wa.enviados.length, 1, "com o acesso de volta, a IA responde");
  });
}

test("guarda o código da mensagem no WhatsApp e começa em \"enviada\" (manual, campanha e sem código)", async () => {
  const l = await novoLead();
  wa.proximoId = "WA-MANUAL-1";
  assert.equal((await at.enviarManual(l.id, USU, "Mensagem com código")).ok, true);
  wa.proximoId = undefined;
  assert.equal((await at.enviarManual(l.id, USU, "Mensagem sem código")).ok, true);
  await at.registrarCampanha(l.id, { texto: "Campanha com código" }, null, USU, "WA-CAMP-1");
  const m = await msgs(l.id);
  const porTexto = (t: string) => m.find((x) => x.texto === t)!;
  assert.equal(porTexto("Mensagem com código").waId, "WA-MANUAL-1");
  assert.equal(porTexto("Mensagem com código").entrega, 1);
  assert.equal(porTexto("Mensagem sem código").waId, null);
  assert.equal(porTexto("Mensagem sem código").entrega, 0, "sem código: segue 0 (a tela mostra 1 ✓ cinza)");
  assert.equal(porTexto("Campanha com código").waId, "WA-CAMP-1");
  assert.equal(porTexto("Campanha com código").entrega, 1);
});

// ===== Áudio (v1.125.0): ouvir o áudio do lead, gravar no microfone, anexo "Encaminhada", expiração de 30 dias =====
import { execFileSync } from "node:child_process";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { DIAS_AUDIO } from "../src/conversas.js";

/** Áudio de teste de 1 segundo, feito pelo ffmpeg no formato pedido */
function audioDeTeste(formato: "webm" | "ogg" | "mp3") {
  const args = formato === "webm" ? ["-c:a", "libopus", "-f", "webm"] : formato === "ogg" ? ["-c:a", "libopus", "-f", "ogg"] : ["-c:a", "libmp3lame", "-f", "mp3"];
  return execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", ...args, "pipe:1"], { maxBuffer: 1 << 20 });
}
const temFfmpeg = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();
const apagarArquivos = async () => { for (const a of await prisma.arquivo.findMany({ where: { usuarioId: USU } })) rmSync(`/tmp/${a.id}`, { force: true }); await prisma.arquivo.deleteMany({ where: { usuarioId: USU } }); };

test("áudio do lead: o arquivo é guardado (M4A), com voz, duração e sem 'ouvido'", { skip: !temFfmpeg }, async () => {
  await novoLead();
  await at.receber(USU, USU, TEL, { texto: "", tipo: "audio", audio: { voz: true, segundos: 7, tamanho: 1000, baixar: async () => audioDeTeste("ogg") } });
  const m = (await prisma.mensagem.findMany({ where: { lead: { usuarioId: USU }, autor: AutorMensagem.LEAD } }))[0]!;
  assert.equal(m.tipo, "audio");
  assert.equal(m.voz, true, "gravado no microfone pelo lead");
  assert.equal(m.audioSeg, 7);
  assert.equal(m.ouvidoEm, null, "bolinha verde: ainda não ouvido");
  assert.ok(m.arquivoId);
  const a = await prisma.arquivo.findUniqueOrThrow({ where: { id: m.arquivoId! } });
  assert.equal(a.efemero, true, "arquivo de conversa: expira em 30 dias");
  assert.equal(a.tipo, "audio/mp4");
  assert.ok(existsSync(`/tmp/${a.id}`), "arquivo guardado na pasta da VPS");
  await apagarArquivos();
});

test("áudio do lead que não baixa: a mensagem fica registrada sem o arquivo", async () => {
  await novoLead();
  await at.receber(USU, USU, TEL, { texto: "", tipo: "audio", audio: { voz: false, segundos: 0, tamanho: 1000, baixar: async () => null } });
  const m = (await prisma.mensagem.findMany({ where: { lead: { usuarioId: USU }, autor: AutorMensagem.LEAD } }))[0]!;
  assert.equal(m.tipo, "audio");
  assert.equal(m.voz, false, "arquivo anexado pelo lead (não é gravação)");
  assert.equal(m.arquivoId, null);
});

test("áudio gravado no microfone: vai como mensagem de voz (sem 'Encaminhada') e a cópia guardada vira M4A", { skip: !temFfmpeg }, async () => {
  const l = await novoLead();
  const arq = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "voz.webm", tipo: "audio/webm", tamanho: 100, efemero: true } });
  writeFileSync(`/tmp/${arq.id}`, audioDeTeste("webm"));
  const r = await at.enviarManual(l.id, USU, "", arq.id, { gravado: true, audioSeg: 1 });
  assert.equal(r.ok, true, r.mensagem);
  const anexo = wa.enviados[0]!.conteudo.anexo!;
  assert.equal(anexo.mensagemDeVoz, true);
  assert.equal(anexo.encaminhada, false);
  assert.equal(anexo.tipo, "audio/ogg");
  const m = (await msgs(l.id))[0]!;
  assert.equal(m.voz, true);
  assert.equal(m.tipo, "audio");
  assert.ok((m.audioSeg ?? 0) >= 1);
  assert.equal((await prisma.arquivo.findUniqueOrThrow({ where: { id: arq.id } })).tipo, "audio/mp4", "webm trocado por M4A (toca no iPhone também)");
  assert.equal(existsSync(`/tmp/${arq.id}.voz.ogg`), false, "arquivo temporário apagado");
  await apagarArquivos();
});

test("áudio anexado: vai como mensagem de voz marcada 'Encaminhada', e a biblioteca não é apagada", { skip: !temFfmpeg }, async () => {
  const l = await novoLead();
  const arq = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "locucao.mp3", tipo: "audio/mpeg", tamanho: 100 } });
  const original = audioDeTeste("mp3");
  writeFileSync(`/tmp/${arq.id}`, original);
  const r = await at.enviarManual(l.id, USU, "", arq.id);
  assert.equal(r.ok, true, r.mensagem);
  const anexo = wa.enviados[0]!.conteudo.anexo!;
  assert.equal(anexo.mensagemDeVoz, true);
  assert.equal(anexo.encaminhada, true, "o lead vê 'Encaminhada': sabe que não foi gravado na hora");
  const m = (await msgs(l.id))[0]!;
  assert.equal(m.voz, false, "anexo: balão laranja na tela");
  assert.equal((await prisma.arquivo.findUniqueOrThrow({ where: { id: arq.id } })).tipo, "audio/mpeg", "arquivo da biblioteca não muda");
  assert.equal(readFileSync(`/tmp/${arq.id}`).equals(original), true, "arquivo da biblioteca fica como estava");
  await apagarArquivos();
});

test("áudio gravado sem ffmpeg não é enviado quebrado; anexo comum cai para arquivo", async () => {
  const l = await novoLead();
  const arq = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "x.mp3", tipo: "audio/mpeg", tamanho: 5 } });
  writeFileSync(`/tmp/${arq.id}`, Buffer.from("isto nao e audio"));
  // Conteúdo inválido faz o ffmpeg falhar (mesmo efeito de ffmpeg ausente)
  const anexado = await at.enviarManual(l.id, USU, "", arq.id);
  assert.equal(anexado.ok, true, "anexo comum segue como arquivo de áudio");
  assert.equal(wa.enviados[0]!.conteudo.anexo!.mensagemDeVoz, undefined);
  wa.enviados.length = 0;
  const gravado = await at.enviarManual(l.id, USU, "", arq.id, { gravado: true });
  assert.equal(gravado.ok, false);
  assert.match(gravado.mensagem, /preparar o áudio/);
  assert.equal(wa.enviados.length, 0);
  await apagarArquivos();
});

test("áudios com mais de 30 dias: o arquivo some, a mensagem fica; anexos da biblioteca ficam", async () => {
  const l = await novoLead();
  const velho = new Date(Date.now() - (DIAS_AUDIO + 1) * 86400_000);
  const efemeroVelho = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "voz.m4a", tipo: "audio/mp4", tamanho: 5, efemero: true, criadoEm: velho } });
  const efemeroNovo = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "voz.m4a", tipo: "audio/mp4", tamanho: 5, efemero: true } });
  const biblioteca = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "locucao.mp3", tipo: "audio/mpeg", tamanho: 5, criadoEm: velho } });
  for (const a of [efemeroVelho, efemeroNovo, biblioteca]) writeFileSync(`/tmp/${a.id}`, "x");
  await prisma.mensagem.create({ data: { leadId: l.id, autor: AutorMensagem.LEAD, tipo: "audio", arquivoId: efemeroVelho.id, voz: true } });
  await at.expirarAudios();
  assert.equal(await prisma.arquivo.findUnique({ where: { id: efemeroVelho.id } }), null);
  assert.equal(existsSync(`/tmp/${efemeroVelho.id}`), false, "arquivo apagado da VPS");
  assert.equal((await msgs(l.id))[0]!.arquivoId, null, "balão mostra 'áudio expirado'");
  assert.ok(await prisma.arquivo.findUnique({ where: { id: efemeroNovo.id } }), "áudio recente fica");
  assert.ok(await prisma.arquivo.findUnique({ where: { id: biblioteca.id } }), "biblioteca nunca é apagada");
  await apagarArquivos();
});
