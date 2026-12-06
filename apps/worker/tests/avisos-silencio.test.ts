// Avisos: horário de silêncio e liga/desliga da conexão segura (decisão #324).
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { Avisador, emSilencio } from "../src/avisos.js";

const EMP = "emp-avs", DONO = "usu-avs", ADM = "adm-avs";
const log = pino({ level: "silent" });
let enviados: { para: string; texto: string }[] = [];
let hora = new Date("2026-12-07T01:30:00Z"); // 22:30 em Brasília
let av: Avisador;
const doDono = () => enviados.filter((e) => e.para === "5511988887777").map((e) => e.texto);

before(async () => {
  await prisma.avisoPendente.deleteMany({ where: { usuarioId: { in: [DONO, ADM] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [DONO, ADM] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "AVS", nome: "Empresa AVS", modulo: Modulo.EMPRESARIAL, pacote: "Teste", limiteUsuarios: 5, expiraEm: new Date("2030-01-01") } });
  await prisma.usuario.create({ data: { id: DONO, codigo: "AVSU", nome: "Vendedor", email: "avs-dono@teste.local", numeroAvisos: "5511988887777", cargo: Cargo.USUARIO, empresaId: EMP } });
  await prisma.usuario.create({ data: { id: ADM, codigo: "AVSA", nome: "Chefe", email: "avs-adm@teste.local", numeroAvisos: "5511977776666", cargo: Cargo.ADMIN_EMPRESA, empresaId: EMP } });
  av = new Avisador(log, { notificar: async (para, texto) => { enviados.push({ para, texto }); }, agora: () => hora });
});
beforeEach(async () => {
  enviados = []; hora = new Date("2026-12-07T01:30:00Z");
  await prisma.avisoPendente.deleteMany({ where: { usuarioId: { in: [DONO, ADM] } } });
  await prisma.usuario.updateMany({ where: { id: { in: [DONO, ADM] } }, data: { avisoQuente: true, avisoCampanhaFim: true, avisoConexao: true, silencioAtivo: true, silencioDe: "22:00", silencioAte: "07:00", ultimoAvisoEm: null } });
});
after(async () => {
  await prisma.avisoPendente.deleteMany({ where: { usuarioId: { in: [DONO, ADM] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [DONO, ADM] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("emSilencio: janela que passa da meia-noite, desligado e janela igual", () => {
  const u = { silencioAtivo: true, silencioDe: "22:00", silencioAte: "07:00" };
  assert.equal(emSilencio(u, new Date("2026-12-07T01:30:00Z")), true);  // 22:30
  assert.equal(emSilencio(u, new Date("2026-12-07T08:00:00Z")), true);  // 05:00
  assert.equal(emSilencio(u, new Date("2026-12-07T10:00:00Z")), false); // 07:00
  assert.equal(emSilencio(u, new Date("2026-12-07T15:00:00Z")), false); // 12:00
  assert.equal(emSilencio({ ...u, silencioAtivo: false }, new Date("2026-12-07T01:30:00Z")), false);
  assert.equal(emSilencio({ ...u, silencioAte: "22:00" }, new Date("2026-12-07T01:30:00Z")), false);
  assert.equal(emSilencio({ silencioAtivo: true, silencioDe: "12:00", silencioAte: "14:00" }, new Date("2026-12-07T16:00:00Z")), true); // 13:00
});

test("lead Quente no silêncio espera e sai no resumo depois", async () => {
  await av.avisar("QUENTE", DONO, "🔥 Maria");
  assert.equal(enviados.length, 0);
  assert.equal(await prisma.avisoPendente.count({ where: { usuarioId: DONO } }), 1);
  await av.enviarResumos(); assert.equal(enviados.length, 0); // ainda em silêncio
  hora = new Date("2026-12-07T10:05:00Z"); // 07:05
  await av.enviarResumos();
  assert.deepEqual(doDono(), ["🔥 Maria"]);
});

test("fim de campanha no silêncio também espera", async () => {
  await av.avisarCampanha("FIM", DONO, "✅ terminou");
  assert.equal(enviados.length, 0);
  hora = new Date("2026-12-07T10:05:00Z");
  await av.enviarResumos();
  assert.deepEqual(doDono(), ["✅ terminou"]);
});

test("conexão segura ignora o silêncio e respeita o liga/desliga", async () => {
  await av.avisarConexao(DONO, "🔄 troca de IP");
  assert.deepEqual(doDono(), ["🔄 troca de IP"]); // o Admin da Empresa também recebe, com o nome
  enviados = [];
  await prisma.usuario.update({ where: { id: DONO }, data: { avisoConexao: false } });
  await av.avisarConexao(DONO, "🔄 outra");
  assert.deepEqual(enviados.map((e) => e.texto), ["[Vendedor] 🔄 outra"]); // dono desligou; o Admin da Empresa ainda recebe
  assert.equal(enviados[0]!.para, "5511977776666");
  enviados = [];
  await prisma.usuario.update({ where: { id: ADM }, data: { avisoConexao: false } });
  await av.avisarConexao(DONO, "🔄 nenhum");
  assert.equal(enviados.length, 0);
});

test("queda do número (avisarSempre) não espera o silêncio", async () => {
  await av.avisarSempre(DONO, "⚠️ número caiu");
  assert.equal(enviados[0]!.texto, "⚠️ número caiu");
});

test("sem silêncio ligado, tudo continua como antes", async () => {
  await prisma.usuario.update({ where: { id: DONO }, data: { silencioAtivo: false } });
  await av.avisar("QUENTE", DONO, "🔥 João");
  assert.deepEqual(doDono(), ["🔥 João"]);
});
