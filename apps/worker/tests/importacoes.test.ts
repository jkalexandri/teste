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
  conectado: (id) => conectado && id === USU,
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

test("WhatsApp desconectado: nada é importado e o pedido termina com a orientação para conectar", async () => {
  conectado = false;
  const job = await novoJob([{ nome: "X", telefone: num(401) }]);
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.ERRO);
  assert.match(f.erro ?? "", /WhatsApp não está conectado/);
  assert.equal(await prisma.lead.count({ where: { usuarioId: USU } }), 0);
});

test("WhatsApp cai no meio do teste: nada é salvo pela metade", async () => {
  quebrar = true;
  const job = await novoJob([{ nome: "X", telefone: num(501) }, { nome: "Y", telefone: num(502) }]);
  await new ImportadorLeads(log, verificador()).processar(job.id);
  const f = await prisma.importacaoLeads.findUniqueOrThrow({ where: { id: job.id } });
  assert.equal(f.status, StatusImportacao.ERRO);
  assert.match(f.erro ?? "", /desconectou/);
  assert.equal(await prisma.lead.count({ where: { usuarioId: USU } }), 0);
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
