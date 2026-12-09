// Testes do IP da Plataforma, com 3 fases (decisão #368): resolução do IP, sem limite de vagas, fila de troca e fase do gestor — banco real.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo, TipoIp, ModoIpPlataforma } from "@filapro/db";
import { GestorIps, MSG_SEM_IP_PLATAFORMA } from "../src/ips.js";

const P = "teste-ipp-";
const log = pino({ level: "silent" });
let g: GestorIps;
let cfgAntes: { ipsAtivadoEm: Date | null; ipPlataformaModo: ModoIpPlataforma } | null = null;
let plataformaExistia = false;

const fase = async (modo: ModoIpPlataforma) => {
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { ipPlataformaModo: modo }, create: { id: "config", ipPlataformaModo: modo } });
  g.esquecerFase();
};
const ipPlat = (extra: Record<string, unknown> = {}) => prisma.ipWhatsapp.create({ data: { endereco: "10.8.0.1", porta: 9000, tipo: TipoIp.PLATAFORMA, vagas: 1, ...extra } });
const sessao = (id: string, usuarioId: string, extra: Record<string, unknown> = {}) => prisma.whatsappSessao.create({ data: { id: P + id, usuarioId, ...extra } });
const rotulo = async (id: string) => { const r = await g.resolver(id); return typeof r === "object" ? ("rotulo" in r ? r.rotulo : r.aguardando) : r; };

async function limpar() {
  await prisma.whatsappSessao.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.ipWhatsapp.deleteMany({ where: { endereco: { startsWith: "10.8." } } });
  // o modo com IPs do gestor marca sessões reais como "legado": desfaz
  await prisma.whatsappSessao.updateMany({ where: { id: { not: { startsWith: P } }, OR: [{ trocaPlataformaIp: true }, { ipLegado: true }] }, data: { trocaPlataformaIp: false, ipLegado: false } });
}

before(async () => {
  cfgAntes = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsAtivadoEm: true, ipPlataformaModo: true } });
  plataformaExistia = !!(await prisma.whatsappSessao.findUnique({ where: { id: "plataforma" } }));
  await prisma.usuario.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.empresa.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.empresa.create({ data: { id: P + "e", codigo: "Eipp", nome: "ipp", modulo: Modulo.INDIVIDUAL, pacote: "T", limiteUsuarios: 9, expiraEm: new Date("2030-01-01") } });
  for (const n of ["u1", "u2", "u3"]) await prisma.usuario.create({ data: { id: P + n, codigo: "U" + n, nome: n, email: `${n}@ipp.local`, cargo: Cargo.USUARIO, empresaId: P + "e" } });
  await prisma.usuario.create({ data: { id: P + "sa", codigo: "Usa", nome: "sa", email: "sa@ipp.local", cargo: Cargo.SUPERADMIN } });
});
beforeEach(async () => {
  await limpar();
  g = new GestorIps(log, undefined, async () => undefined);
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { ipsAtivadoEm: null, ipPlataformaModo: ModoIpPlataforma.DESLIGADO }, create: { id: "config" } });
});
after(async () => {
  await limpar();
  if (!plataformaExistia) await prisma.whatsappSessao.deleteMany({ where: { id: "plataforma" } });
  await prisma.usuario.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.empresa.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.configVenda.update({ where: { id: "config" }, data: { ipsAtivadoEm: cfgAntes?.ipsAtivadoEm ?? null, ipPlataformaModo: cfgAntes?.ipPlataformaModo ?? ModoIpPlataforma.DESLIGADO } });
  await prisma.$disconnect();
});

test("Desligado: ninguém usa o proxy da Plataforma (Plataforma e clientes seguem como antes)", async () => {
  await ipPlat(); await sessao("a", P + "u1");
  assert.equal(await g.resolver("plataforma"), "padrao");
  assert.equal(await g.resolver(P + "a"), "padrao");
});

test("Verde (Plataforma): só o número da Plataforma usa o proxy; os clientes seguem as regras do gestor", async () => {
  await ipPlat(); await sessao("a", P + "u1"); await fase(ModoIpPlataforma.PLATAFORMA);
  assert.equal(await rotulo("plataforma"), "10.8.0.1:9000");
  assert.equal(await g.resolver(P + "a"), "padrao"); // gestor sem IPs: como hoje
});

test("Verde sem IP cadastrado: espera, nunca o IP da VPS", async () => {
  await fase(ModoIpPlataforma.PLATAFORMA);
  assert.equal(await rotulo("plataforma"), MSG_SEM_IP_PLATAFORMA);
});

test("Amarelo (Usuários): todos os clientes usam o proxy, sem limite de vagas; a Plataforma fica no IP da VPS", async () => {
  await ipPlat(); await fase(ModoIpPlataforma.USUARIOS);
  for (const n of ["a", "b", "c"]) await sessao(n, P + "u" + (["a", "b", "c"].indexOf(n) + 1));
  for (const n of ["a", "b", "c"]) assert.equal(await rotulo(P + n), "10.8.0.1:9000"); // 3 números em 1 vaga: sem "aguardando"
  assert.equal(await g.resolver("plataforma"), "padrao");
});

test("Amarelo: número do Super Admin não usa o proxy", async () => {
  await ipPlat(); await fase(ModoIpPlataforma.USUARIOS); await sessao("s", P + "sa");
  assert.equal(await g.resolver(P + "s"), "padrao");
});

test("o IP da Plataforma sozinho não liga o modo do gestor (ninguém vira legado)", async () => {
  await ipPlat(); await sessao("a", P + "u1", { creds: "v1:x" });
  await g.resolver(P + "a");
  assert.equal((await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: P + "a" } })).ipLegado, false);
  assert.equal(await g.ativarModo(), false);
});

test("Amarelo: quem esperava vaga do gestor conecta pelo proxy", async () => {
  await ipPlat(); await sessao("a", P + "u1", { aguardandoIp: true, creds: "v1:x" }); await fase(ModoIpPlataforma.USUARIOS);
  const ids: string[] = [];
  const n = await g.reavaliarAguardando(async (id) => { ids.push(id); });
  assert.equal(n, 1); assert.deepEqual(ids, [P + "a"]);
  assert.equal((await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: P + "a" } })).aguardandoIp, false);
});

test("mudar a fase: a Plataforma reconecta na hora e os clientes entram na fila (1 por vez)", async () => {
  if (!plataformaExistia) await prisma.whatsappSessao.upsert({ where: { id: "plataforma" }, update: {}, create: { id: "plataforma", creds: "v1:x" } });
  const reconectados: string[] = [];
  const rec = async (id: string) => { reconectados.push(id); };
  await sessao("a", P + "u1", { creds: "v1:x" }); await sessao("b", P + "u2", { creds: "v1:x" }); await sessao("s", P + "sa", { creds: "v1:x" }); await sessao("sem", P + "u3");
  await g.aplicarMudancaDeFase(rec); // 1ª leitura: nada a aplicar
  assert.deepEqual(reconectados, []);
  await fase(ModoIpPlataforma.USUARIOS);
  await g.aplicarMudancaDeFase(rec);
  assert.deepEqual(reconectados, []); // Desligado → Usuários: a Plataforma não muda
  const fila = await prisma.whatsappSessao.findMany({ where: { trocaPlataformaIp: true, id: { startsWith: P } }, select: { id: true } });
  assert.deepEqual(fila.map((x) => x.id).sort(), [P + "a", P + "b"]); // só com login, e sem o Super Admin
  const um = await g.migrarUm();
  assert.ok(um === P + "a" || um === P + "b");
  assert.equal(await prisma.whatsappSessao.count({ where: { trocaPlataformaIp: true, id: { startsWith: P } } }), 1); // 1 por vez
  await fase(ModoIpPlataforma.PLATAFORMA);
  await g.aplicarMudancaDeFase(rec);
  assert.deepEqual(reconectados, ["plataforma"]); // Usuários → Plataforma: a Plataforma reconecta
});
