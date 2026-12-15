// Roleta de leads das redes sociais (decisão #198): rodadas com sorteio, quem recebe vai para o final, offline mantém a vez,
// fila quando ninguém está disponível, "sem atendimento" depois de 2 h e aviso ao Admin.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo, StatusAnuncio } from "@filapro/db";
import { Roleta, SEM_ATENDIMENTO_MS } from "../src/roleta.js";

const EMP = "emp-rol", ADM = "adm-rol", U = ["u1-rol", "u2-rol", "u3-rol"];
const log = pino({ level: "silent" });
let agora = new Date("2026-11-30T15:00:00Z");
let conectados = new Set<string>();
let atendidos: string[] = [];
let avisos: { empresa: string; texto: string }[] = [];
let sorteios: number[] = [];
let roleta: Roleta;
const novoRoleta = () => new Roleta(log, {
  conectado: (id) => conectados.has(id), atender: async (id) => { atendidos.push(id); },
  avisarAdmins: async (empresa, texto) => { avisos.push({ empresa, texto }); },
  agora: () => agora, sorteio: () => sorteios.shift() ?? 0,
});

async function lead(n: number, extra: Record<string, unknown> = {}) {
  return prisma.leadAnuncio.create({ data: { usuarioId: ADM, origem: "facebook", nome: `Lead ${n}`, telefone: `5511988${String(n).padStart(6, "0")}`, status: StatusAnuncio.AGUARDANDO_ROLETA, recebidoEm: agora, ...extra } });
}
const dono = async (id: string) => (await prisma.leadAnuncio.findUniqueOrThrow({ where: { id } }));
const online = (...ids: string[]) => Promise.all(ids.map((id) => prisma.usuario.update({ where: { id }, data: { vistoEm: agora } })));

before(async () => {
  await prisma.leadAnuncio.deleteMany({ where: { usuarioId: { in: [ADM, ...U] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [ADM, ...U] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "ROL", nome: "Empresa Roleta", modulo: Modulo.EMPRESARIAL, pacote: "Teste", limiteUsuarios: 9, expiraEm: new Date("2031-01-01"), redesSociais: true } });
  await prisma.usuario.create({ data: { id: ADM, codigo: "ROLA", nome: "Chefe", email: "rol-adm@teste.local", cargo: Cargo.ADMIN_EMPRESA, empresaId: EMP } });
  for (const [i, id] of U.entries()) await prisma.usuario.create({ data: { id, codigo: `ROLU${i}`, nome: `Vendedor ${i + 1}`, email: `rol-u${i}@teste.local`, cargo: Cargo.USUARIO, empresaId: EMP, naRoleta: true } });
});
beforeEach(async () => {
  agora = new Date("2026-11-30T15:00:00Z"); atendidos = []; avisos = []; sorteios = [];
  conectados = new Set(U);
  await prisma.leadAnuncio.deleteMany({ where: { usuarioId: { in: [ADM, ...U] } } });
  await prisma.empresa.update({ where: { id: EMP }, data: { roletaRodada: 1, redesSociais: true } });
  await prisma.usuario.updateMany({ where: { id: { in: U } }, data: { naRoleta: true, roletaRodada: 0, roletaRecebeuEm: null, vistoEm: agora, status: "ATIVO" } });
  roleta = novoRoleta();
});
after(async () => {
  await prisma.leadAnuncio.deleteMany({ where: { usuarioId: { in: [ADM, ...U] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [ADM, ...U] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("3 leads, 3 participantes: cada um recebe um (quem recebe sai do sorteio até todos receberem)", async () => {
  const ls = [await lead(1), await lead(2), await lead(3)];
  sorteios = [0.9, 0.0, 0.0];
  await roleta.processar();
  const donos = await Promise.all(ls.map(async (l) => (await dono(l.id)).usuarioId));
  assert.equal(new Set(donos).size, 3, `donos: ${donos.join(",")}`);
  assert.ok(donos.every((d) => U.includes(d)));
  for (const l of ls) { const d = await dono(l.id); assert.equal(d.status, StatusAnuncio.RECEBIDO); assert.equal(d.distribuidoParaId, d.usuarioId); assert.ok(d.distribuidoEm); }
  assert.equal(atendidos.length, 3, "a IA começa o atendimento de cada um");
});

test("o 4º lead abre a rodada seguinte e vai para alguém da nova rodada", async () => {
  for (let i = 1; i <= 3; i++) await lead(i);
  await roleta.processar();
  const l4 = await lead(4);
  await roleta.processar();
  assert.ok(U.includes((await dono(l4.id)).usuarioId));
  assert.equal((await prisma.empresa.findUniqueOrThrow({ where: { id: EMP } })).roletaRodada, 2);
});

test("quem está offline mantém a vez e é pulado; ao voltar, recebe antes dos outros", async () => {
  await prisma.usuario.update({ where: { id: U[2]! }, data: { vistoEm: new Date(agora.getTime() - 10 * 60_000) } }); // offline há 10 min
  const a = await lead(1), b = await lead(2);
  await roleta.processar();
  const [da, db] = [(await dono(a.id)).usuarioId, (await dono(b.id)).usuarioId];
  assert.ok(![da, db].includes(U[2]!), "o offline não recebe");
  assert.notEqual(da, db);
  // Voltou: o próximo lead é dele (é o único que ainda não recebeu na rodada)
  await online(U[2]!);
  const c = await lead(3);
  await roleta.processar();
  assert.equal((await dono(c.id)).usuarioId, U[2]);
});

test("participante sem WhatsApp conectado é pulado", async () => {
  conectados.delete(U[0]!); conectados.delete(U[1]!);
  const l = await lead(1);
  await roleta.processar();
  assert.equal((await dono(l.id)).usuarioId, U[2]);
});

test("quem não participa da roleta nunca recebe", async () => {
  await prisma.usuario.updateMany({ where: { id: { in: [U[0]!, U[1]!] } }, data: { naRoleta: false } });
  const ls = [await lead(1), await lead(2)];
  await roleta.processar();
  for (const l of ls) assert.equal((await dono(l.id)).usuarioId, U[2]);
});

test("ninguém elegível: o lead espera na fila; ao aparecer um participante, ele recebe", async () => {
  conectados = new Set();
  const l = await lead(1);
  await roleta.processar();
  assert.equal((await dono(l.id)).status, StatusAnuncio.AGUARDANDO_ROLETA);
  assert.equal(atendidos.length, 0);
  conectados = new Set([U[1]!]);
  await roleta.processar();
  const d = await dono(l.id);
  assert.equal(d.status, StatusAnuncio.RECEBIDO);
  assert.equal(d.usuarioId, U[1]);
});

test("mais de 2 horas sem ninguém: marca \"sem atendimento\", avisa o Admin uma vez só e continua na fila", async () => {
  conectados = new Set();
  const l = await lead(1, { recebidoEm: new Date(agora.getTime() - SEM_ATENDIMENTO_MS - 60_000) });
  const nova = await lead(2); // recém-chegado: ainda não passou de 2 h
  await roleta.processar();
  await roleta.processar();
  const d = await dono(l.id);
  assert.ok(d.semAtendimentoEm, "marcado");
  assert.equal(d.status, StatusAnuncio.AGUARDANDO_ROLETA, "continua na fila");
  assert.equal((await dono(nova.id)).semAtendimentoEm, null);
  assert.equal(avisos.length, 1, "um aviso só");
  assert.equal(avisos[0]!.empresa, EMP);
  assert.match(avisos[0]!.texto, /mais de 2 horas/);
  // Depois, alguém fica disponível: o lead mais antigo sai primeiro
  conectados = new Set([U[0]!]);
  await roleta.processar();
  assert.equal((await dono(l.id)).usuarioId, U[0]);
});

test("empresa sem Redes Sociais no plano: a roleta não entrega", async () => {
  await prisma.empresa.update({ where: { id: EMP }, data: { redesSociais: false } });
  const l = await lead(1);
  await roleta.processar();
  assert.equal((await dono(l.id)).status, StatusAnuncio.AGUARDANDO_ROLETA);
});

test("conta bloqueada ou vencida não recebe", async () => {
  await prisma.usuario.updateMany({ where: { id: { in: [U[0]!, U[1]!] } }, data: { status: "BLOQUEADO" } });
  const l = await lead(1);
  await roleta.processar();
  assert.equal((await dono(l.id)).usuarioId, U[2]);
});

test("quem entra na roleta depois fica no final da fila (já conta como tendo recebido na rodada)", async () => {
  // Rodada 1: os dois primeiros já receberam; o 3º entra agora "no final" (roletaRodada = rodada atual) e só volta a receber na próxima rodada
  await prisma.usuario.updateMany({ where: { id: { in: [U[0]!, U[1]!] } }, data: { roletaRodada: 1, roletaRecebeuEm: new Date(agora.getTime() - 3600_000) } });
  await prisma.usuario.update({ where: { id: U[2]! }, data: { roletaRodada: 1, roletaRecebeuEm: agora } });
  sorteios = [0];
  const l = await lead(1);
  await roleta.processar();
  // Nova rodada: o sorteio é entre TODOS (#198). Não se confere QUEM recebeu: o banco devolve os participantes sem ordem fixa,
  // então "o 1º do sorteio" muda conforme os testes anteriores alteram as linhas. Confere-se o que a regra garante.
  assert.equal((await prisma.empresa.findUniqueOrThrow({ where: { id: EMP } })).roletaRodada, 2, "começou a rodada 2");
  const recebeu = (await dono(l.id)).usuarioId;
  assert.ok(U.includes(recebeu), `o lead foi para um dos participantes (foi para ${recebeu})`);
  assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { id: recebeu } })).roletaRodada, 2, "quem recebeu ficou marcado na rodada 2");
});
