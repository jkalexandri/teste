// Perfil do WhatsApp do lead (decisão #283): foto guardada na VPS e nome só quando estava em branco.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { atualizarPerfilDoLead, fotoIdDoLead, nomeDoPerfil, RENOVAR_FOTO_MS } from "../src/perfil-lead.js";

const EMP = "teste-perfil-emp", USU = "teste-perfil-usu";
const log = pino({ level: "silent" });
let pasta = "";
const FOTO = Buffer.from("jpeg-falso");

const novoLead = (extra: Record<string, unknown> = {}) =>
  prisma.lead.create({ data: { codigo: "TPF1", nome: "", telefone: "5511990003333", usuarioId: USU, empresaId: EMP, codigoUsuario: "TPU", codigoEmpresa: "TPE", ...extra } });
const ler = (id: string) => prisma.lead.findUniqueOrThrow({ where: { id } });
const opcoes = (agora?: Date) => ({ pastaArquivos: pasta, log, agora: agora ? () => agora : undefined });

before(async () => {
  pasta = mkdtempSync(join(tmpdir(), "perfil-"));
  await prisma.empresa.create({ data: { id: EMP, codigo: "TPE", nome: "Construtora Perfil", modulo: Modulo.INDIVIDUAL, pacote: "Teste", limiteUsuarios: 1, expiraEm: new Date("2030-01-01") } });
  await prisma.usuario.create({ data: { id: USU, codigo: "TPU", nome: "Vendedor", email: "perfil@teste.local", whatsapp: "(11) 97777-2222", cargo: Cargo.USUARIO, empresaId: EMP } });
});
beforeEach(async () => { await prisma.lead.deleteMany({ where: { usuarioId: USU } }); });
after(async () => {
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  rmSync(pasta, { recursive: true, force: true });
  await prisma.$disconnect();
});

test("nomeDoPerfil: aceita nome, recusa vazio e só números", () => {
  assert.equal(nomeDoPerfil("  Maria   Souza "), "Maria Souza");
  assert.equal(nomeDoPerfil(""), "");
  assert.equal(nomeDoPerfil(undefined), "");
  assert.equal(nomeDoPerfil("5511999998888"), "");
  assert.equal(nomeDoPerfil("😀"), "");
});

test("lead sem nome e com foto: preenche o nome e guarda a foto", async () => {
  const l = await novoLead();
  const r = await atualizarPerfilDoLead(l, { nomePerfil: "Maria Souza", buscarFoto: async () => FOTO }, opcoes());
  assert.deepEqual(r, { nome: true, foto: true });
  const d = await ler(l.id);
  assert.equal(d.nome, "Maria Souza");
  assert.equal(d.fotoId, fotoIdDoLead(l.id));
  assert.ok(d.fotoVerificadaEm);
  assert.deepEqual(readFileSync(join(pasta, d.fotoId!)), FOTO);
});

test("lead que já tem nome: o nome NUNCA é trocado", async () => {
  const l = await novoLead({ nome: "João Digitado" });
  const r = await atualizarPerfilDoLead(l, { nomePerfil: "Outro Nome" }, opcoes());
  assert.equal(r.nome, false);
  assert.equal((await ler(l.id)).nome, "João Digitado");
});

test("sem foto (privada): não grava foto e só adia a próxima tentativa", async () => {
  const l = await novoLead();
  const r = await atualizarPerfilDoLead(l, { buscarFoto: async () => null }, opcoes());
  assert.equal(r.foto, false);
  const d = await ler(l.id);
  assert.equal(d.fotoId, null);
  assert.ok(d.fotoVerificadaEm);
});

test("erro ao buscar a foto não derruba nada", async () => {
  const l = await novoLead();
  const r = await atualizarPerfilDoLead(l, { nomePerfil: "Ana", buscarFoto: async () => { throw new Error("401"); } }, opcoes());
  assert.deepEqual(r, { nome: true, foto: false });
  assert.equal((await ler(l.id)).nome, "Ana");
});

test("foto: só renova depois de 24 horas", async () => {
  const antes = new Date("2026-12-01T12:00:00Z");
  const l = await novoLead({ fotoVerificadaEm: antes, fotoId: "foto-antiga" });
  let chamadas = 0;
  const busca = async () => { chamadas++; return FOTO; };
  await atualizarPerfilDoLead(l, { buscarFoto: busca }, opcoes(new Date(antes.getTime() + RENOVAR_FOTO_MS - 60_000)));
  assert.equal(chamadas, 0);
  const r = await atualizarPerfilDoLead(l, { buscarFoto: busca }, opcoes(new Date(antes.getTime() + RENOVAR_FOTO_MS + 60_000)));
  assert.equal(chamadas, 1);
  assert.equal(r.foto, true);
  assert.ok(existsSync(join(pasta, fotoIdDoLead(l.id))));
});
