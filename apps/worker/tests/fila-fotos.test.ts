// Fila lenta de fotos (decisão #284): ritmo, teto diário, cessão às campanhas, pausa por erro e quem entra na fila.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { prisma, Cargo, Modulo, StatusCampanha, StatusWhatsapp } from "@filapro/db";
import { FilaFotos, INTERVALO_MAX_MS, PAUSA_ERRO_MS, RECONFERIR_MS, type ConsultorFotos } from "../src/fila-fotos.js";
import { fotoIdDoLead } from "../src/perfil-lead.js";

const EMP = "teste-fila-emp", USU = "teste-fila-usu";
const log = pino({ level: "silent" });
let pasta = "", agora = new Date("2026-12-04T15:00:00Z");
let consultas: string[] = [];
let modo: "foto" | "privada" | "erro" = "foto";
const consultor: ConsultorFotos = {
  conectado: () => true,
  async buscarFotoPerfil(_s, jid) {
    consultas.push(jid);
    if (modo === "erro") throw new Error("rate-overlimit");
    return modo === "foto" ? Buffer.from("jpeg") : null;
  },
};
const fila = (extra: { limiteDia?: number } = {}) => new FilaFotos(consultor, log, { pastaArquivos: pasta, agora: () => agora, sorteio: () => 1, ...extra });
let n = 0;
const lead = (extra: Record<string, unknown> = {}) =>
  prisma.lead.create({ data: { codigo: `TFF${++n}`, nome: "", telefone: `55119900${String(40000 + n)}`, usuarioId: USU, empresaId: EMP, codigoUsuario: "TFU", codigoEmpresa: "TFE", whatsappVerificadoEm: new Date("2026-12-01"), ...extra } });
const ler = (id: string) => prisma.lead.findUniqueOrThrow({ where: { id } });
const avanca = (ms: number) => { agora = new Date(agora.getTime() + ms); };

before(async () => {
  pasta = mkdtempSync(join(tmpdir(), "fila-fotos-"));
  await prisma.empresa.create({ data: { id: EMP, codigo: "TFE", nome: "Construtora Fila", modulo: Modulo.INDIVIDUAL, pacote: "Teste", limiteUsuarios: 1, expiraEm: new Date("2030-01-01") } });
  await prisma.usuario.create({ data: { id: USU, codigo: "TFU", nome: "Vendedor", email: "fila@teste.local", whatsapp: "(11) 97777-3333", cargo: Cargo.USUARIO, empresaId: EMP } });
  await prisma.whatsappSessao.create({ data: { id: USU, usuarioId: USU, apelido: "Principal", status: StatusWhatsapp.CONECTADO } as never });
});
beforeEach(async () => {
  await prisma.campanha.deleteMany({ where: { usuarioId: USU } });
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  consultas = []; modo = "foto"; agora = new Date("2026-12-04T15:00:00Z");
});
after(async () => {
  await prisma.campanha.deleteMany({ where: { usuarioId: USU } });
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.whatsappSessao.deleteMany({ where: { id: USU } });
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  rmSync(pasta, { recursive: true, force: true });
  await prisma.$disconnect();
});

test("busca a foto de lead com WhatsApp confirmado e guarda na VPS; só 1 por vez e respeitando o intervalo", async () => {
  const a = await lead(), b = await lead();
  const f = fila();
  assert.equal(await f.passo(), 1);
  assert.equal(await f.passo(), 0, "ainda dentro do intervalo de 20–40 s");
  avanca(INTERVALO_MAX_MS + 1000);
  assert.equal(await f.passo(), 1);
  assert.equal(consultas.length, 2);
  for (const l of [a, b]) { const d = await ler(l.id); assert.equal(d.fotoId, fotoIdDoLead(l.id)); assert.ok(existsSync(join(pasta, d.fotoId!))); }
  avanca(INTERVALO_MAX_MS + 1000);
  assert.equal(await f.passo(), 0, "ninguém mais na fila");
});

test("não entra na fila: sem WhatsApp confirmado, inativo, ou já verificado há pouco", async () => {
  await lead({ whatsappVerificadoEm: null });
  await lead({ ativo: false });
  await lead({ fotoVerificadaEm: new Date(agora.getTime() - 1000) });
  assert.equal(await fila().passo(), 0);
});

test("lead que nunca escreveu é reconferido depois de 30 dias; quem escreve fica com a conversa", async () => {
  const antigo = new Date(agora.getTime() - RECONFERIR_MS - 1000);
  await lead({ fotoVerificadaEm: antigo });
  await lead({ fotoVerificadaEm: antigo, ultimaMensagemEm: new Date() });
  assert.equal(await fila().passo(), 1);
});

test("conversa mais recente vai primeiro", async () => {
  const novo = await lead(), conversa = await lead({ ultimaMensagemEm: new Date("2026-12-03") });
  await fila().passo();
  assert.ok((await ler(conversa.id)).fotoVerificadaEm);
  assert.equal((await ler(novo.id)).fotoVerificadaEm, null);
});

test("foto privada: marca como verificado e não tenta de novo", async () => {
  modo = "privada";
  const l = await lead();
  const f = fila();
  assert.equal(await f.passo(), 1);
  const d = await ler(l.id);
  assert.equal(d.fotoId, null); assert.ok(d.fotoVerificadaEm);
  avanca(INTERVALO_MAX_MS + 1000);
  assert.equal(await f.passo(), 0);
});

test("campanha em andamento: a fila cede a vez", async () => {
  await lead();
  await prisma.campanha.create({ data: { usuarioId: USU, empresaId: EMP, assunto: "Camp", mensagem: "x", status: StatusCampanha.EM_ANDAMENTO, randomizar: false } });
  assert.equal(await fila().passo(), 0);
  assert.equal(consultas.length, 0);
});

test("erro do WhatsApp: pausa o número por 1 hora e o lead continua na fila (não é marcado)", async () => {
  modo = "erro";
  const l = await lead();
  const f = fila();
  assert.equal(await f.passo(), 0);
  assert.equal((await ler(l.id)).fotoVerificadaEm, null);
  modo = "foto"; avanca(PAUSA_ERRO_MS - 60_000);
  assert.equal(await f.passo(), 0, "ainda pausado");
  avanca(120_000);
  assert.equal(await f.passo(), 1);
  assert.ok((await ler(l.id)).fotoId);
});

test("teto diário por número", async () => {
  await lead(); await lead();
  const f = fila({ limiteDia: 1 });
  assert.equal(await f.passo(), 1);
  avanca(INTERVALO_MAX_MS + 1000);
  assert.equal(await f.passo(), 0, "teto do dia atingido");
  avanca(24 * 3600_000);
  assert.equal(await f.passo(), 1, "no dia seguinte volta");
});
