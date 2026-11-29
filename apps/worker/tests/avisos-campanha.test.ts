// Avisos de início e de fim de campanha (decisão #197): vão para o WhatsApp que recebe os avisos, só de quem ligou o tipo.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { Avisador } from "../src/avisos.js";

const EMP = "emp-avc", DONO = "usu-avc", ADM = "adm-avc";
const log = pino({ level: "silent" });
let enviados: { para: string; texto: string }[] = [];
let av: Avisador;

before(async () => {
  await prisma.usuario.deleteMany({ where: { id: { in: [DONO, ADM] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "AVC", nome: "Empresa AVC", modulo: Modulo.EMPRESARIAL, pacote: "Teste", limiteUsuarios: 5, expiraEm: new Date("2030-01-01") } });
  await prisma.usuario.create({ data: { id: DONO, codigo: "AVCU", nome: "Vendedor", email: "avc-dono@teste.local", whatsapp: "(11) 90000-0001", numeroAvisos: "5511988887777", cargo: Cargo.USUARIO, empresaId: EMP } });
  await prisma.usuario.create({ data: { id: ADM, codigo: "AVCA", nome: "Chefe", email: "avc-adm@teste.local", whatsapp: "(11) 90000-0002", numeroAvisos: "5511977776666", cargo: Cargo.ADMIN_EMPRESA, empresaId: EMP } });
  av = new Avisador(log, { notificar: async (para, texto) => { enviados.push({ para, texto }); } });
});
beforeEach(async () => {
  enviados = [];
  await prisma.usuario.updateMany({ where: { id: { in: [DONO, ADM] } }, data: { avisoCampanhaInicio: false, avisoCampanhaFim: false, ultimoAvisoEm: null } });
});
after(async () => {
  await prisma.usuario.deleteMany({ where: { id: { in: [DONO, ADM] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("tipos desligados (padrão): nada é enviado", async () => {
  await av.avisarCampanha("INICIO", DONO, "começou");
  await av.avisarCampanha("FIM", DONO, "terminou");
  assert.equal(enviados.length, 0);
});

test("início ligado: o aviso vai na hora para o WhatsApp que recebe os avisos (não o do cadastro)", async () => {
  await prisma.usuario.update({ where: { id: DONO }, data: { avisoCampanhaInicio: true } });
  await av.avisarCampanha("INICIO", DONO, "▶️ começou");
  await av.avisarCampanha("FIM", DONO, "✅ terminou");
  assert.deepEqual(enviados, [{ para: "5511988887777", texto: "▶️ começou" }]);
});

test("fim ligado: só o aviso de fim sai", async () => {
  await prisma.usuario.update({ where: { id: DONO }, data: { avisoCampanhaFim: true } });
  await av.avisarCampanha("INICIO", DONO, "▶️ começou");
  await av.avisarCampanha("FIM", DONO, "✅ terminou");
  assert.deepEqual(enviados.map((e) => e.texto), ["✅ terminou"]);
});

test("os avisos de campanha saem na hora, mesmo logo depois de outro aviso (não entram no resumo de 10 minutos)", async () => {
  await prisma.usuario.update({ where: { id: DONO }, data: { avisoCampanhaInicio: true, avisoCampanhaFim: true, ultimoAvisoEm: new Date() } });
  await av.avisarCampanha("INICIO", DONO, "A");
  await av.avisarCampanha("FIM", DONO, "B");
  assert.deepEqual(enviados.map((e) => e.texto), ["A", "B"]);
});

test("Admin da Empresa que ligou o tipo recebe os avisos da equipe, com o nome do vendedor", async () => {
  await prisma.usuario.update({ where: { id: ADM }, data: { avisoCampanhaFim: true } });
  await av.avisarCampanha("FIM", DONO, "✅ terminou");
  assert.deepEqual(enviados, [{ para: "5511977776666", texto: "[Vendedor] ✅ terminou" }]);
});

test("conta sem acesso (usuário bloqueado) não recebe", async () => {
  await prisma.usuario.update({ where: { id: DONO }, data: { avisoCampanhaInicio: true, status: "BLOQUEADO" } });
  try { await av.avisarCampanha("INICIO", DONO, "x"); assert.equal(enviados.length, 0); }
  finally { await prisma.usuario.update({ where: { id: DONO }, data: { status: "ATIVO" } }); }
});
