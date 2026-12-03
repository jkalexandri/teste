// Roleta SDR (decisão #265): lead INTERESSADO é entregue em rodízio a participantes logados com permissão "sdr";
// sem participantes fica com o dono; sem ninguém logado espera e, após 2 h, avisa o Admin.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { RoletaSdr, SEM_ATENDIMENTO_SDR_MS } from "../src/sdr-roleta.js";

const EMP = "emp-rsdr", ADM = "adm-rsdr", U = ["u1-rsdr", "u2-rsdr", "u3-rsdr"];
const log = pino({ level: "silent" });
let agora = new Date("2026-12-03T15:00:00Z");
let avisosResp: { id: string; texto: string }[] = [];
let avisosDono: string[] = [];
let avisosAdmin: string[] = [];
let sorteios: number[] = [];
let roleta: RoletaSdr;
let acaoId = "";
const novo = () => new RoletaSdr(log, {
  avisarResponsavel: async (id, texto) => { avisosResp.push({ id, texto }); },
  avisarDono: async (id) => { avisosDono.push(id); },
  avisarAdmins: async (_e, texto) => { avisosAdmin.push(texto); },
  agora: () => agora, sorteio: () => sorteios.shift() ?? 0,
});
const lead = (n: number) => prisma.sdrLead.create({ data: { empresaId: EMP, usuarioId: ADM, sdrAcaoId: acaoId, nome: `L${n}`, telefone: `5511977${String(n).padStart(6, "0")}`, status: "INTERESSADO", aguardandoRoleta: true, interessadoEm: agora } });
const ver = (id: string) => prisma.sdrLead.findUniqueOrThrow({ where: { id } });
const logados = (...ids: string[]) => Promise.all(ids.map((id) => prisma.usuario.update({ where: { id }, data: { vistoEm: agora } })));

before(async () => {
  await prisma.sdrLead.deleteMany({ where: { empresaId: EMP } });
  await prisma.sdrAcao.deleteMany({ where: { empresaId: EMP } });
  await prisma.sdrScript.deleteMany({ where: { empresaId: EMP } });
  await prisma.usuario.deleteMany({ where: { id: { in: [ADM, ...U] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "RSDR", nome: "Empresa Roleta SDR", modulo: Modulo.EMPRESARIAL, pacote: "Teste", limiteUsuarios: 9, expiraEm: new Date("2031-01-01"), sdrAte: new Date("2031-01-01") } });
  await prisma.usuario.create({ data: { id: ADM, codigo: "RSDA", nome: "Chefe", email: "rsdr-adm@teste.local", cargo: Cargo.ADMIN_EMPRESA, empresaId: EMP } });
  for (const [i, id] of U.entries()) await prisma.usuario.create({ data: { id, codigo: `RSDU${i}`, nome: `Vendedor ${i + 1}`, email: `rsdr-u${i}@teste.local`, cargo: Cargo.USUARIO, empresaId: EMP, naRoletaSdr: true, permissoes: ["leads", "sdr"] } });
  const s = await prisma.sdrScript.create({ data: { empresaId: EMP, usuarioId: ADM, nome: "S", conteudoScript: "Passo 1", status: "ATIVO" } });
  acaoId = (await prisma.sdrAcao.create({ data: { empresaId: EMP, usuarioId: ADM, nome: "A", sdrScriptId: s.id, status: "ATIVA" } })).id;
});
beforeEach(async () => {
  agora = new Date("2026-12-03T15:00:00Z"); avisosResp = []; avisosDono = []; avisosAdmin = []; sorteios = [];
  await prisma.sdrLead.deleteMany({ where: { empresaId: EMP } });
  await prisma.empresa.update({ where: { id: EMP }, data: { roletaSdrRodada: 1 } });
  await prisma.usuario.updateMany({ where: { id: { in: U } }, data: { naRoletaSdr: true, roletaSdrRodada: 0, roletaSdrRecebeuEm: null, vistoEm: agora, status: "ATIVO", permissoes: ["leads", "sdr"] } });
  roleta = novo();
});
after(async () => {
  await prisma.sdrLead.deleteMany({ where: { empresaId: EMP } });
  await prisma.sdrAcao.deleteMany({ where: { empresaId: EMP } });
  await prisma.sdrScript.deleteMany({ where: { empresaId: EMP } });
  await prisma.usuario.deleteMany({ where: { id: { in: [ADM, ...U] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("3 leads, 3 participantes: cada um recebe um e é avisado", async () => {
  const ls = [await lead(1), await lead(2), await lead(3)];
  sorteios = [0.9, 0, 0];
  await roleta.processar();
  const donos = await Promise.all(ls.map(async (l) => (await ver(l.id)).usuarioId));
  assert.equal(new Set(donos).size, 3);
  assert.ok(donos.every((d) => U.includes(d)));
  for (const l of ls) { const d = await ver(l.id); assert.equal(d.aguardandoRoleta, false); assert.ok(d.distribuidoEm); assert.equal(d.status, "INTERESSADO"); }
  assert.equal(avisosResp.length, 3);
});

test("quem está fora mantém a vez e o lead vai para quem está logado", async () => {
  await prisma.usuario.updateMany({ where: { id: { in: [U[1]!, U[2]!] } }, data: { vistoEm: new Date(agora.getTime() - 10 * 60_000) } });
  const l = await lead(1);
  await roleta.processar();
  assert.equal((await ver(l.id)).usuarioId, U[0]);
});

test("participante sem a permissão SDR não recebe", async () => {
  await prisma.usuario.updateMany({ where: { id: { in: [U[0]!, U[1]!] } }, data: { permissoes: ["leads"] } });
  const l = await lead(1);
  await roleta.processar();
  assert.equal((await ver(l.id)).usuarioId, U[2]);
});

test("sem participantes: o lead fica com o dono e o dono é avisado", async () => {
  await prisma.usuario.updateMany({ where: { id: { in: U } }, data: { naRoletaSdr: false } });
  const l = await lead(1);
  await roleta.processar();
  const d = await ver(l.id);
  assert.equal(d.usuarioId, ADM); assert.equal(d.aguardandoRoleta, false);
  assert.deepEqual(avisosDono, [ADM]);
});

test("ninguém logado: espera; após 2 h marca sem atendimento e avisa o Admin uma vez; depois entrega", async () => {
  await prisma.usuario.updateMany({ where: { id: { in: U } }, data: { vistoEm: null } });
  const l = await lead(1);
  await roleta.processar();
  assert.equal((await ver(l.id)).aguardandoRoleta, true);
  agora = new Date(agora.getTime() + SEM_ATENDIMENTO_SDR_MS + 1000);
  await roleta.processar(); await roleta.processar();
  assert.ok((await ver(l.id)).semAtendimentoEm);
  assert.equal(avisosAdmin.length, 1);
  await logados(U[1]!);
  await roleta.processar();
  const d = await ver(l.id);
  assert.equal(d.usuarioId, U[1]); assert.equal(d.aguardandoRoleta, false);
});
