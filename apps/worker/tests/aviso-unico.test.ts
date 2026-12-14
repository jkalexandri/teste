// Trava geral dos avisos (decisão #422): o mesmo acontecimento não avisa duas vezes, no WhatsApp nem no app.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { Avisador } from "../src/avisos.js";
import { reservarAviso, limparChavesDeAviso, DIAS_CHAVES_AVISO } from "../src/aviso-unico.js";

const EMP = "emp-avu", DONO = "usu-avu", ADM = "adm-avu";
const log = pino({ level: "silent" });
let enviados: { para: string; texto: string }[] = [];
let av: Avisador;

before(async () => {
  await prisma.avisoEnviado.deleteMany({ where: { usuarioId: { in: [DONO, ADM, "outro-avu"] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [DONO, ADM] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "AVU", nome: "Empresa AVU", modulo: Modulo.EMPRESARIAL, pacote: "Teste", limiteUsuarios: 5, expiraEm: new Date("2030-01-01") } });
  await prisma.usuario.create({ data: { id: DONO, codigo: "AVUU", nome: "Vendedor", email: "avu-dono@teste.local", whatsapp: "(11) 90000-0001", numeroAvisos: "5511988887777", cargo: Cargo.USUARIO, empresaId: EMP } });
  await prisma.usuario.create({ data: { id: ADM, codigo: "AVUA", nome: "Chefe", email: "avu-adm@teste.local", whatsapp: "(11) 90000-0002", numeroAvisos: "5511977776666", cargo: Cargo.ADMIN_EMPRESA, empresaId: EMP } });
  av = new Avisador(log, { notificar: async (para, texto) => { enviados.push({ para, texto }); } });
});
beforeEach(async () => {
  enviados = [];
  await prisma.avisoEnviado.deleteMany({ where: { usuarioId: { in: [DONO, ADM, "outro-avu"] } } });
  await prisma.usuario.updateMany({ where: { id: { in: [DONO, ADM] } }, data: { avisoQuente: true, avisoCampanhaInicio: true, ultimoAvisoEm: null } });
});
after(async () => {
  await prisma.avisoEnviado.deleteMany({ where: { usuarioId: { in: [DONO, ADM, "outro-avu"] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [DONO, ADM] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("reservarAviso: a mesma chave só passa uma vez, por usuário; sem chave sempre passa", async () => {
  assert.equal(await reservarAviso(DONO, "k1"), true);
  assert.equal(await reservarAviso(DONO, "k1"), false);
  assert.equal(await reservarAviso(DONO, "k2"), true, "acontecimento novo");
  assert.equal(await reservarAviso("outro-avu", "k1"), true, "outro usuário tem a sua chave");
  assert.equal(await reservarAviso(DONO, undefined), true);
  assert.equal(await reservarAviso(DONO, undefined), true);
});

test("reservarAviso: duas reservas ao mesmo tempo, só uma passa", async () => {
  const r = await Promise.all([reservarAviso(DONO, "paralelo"), reservarAviso(DONO, "paralelo"), reservarAviso(DONO, "paralelo")]);
  assert.equal(r.filter(Boolean).length, 1);
});

test("avisarSempre (direto): mesmo acontecimento 1 vez; acontecimento novo avisa", async () => {
  await av.avisarSempre(DONO, "caiu", "queda|s1|100");
  await av.avisarSempre(DONO, "caiu", "queda|s1|100");
  assert.equal(enviados.length, 2, "dono + Admin da Empresa, uma vez cada");
  await av.avisarSempre(DONO, "caiu de novo", "queda|s1|200");
  assert.equal(enviados.length, 4);
});

test("avisar (com resumo/silêncio): a mesma mensagem do lead não vira dois avisos, nem guardados para o resumo", async () => {
  await av.avisar("QUENTE", DONO, "🔥 Lead Quente", "quente|m1");
  await av.avisar("QUENTE", DONO, "🔥 Lead Quente", "quente|m1");
  const pendentes = await prisma.avisoPendente.count({ where: { usuarioId: { in: [DONO, ADM] } } });
  assert.equal(enviados.length + pendentes, 2, "1 aviso para o dono e 1 para o Admin, nunca repetidos");
  await prisma.avisoPendente.deleteMany({ where: { usuarioId: { in: [DONO, ADM] } } });
});

test("avisarCampanha: início da mesma campanha não repete", async () => {
  await av.avisarCampanha("INICIO", DONO, "▶️ começou", "campanha-inicio|c1");
  await av.avisarCampanha("INICIO", DONO, "▶️ começou", "campanha-inicio|c1");
  assert.equal(enviados.filter((e) => e.texto.includes("começou")).length, 2, "dono (1) + Admin (1)");
});

test("sem chave o comportamento é o de antes (nada é bloqueado)", async () => {
  await av.avisarSempre(DONO, "A");
  await av.avisarSempre(DONO, "A");
  assert.equal(enviados.length, 4);
});

test("limpeza: só apaga as chaves com mais de 30 dias", async () => {
  await prisma.avisoEnviado.create({ data: { usuarioId: DONO, chave: "velha", criadoEm: new Date(Date.now() - (DIAS_CHAVES_AVISO + 1) * 86_400_000) } });
  await prisma.avisoEnviado.create({ data: { usuarioId: DONO, chave: "nova" } });
  await limparChavesDeAviso();
  const restam = (await prisma.avisoEnviado.findMany({ where: { usuarioId: DONO } })).map((x) => x.chave);
  assert.deepEqual(restam, ["nova"]);
});
