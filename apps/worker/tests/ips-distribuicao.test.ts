// Testes da etapa 2 dos IPs (decisão #321): distribuição, espera, legado, migração e liberação — banco real.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo, TipoIp } from "@filapro/db";
import { GestorIps, tipoDoNumero } from "../src/ips.js";

const P = "teste-ips-";
const log = pino({ level: "silent" });
let g: GestorIps;
const avisos: { donoId: string; texto: string }[] = [];
let cfgAntes: { ipsAtivadoEm: Date | null } | null = null;

async function limpar() {
  // O modo com IPs marca como "legado" as sessões reais do banco de teste: desfaz para não sobrar nada
  await prisma.whatsappSessao.updateMany({ where: { id: { not: { startsWith: P } }, OR: [{ ipLegado: true }, { migrarIp: true }] }, data: { ipLegado: false, migrarIp: false } });
  await prisma.whatsappSessao.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.ipWhatsapp.deleteMany({ where: { endereco: { startsWith: "10.9." } } });
}
const ip = (n: number, tipo: TipoIp = TipoIp.INDIVIDUAL, extra: Record<string, unknown> = {}) =>
  prisma.ipWhatsapp.create({ data: { endereco: `10.9.0.${n}`, porta: 8000, tipo, vagas: 2, ...extra } });
const sessao = (id: string, usuarioId: string, extra: Record<string, unknown> = {}) =>
  prisma.whatsappSessao.create({ data: { id: P + id, usuarioId, ...extra } });

before(async () => {
  cfgAntes = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsAtivadoEm: true } });
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.empresa.deleteMany({ where: { id: { startsWith: P } } });
  for (const [e, mod] of [["ind1", Modulo.INDIVIDUAL], ["ind2", Modulo.INDIVIDUAL], ["ind3", Modulo.INDIVIDUAL], ["emp1", Modulo.EMPRESARIAL], ["emp2", Modulo.EMPRESARIAL]] as const) {
    await prisma.empresa.create({ data: { id: P + e, codigo: "E" + e, nome: e, modulo: mod, pacote: "T", limiteUsuarios: 5, expiraEm: new Date("2030-01-01") } });
    await prisma.usuario.create({ data: { id: P + "u-" + e, codigo: "U" + e, nome: e, email: `${e}@ips.local`, cargo: Cargo.USUARIO, empresaId: P + e } });
  }
});
beforeEach(async () => {
  await limpar();
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { ipsAtivadoEm: null, ipPlataformaModo: "PLATAFORMA" }, create: { id: "config", ipsAtivadoEm: null, ipPlataformaModo: "PLATAFORMA" } });
  avisos.length = 0;
  g = new GestorIps(log, undefined, async (donoId, texto) => { avisos.push({ donoId, texto }); });
});
after(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.empresa.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.configVenda.update({ where: { id: "config" }, data: { ipsAtivadoEm: cfgAntes?.ipsAtivadoEm ?? null, ipPlataformaModo: "DESLIGADO" } });
  await prisma.$disconnect();
});

const u = (e: string) => P + "u-" + e;
const rotulo = async (id: string) => { const r = await g.resolver(P + id); return typeof r === "object" ? ("rotulo" in r ? r.rotulo : "aguardando") : r; };

test("sem nenhum IP cadastrado: tudo segue no IP da VPS", async () => {
  await sessao("a", u("ind1"));
  assert.equal(await g.resolver(P + "a"), "padrao");
});

test("tipo do número: SDR, Empresa ou Individual", () => {
  assert.equal(tipoDoNumero({ sdr: true, usuario: null }), TipoIp.SDR);
  assert.equal(tipoDoNumero({ sdr: false, usuario: { empresaId: "x", cargo: "USUARIO", empresa: { modulo: "EMPRESARIAL" } } }), TipoIp.EMPRESA);
  assert.equal(tipoDoNumero({ sdr: false, usuario: { empresaId: "x", cargo: "USUARIO", empresa: { modulo: "INDIVIDUAL" } } }), TipoIp.INDIVIDUAL);
});

test("Individual: 2 números por IP, mesmo cliente junto, enche um IP antes de abrir outro", async () => {
  await ip(1); await ip(2);
  await sessao("a", u("ind1")); await sessao("b", u("ind2")); await sessao("c", u("ind3"));
  assert.equal(await rotulo("a"), "10.9.0.1:8000");
  assert.equal(await rotulo("b"), "10.9.0.1:8000"); // enche o primeiro antes de abrir o segundo
  assert.equal(await rotulo("c"), "10.9.0.2:8000");
});

test("Individual: segundo número do mesmo cliente vai para o IP dele", async () => {
  await ip(1); await ip(2);
  await sessao("a", u("ind1")); await sessao("x", u("ind2"));
  await rotulo("a"); // a -> IP1
  // IP1 tem 1 vaga; força x no IP2 para testar a preferência pelo mesmo cliente
  await prisma.whatsappSessao.update({ where: { id: P + "x" }, data: { ipId: (await prisma.ipWhatsapp.findFirstOrThrow({ where: { endereco: "10.9.0.2" } })).id } });
  await sessao("a2", u("ind1"));
  assert.equal(await rotulo("a2"), "10.9.0.1:8000");
});

test("sem vaga: aguardando, nunca o IP da VPS", async () => {
  await ip(1);
  await sessao("a", u("ind1")); await sessao("b", u("ind2")); await sessao("c", u("ind3"));
  await rotulo("a"); await rotulo("b");
  assert.equal(await rotulo("c"), "aguardando");
  assert.equal((await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: P + "c" } })).aguardandoIp, true);
});

test("ao cadastrar um IP, quem esperava é liberado (com e sem login salvo)", async () => {
  await ip(1);
  await sessao("a", u("ind1")); await sessao("b", u("ind2"));
  await rotulo("a"); await rotulo("b");
  await sessao("c", u("ind3"), { creds: "v1:x" }); await sessao("d", u("ind3"));
  // "c" já tinha login salvo: sem vaga, segue na VPS e entra na fila da migração (decisão #412); "d" nunca foi pareado: aguarda
  assert.equal(await rotulo("c"), "padrao"); assert.equal(await rotulo("d"), "aguardando");
  await ip(2);
  const avisados: [string, boolean][] = [];
  const n = await g.reavaliarAguardando(async (id, t) => { avisados.push([id, t]); });
  assert.equal(n, 1);
  assert.deepEqual(avisados, [[P + "d", false]]);
  assert.equal(await g.migrarUm(), P + "c"); // "c" migra para o IP novo quando há vaga
});

test("Empresa: IP nunca é dividido entre empresas", async () => {
  await ip(1, TipoIp.EMPRESA); await ip(2, TipoIp.EMPRESA);
  await sessao("a", u("emp1")); await sessao("b", u("emp2")); await sessao("c", u("emp1"));
  assert.equal(await rotulo("a"), "10.9.0.1:8000");
  assert.equal(await rotulo("b"), "10.9.0.2:8000");
  assert.equal(await rotulo("c"), "10.9.0.1:8000"); // 2ª vaga da mesma empresa
});

test("Empresa: sem IP vazio para a segunda empresa = aguardando", async () => {
  await ip(1, TipoIp.EMPRESA);
  await sessao("a", u("emp1")); await sessao("b", u("emp2"));
  await rotulo("a");
  assert.equal(await rotulo("b"), "aguardando");
});

test("legado: quem já estava conectado segue no IP da VPS até migrar", async () => {
  await sessao("a", u("ind1"), { creds: "v1:x", status: "CONECTADO" });
  await ip(1);
  assert.equal(await g.resolver(P + "a"), "padrao");
  assert.equal((await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: P + "a" } })).ipLegado, true);
  // número novo depois disso já usa IP
  await sessao("n", u("ind2"));
  assert.equal(await rotulo("n"), "10.9.0.1:8000");
});

test("migração aos poucos: só quem está na fila, 1 por vez", async () => {
  await sessao("a", u("ind1"), { creds: "v1:x", status: "CONECTADO" }); await sessao("b", u("ind2"), { creds: "v1:y", status: "CONECTADO" });
  await ip(1);
  await g.resolver(P + "a");
  assert.equal(await g.migrarUm(), null); // ninguém na fila ainda
  await prisma.whatsappSessao.updateMany({ where: { id: { in: [P + "a", P + "b"] } }, data: { migrarIp: true } });
  const primeiro = await g.migrarUm();
  assert.ok(primeiro && primeiro !== "sem-vaga");
  const m = await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: primeiro } });
  assert.equal(m.ipLegado, false); assert.ok(m.ipId);
  assert.ok(await g.migrarUm()); // o segundo, na próxima rodada
  assert.equal(await g.migrarUm(), null);
});

test("migração sem vaga: continua legado", async () => {
  await sessao("a", u("ind1"), { creds: "v1:x", status: "CONECTADO" });
  await ip(1, TipoIp.EMPRESA); // tipo errado: não serve
  await g.resolver(P + "a");
  await prisma.whatsappSessao.update({ where: { id: P + "a" }, data: { migrarIp: true } });
  assert.equal(await g.migrarUm(), "sem-vaga");
  assert.equal((await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: P + "a" } })).ipLegado, true);
});

test("interruptor ligado: legado com login entra sozinho na fila; sem login e Super Admin não (decisão #437)", async () => {
  await sessao("a", u("ind1"), { creds: "v1:x", status: "CONECTADO" });
  await ip(1);
  assert.equal(await g.resolver(P + "a"), "padrao"); // vira legado
  await sessao("morto", u("ind2"), { ipLegado: true }); // registro sem login: não conta nem ocupa vaga
  assert.equal(await g.enfileirarLegados(), 1);
  assert.equal(await g.enfileirarLegados(), 0); // não enfileira duas vezes
  assert.equal(await g.migrarUm(), P + "a");
  assert.equal(await rotulo("a"), "10.9.0.1:8000");
  assert.equal(await g.migrarUm(), null);
  assert.equal((await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: P + "morto" } })).ipId, null);
});

test("interruptor desligado ou sem IP de cliente: ninguém entra na fila sozinho", async () => {
  await sessao("a", u("ind1"), { creds: "v1:x", ipLegado: true });
  assert.equal(await g.enfileirarLegados(), 0); // sem IP cadastrado
  await ip(1);
  await prisma.configVenda.update({ where: { id: "config" }, data: { ipPlataformaModo: "DESLIGADO" } }); g.esquecerFase();
  assert.equal(await g.enfileirarLegados(), 0);
  await prisma.configVenda.update({ where: { id: "config" }, data: { ipPlataformaModo: "USUARIOS" } }); g.esquecerFase();
  assert.equal(await g.enfileirarLegados(), 0);
});

test("fila da migração: quem não tem vaga do tipo dele não trava os outros", async () => {
  await sessao("emp", u("emp1"), { creds: "v1:x", ipLegado: true, migrarIp: true, atualizadoEm: new Date("2020-01-01") });
  await sessao("ind", u("ind1"), { creds: "v1:y", ipLegado: true, migrarIp: true });
  await ip(1); // só IP Individual: a empresa não tem vaga
  assert.equal(await g.migrarUm(), P + "ind");
  assert.equal(await g.migrarUm(), "sem-vaga");
});

test("fila da migração: quem desconectou depois da leitura da fila não pega vaga (decisão #437)", async () => {
  await sessao("a", u("ind1"), { creds: "v1:x", ipLegado: true, migrarIp: true });
  await ip(1);
  // Simula a corrida: a fila foi lida com o número ainda legado, mas ele desconectou (login apagado) antes da vez dele
  const original = prisma.whatsappSessao.findMany.bind(prisma.whatsappSessao);
  (prisma.whatsappSessao as unknown as { findMany: unknown }).findMany = async (...a: Parameters<typeof original>) => {
    const r = await original(...a);
    await prisma.whatsappSessao.update({ where: { id: P + "a" }, data: { creds: null, ipLegado: false, migrarIp: false } });
    return r;
  };
  try { assert.equal(await g.migrarUm(), "sem-vaga"); } finally { (prisma.whatsappSessao as unknown as { findMany: unknown }).findMany = original; }
  assert.equal((await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: P + "a" } })).ipId, null, "não ocupa a vaga");
});

test("liberar: desconectar devolve a vaga", async () => {
  await ip(1);
  await sessao("a", u("ind1")); await sessao("b", u("ind2")); await sessao("c", u("ind3"));
  await rotulo("a"); await rotulo("b");
  assert.equal(await rotulo("c"), "aguardando");
  await g.liberar(P + "a");
  assert.equal(await g.reavaliarAguardando(async () => undefined), 1);
});

test("plataforma e Super Admin ficam no IP padrão", async () => {
  await ip(1);
  await prisma.configVenda.update({ where: { id: "config" }, data: { ipPlataformaModo: "DESLIGADO" } }); g.esquecerFase(); // Vermelho: a Plataforma também fica na VPS
  assert.equal(await g.resolver("plataforma"), "padrao");
});

test("avisos: aguardando liberação (uma vez só) e liberado (sem login salvo)", async () => {
  await ip(1);
  await sessao("a", u("ind1")); await sessao("b", u("ind2")); await sessao("c", u("ind3"));
  await rotulo("a"); await rotulo("b");
  avisos.length = 0;
  await rotulo("c"); await rotulo("c"); // 2 tentativas, 1 aviso
  assert.equal(avisos.length, 1); assert.equal(avisos[0]!.donoId, u("ind3")); assert.match(avisos[0]!.texto, /aguarda liberação/);
  await ip(2); avisos.length = 0;
  await g.reavaliarAguardando(async () => undefined);
  assert.equal(avisos.length, 1); assert.match(avisos[0]!.texto, /IP liberado.*Conectar/);
});
