// Importação de leads com teste de WhatsApp (decisão #213): só entram os que têm WhatsApp; resultado e progresso; cache de 30 dias; WhatsApp desconectado.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo, StatusImportacao } from "@filapro/db";
import { VerificadorWhatsapp, ErroSemWhatsapp, LOTE_VERIFICACAO, type Consultor } from "../src/verificador-whatsapp.js";
import { ImportadorLeads, type ResultadoImportacao } from "../src/importacoes.js";

const EMP = "emp-imp", USU = "usu-imp";
const log = pino({ level: "silent" });
let conectado = true;
let consultas: string[][] = [];
let semWhats = new Set<string>();
let quebrar = false;
const consultor: Consultor = {
  conectado: (id) => conectado && (id === USU || id === USU + "-b"),
  verificarVarios: async (_id, tels) => { if (quebrar) throw new Error("caiu"); consultas.push(tels); return new Map(tels.map((t) => [t, !semWhats.has(t)])); },
};
const verificador = () => new VerificadorWhatsapp(consultor, log, { pausaMs: 0 });
const num = (n: number) => `5511990${String(n).padStart(6, "0")}`;
const novoJob = (linhas: { nome: string; telefone: string }[], extra: Record<string, unknown> = {}) =>
  prisma.importacaoLeads.create({ data: { atorId: USU, donoId: USU, origem: "colados", linhas, total: linhas.length, ...extra } });

before(async () => {
  await prisma.importacaoLeads.deleteMany({ where: { atorId: USU } });
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "IMP", nome: "Conta Import", modulo: Modulo.INDIVIDUAL, pacote: "Teste", limiteUsuarios: 1, expiraEm: new Date("2031-01-01") } });
  await prisma.usuario.create({ data: { id: USU, codigo: "IMPU", nome: "Importador", email: "imp@teste.local", cargo: Cargo.USUARIO, empresaId: EMP } });
});
beforeEach(async () => {
  conectado = true; consultas = []; semWhats = new Set(); quebrar = false;
  await prisma.importacaoLeads.deleteMany({ where: { atorId: USU } });
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.numeroWhatsapp.deleteMany({ where: { telefone: { startsWith: "5511990" } } });
});
after(async () => {
  await prisma.importacaoLeads.deleteMany({ where: { atorId: USU } });
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.numeroWhatsapp.deleteMany({ where: { telefone: { startsWith: "5511990" } } });
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("só entram os leads com WhatsApp; o relatório diz quantos entraram e quem ficou de fora", async () => {
  semWhats = new Set([num(2), num(4)]);
  const linhas = [1, 2, 3, 4, 5].map((n) => ({ nome: `Lead ${n}`, telefone: num(n) }));
  const job = await novoJob(linhas, { invalidos: 1 });
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.CONCLUIDA);
  const r = f.resultado as unknown as ResultadoImportacao;
  assert.equal(r.salvos, 3);
  assert.equal(r.semWhatsapp, 2);
  assert.deepEqual(r.listaSemWhatsapp.map((l) => l.nome).sort(), ["Lead 2", "Lead 4"]);
  assert.equal(f.verificados, 5);
  const leads = await prisma.lead.findMany({ where: { usuarioId: USU }, orderBy: { nome: "asc" } });
  assert.deepEqual(leads.map((l) => l.nome), ["Lead 1", "Lead 3", "Lead 5"]);
  assert.ok(leads.every((l) => l.whatsappVerificadoEm), "os leads guardam a marca de WhatsApp verificado");
  assert.deepEqual(f.linhas, [], "as linhas são apagadas ao terminar");
});

test("o teste é feito em lotes (nunca todos de uma vez)", async () => {
  const linhas = Array.from({ length: LOTE_VERIFICACAO * 2 + 5 }, (_, i) => ({ nome: `L${i}`, telefone: num(100 + i) }));
  const job = await novoJob(linhas);
  await new ImportadorLeads(log, verificador()).processar(job.id);
  assert.equal(consultas.length, 3);
  assert.ok(consultas.every((c) => c.length <= LOTE_VERIFICACAO));
  assert.equal(await prisma.lead.count({ where: { usuarioId: USU } }), linhas.length);
});

test("número já testado nos últimos 30 dias não é consultado de novo (cache)", async () => {
  const linhas = [{ nome: "A", telefone: num(201) }, { nome: "B", telefone: num(202) }];
  await new ImportadorLeads(log, verificador()).processar((await novoJob(linhas)).id);
  assert.equal(consultas.flat().length, 2);
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  consultas = [];
  await new ImportadorLeads(log, verificador()).processar((await novoJob([{ nome: "A2", telefone: num(201) }, { nome: "C", telefone: num(203) }])).id);
  assert.deepEqual(consultas.flat(), [num(203)], "só o número novo é consultado");
  // Cache vencido (mais de 30 dias): consulta de novo
  await prisma.numeroWhatsapp.update({ where: { telefone: num(201) }, data: { verificadoEm: new Date(Date.now() - 31 * 24 * 3600_000) } });
  consultas = [];
  await new ImportadorLeads(log, verificador()).processar((await novoJob([{ nome: "A3", telefone: num(201) }])).id);
  assert.deepEqual(consultas.flat(), [num(201)]);
});

test("resultado do cache também vale para quem NÃO tem WhatsApp", async () => {
  semWhats = new Set([num(301)]);
  await new ImportadorLeads(log, verificador()).processar((await novoJob([{ nome: "Sem", telefone: num(301) }])).id);
  consultas = [];
  const job = await novoJob([{ nome: "Sem", telefone: num(301) }]);
  await new ImportadorLeads(log, verificador()).processar(job.id);
  assert.equal(consultas.length, 0);
  const r = (await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } })).resultado as unknown as ResultadoImportacao;
  assert.equal(r.semWhatsapp, 1);
  assert.equal(r.salvos, 0);
});

test("WhatsApp desconectado: a importação PAUSA (não dá erro), guarda tudo e continua sozinha quando o WhatsApp conectar", async () => {
  conectado = false;
  const job = await novoJob([{ nome: "X", telefone: num(401) }]);
  const imp = new ImportadorLeads(log, verificador());
  await imp.processar(job.id);
  let f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.VERIFICANDO);
  assert.equal(f.pausada, true);
  assert.match(f.aviso ?? "", /WhatsApp não está conectado/);
  assert.equal(await prisma.lead.count({ where: { usuarioId: USU } }), 0);
  // ainda sem WhatsApp: a varredura não mexe nela
  await imp.processarPendentes();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(consultas.length, 0);
  assert.equal((await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } })).pausada, true);
  // o WhatsApp conecta: a importação continua SOZINHA, sem importar de novo
  conectado = true;
  await imp.processar(job.id);
  f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.CONCLUIDA);
  assert.equal(await prisma.lead.count({ where: { usuarioId: USU } }), 1);
});

test("WhatsApp cai no meio do teste: o que já foi liberado fica, o resto espera pausado (nada se perde)", async () => {
  const linhas = Array.from({ length: 150 }, (_, i) => ({ nome: `Q${i}`, telefone: num(900 + i) }));
  const job = await novoJob(linhas);
  let chamadas = 0;
  const cai: Consultor = { conectado: (id) => id === USU, verificarVarios: async (_i, tels) => { if (++chamadas > 5) throw new Error("caiu"); return new Map(tels.map((t) => [t, true])); } };
  await new ImportadorLeads(log, new VerificadorWhatsapp(cai, log, { pausaMs: 0 })).processar(job.id);
  const f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.VERIFICANDO);
  assert.equal(f.pausada, true);
  assert.equal(f.liberados, 100, "o 1º grupo de 100 já foi liberado");
  assert.equal((f.linhas as unknown[]).length, 50, "só o que falta fica guardado");
  assert.equal(await prisma.lead.count({ where: { usuarioId: USU } }), 100);
});

test("progressivo: os leads são liberados a cada grupo testado, com os contadores certos", async () => {
  semWhats = new Set([num(1001), num(1149)]);
  const linhas = Array.from({ length: 150 }, (_, i) => ({ nome: `P${i}`, telefone: num(1000 + i) }));
  const job = await novoJob(linhas, { invalidos: 3 });
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.CONCLUIDA);
  assert.equal(f.liberados, 148);
  assert.equal(f.descartados, 3 + 2, "inválidos + sem WhatsApp");
  assert.equal(f.verificados, 150);
});

test("quem já era lead continua sendo contado como 'já estava na lista' (e não é consultado só por isso)", async () => {
  await prisma.lead.create({ data: { codigo: "TIMP1", nome: "Já tinha", telefone: num(601), usuarioId: USU, empresaId: EMP, codigoUsuario: "IMPU" } });
  const job = await novoJob([{ nome: "Já tinha", telefone: num(601) }, { nome: "Novo", telefone: num(602) }]);
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const r = (await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } })).resultado as unknown as ResultadoImportacao;
  assert.equal(r.salvos, 1);
  assert.equal(r.jaEram, 1);
});

test("um pedido concluído não é processado de novo", async () => {
  const job = await novoJob([{ nome: "Um", telefone: num(701) }]);
  const imp = new ImportadorLeads(log, verificador());
  await imp.processar(job.id);
  consultas = [];
  await imp.processar(job.id);
  assert.equal(consultas.length, 0);
  assert.equal(await prisma.lead.count({ where: { usuarioId: USU } }), 1);
});

test("Verificador: ErroSemWhatsapp é o erro quando não há número conectado", async () => {
  conectado = false;
  await assert.rejects(() => verificador().verificar(USU, [num(801)]), ErroSemWhatsapp);
});

test("teto diário: testa só o que cabe, espera o dia seguinte e termina sem repetir os já testados (Módulo 5, A3)", async () => {
  const { agoraSP } = await import("@filapro/db/src/envio.ts");
  await prisma.whatsappSessao.deleteMany({ where: { id: USU } });
  await prisma.whatsappSessao.create({ data: { id: USU, usuarioId: USU, status: "CONECTADO", consultasDia: agoraSP(new Date()).data, consultasQtd: 490 } });
  const linhas = Array.from({ length: 30 }, (_, i) => ({ nome: `L${i}`, telefone: num(100 + i) }));
  const job = await novoJob(linhas);
  const imp = new ImportadorLeads(log, verificador());
  await imp.processar(job.id);
  let j = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(j.status, StatusImportacao.VERIFICANDO);
  assert.ok(j.aguardaAte && j.aguardaAte.getTime() > Date.now());
  assert.match(j.aviso ?? "", /Limite de testes de WhatsApp do dia/);
  assert.equal(consultas.flat().length, 10); // só os 10 que cabiam
  assert.equal(j.liberados, 10, "os 10 já testados ficam liberados sem esperar o dia seguinte");
  assert.equal(await prisma.lead.count({ where: { usuarioId: USU } }), 10);
  // o sistema não o retoma antes da hora
  await imp.processarPendentes();
  await new Promise((r) => setTimeout(r, 400)); // a varredura processa em segundo plano
  assert.equal(consultas.flat().length, 10);
  // chega o dia seguinte: o contador zera e só os 20 que faltam são testados
  await prisma.whatsappSessao.update({ where: { id: USU }, data: { consultasDia: "2000-01-01" } });
  await prisma.importacaoLeads.update({ where: { id: job.id }, data: { aguardaAte: new Date(Date.now() - 1000) } });
  await imp.processar(job.id);
  j = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(j.status, StatusImportacao.CONCLUIDA);
  assert.equal(consultas.flat().length, 30); // 10 + 20, nenhum repetido
  assert.equal(((j.resultado ?? {}) as ResultadoImportacao).salvos, 30);
  await prisma.whatsappSessao.deleteMany({ where: { id: USU } });
});

test("uma importação por vez por dono: a mais nova espera a mais antiga (Módulo 5, A3)", async () => {
  const a = await novoJob([{ nome: "A", telefone: num(200) }], { aguardaAte: new Date(Date.now() + 3600_000) });
  const b = await novoJob([{ nome: "B", telefone: num(201) }]);
  await new ImportadorLeads(log, verificador()).processar(b.id);
  const jb = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: b.id } });
  assert.equal(jb.status, StatusImportacao.VERIFICANDO);
  assert.match(jb.aviso ?? "", /Na fila/);
  assert.equal(consultas.length, 0);
  void a;
});

test("cadastros simultâneos não passam do limite de leads da conta (Módulo 5, M2)", async () => {
  await prisma.empresa.update({ where: { id: EMP }, data: { limiteLeads: 10 } });
  try {
    const ator = { id: USU, cargo: Cargo.USUARIO, empresaId: EMP, empresa: { modulo: Modulo.INDIVIDUAL } };
    const { adicionarLeads } = await import("@filapro/db/src/leads.ts");
    const lote = (ini: number) => Array.from({ length: 8 }, (_, i) => ({ nome: `S${ini + i}`, telefone: num(ini + i) }));
    const [a, b] = await Promise.all([adicionarLeads(ator, USU, lote(300), { pacoteId: null }), adicionarLeads(ator, USU, lote(400), { pacoteId: null })]);
    const total = await prisma.lead.count({ where: { empresaId: EMP } });
    assert.equal(total, 10); // 8 + 2: o limite vale mesmo com dois cadastros ao mesmo tempo
    const acima = [a, b].reduce((s, r) => s + ("acimaDoLimite" in r ? r.acimaDoLimite : 0), 0);
    assert.equal(acima, 6);
  } finally {
    await prisma.empresa.update({ where: { id: EMP }, data: { limiteLeads: null } });
  }
});

test("os leads importados vão para o pacote da importação (Módulo 5, #355)", async () => {
  const pacote = await prisma.pacoteLeads.create({ data: { nome: "Feira de maio", usuarioId: USU, empresaId: EMP } });
  const job = await novoJob([{ nome: "P1", telefone: num(801) }, { nome: "P2", telefone: num(802) }], { pacoteId: pacote.id });
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const leads = await prisma.lead.findMany({ where: { telefone: { in: [num(801), num(802)] } }, select: { pacoteId: true } });
  assert.equal(leads.length, 2);
  assert.ok(leads.every((l) => l.pacoteId === pacote.id));
});

test("telefone que já é lead não muda de pacote ao ser importado de novo (Módulo 5, #355)", async () => {
  const antigo = await prisma.pacoteLeads.create({ data: { nome: "Antigo 901", usuarioId: USU, empresaId: EMP } });
  const novo = await prisma.pacoteLeads.create({ data: { nome: "Novo 901", usuarioId: USU, empresaId: EMP } });
  await prisma.lead.create({ data: { codigo: "TIMP9", nome: "Já tinha", telefone: num(901), usuarioId: USU, empresaId: EMP, codigoUsuario: "IMPU", pacoteId: antigo.id } });
  const job = await novoJob([{ nome: "Já tinha", telefone: num(901) }], { pacoteId: novo.id });
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const r = (await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } })).resultado as unknown as ResultadoImportacao;
  assert.equal(r.jaEram, 1);
  assert.equal((await prisma.lead.findFirstOrThrow({ where: { codigo: "TIMP9" } })).pacoteId, antigo.id);
});

test("pacote de outro usuário é recusado na importação (Módulo 5, #355)", async () => {
  const outro = await prisma.usuario.findFirst({ where: { id: { not: USU } }, select: { id: true, empresaId: true } });
  if (!outro) return;
  const alheio = await prisma.pacoteLeads.create({ data: { nome: "Alheio 1001", usuarioId: outro.id, empresaId: outro.empresaId } });
  try {
    const job = await novoJob([{ nome: "Q", telefone: num(1001) }], { pacoteId: alheio.id });
    await new ImportadorLeads(log, verificador()).processar(job.id);
    const f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
    assert.equal(f.status, StatusImportacao.ERRO);
    assert.match(f.erro ?? "", /Pacote de leads não encontrado/);
    assert.equal(await prisma.lead.count({ where: { telefone: num(1001) } }), 0);
  } finally { await prisma.pacoteLeads.delete({ where: { id: alheio.id } }); }
});

test("teto de um número: usa OUTRO WhatsApp conectado do dono para continuar a validação", async () => {
  const { agoraSP } = await import("@filapro/db/src/envio.ts");
  const hoje = agoraSP(new Date()).data;
  await prisma.whatsappSessao.deleteMany({ where: { id: { in: [USU, USU + "-b"] } } });
  await prisma.whatsappSessao.create({ data: { id: USU, usuarioId: USU, status: "CONECTADO", consultasDia: hoje, consultasQtd: 500 } });
  await prisma.whatsappSessao.create({ data: { id: USU + "-b", usuarioId: USU, status: "CONECTADO", ordem: 2 } });
  const job = await novoJob(Array.from({ length: 30 }, (_, i) => ({ nome: `B${i}`, telefone: num(1300 + i) })));
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.CONCLUIDA, "o 2º número fez o teste que o 1º não podia");
  assert.equal(f.liberados, 30);
  const b = await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: USU + "-b" } });
  assert.equal(b.consultasQtd, 30);
  await prisma.whatsappSessao.deleteMany({ where: { id: { in: [USU, USU + "-b"] } } });
});

test("esperando o dia seguinte: conectar um novo WhatsApp com teste sobrando retoma na hora; sem folga continua esperando", async () => {
  const { agoraSP } = await import("@filapro/db/src/envio.ts");
  const hoje = agoraSP(new Date()).data;
  await prisma.whatsappSessao.deleteMany({ where: { id: { in: [USU, USU + "-b"] } } });
  await prisma.whatsappSessao.create({ data: { id: USU, usuarioId: USU, status: "CONECTADO", consultasDia: hoje, consultasQtd: 500 } });
  const job = await novoJob(Array.from({ length: 20 }, (_, i) => ({ nome: `W${i}`, telefone: num(1400 + i) })));
  const imp = new ImportadorLeads(log, verificador());
  await imp.processar(job.id); // sem folga: pausa até amanhã
  let f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.ok(f.aguardaAte && f.liberados === 0);
  await imp.processar(job.id); // ainda sem folga: não mexe
  assert.equal(consultas.length, 0);
  await prisma.whatsappSessao.create({ data: { id: USU + "-b", usuarioId: USU, status: "CONECTADO", ordem: 2 } }); // chega um número novo
  await imp.processar(job.id);
  f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.CONCLUIDA);
  assert.equal(f.liberados, 20);
  await prisma.whatsappSessao.deleteMany({ where: { id: { in: [USU, USU + "-b"] } } });
});

test("pedido antigo esperando o dia (sem resultado): o que já está em cache é liberado agora, sem gastar teste", async () => {
  const { agoraSP } = await import("@filapro/db/src/envio.ts");
  await prisma.whatsappSessao.deleteMany({ where: { id: USU } });
  await prisma.whatsappSessao.create({ data: { id: USU, usuarioId: USU, status: "CONECTADO", consultasDia: agoraSP(new Date()).data, consultasQtd: 500 } });
  const linhas = Array.from({ length: 25 }, (_, i) => ({ nome: `A${i}`, telefone: num(1500 + i) }));
  // 15 deles já foram testados antes (cache) pelo sistema antigo; 10 faltam
  for (const l of linhas.slice(0, 15)) await prisma.numeroWhatsapp.create({ data: { telefone: l.telefone, tem: true, verificadoEm: new Date() } });
  const job = await novoJob(linhas, { aguardaAte: new Date(Date.now() + 6 * 3600_000), aviso: "Limite de testes de WhatsApp do dia atingido (antigo)" });
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.VERIFICANDO);
  assert.equal(f.liberados, 15, "os 15 já testados foram liberados");
  assert.equal((f.linhas as unknown[]).length, 10);
  assert.equal(consultas.length, 0, "nenhum teste novo (o teto do dia já acabou)");
  await prisma.whatsappSessao.deleteMany({ where: { id: USU } });
});

test("pacote da lista apagado no meio: a importação não se perde, vai para um pacote novo", async () => {
  const job = await novoJob([{ nome: "Z", telefone: num(1600) }, { nome: "Y", telefone: num(1601) }], { pacoteId: "pacote-que-nao-existe" });
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.CONCLUIDA);
  assert.equal(f.liberados, 2);
  const leads = await prisma.lead.findMany({ where: { usuarioId: USU }, include: { pacote: true } });
  assert.ok(leads.every((l) => /^Importação de /.test(l.pacote?.nome ?? "")), "os leads ficaram num pacote novo, nunca sem pacote");
});
