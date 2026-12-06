// Testes da etapa 3 dos IPs (decisão #322): queda confirmada, fila da troca (1 por vez), mensagens, volta do IP — banco real.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo, TipoIp } from "@filapro/db";
import { GestorIps } from "../src/ips.js";

const P = "teste-queda-";
const log = pino({ level: "silent" });
let g: GestorIps;
let vivos: Record<string, boolean> = {};
let cfgAntes: { ipsAtivadoEm: Date | null } | null = null;
const avisos: { donoId: string; texto: string }[] = [];
const alertas: string[] = []; const caidos: string[] = []; const voltaram: string[] = [];
const acoes = { aoCair: async (id: string) => { caidos.push(id); }, aoVoltar: async (id: string) => { voltaram.push(id); }, alerta: async (t: string) => { alertas.push(t); } };

async function limpar() {
  await prisma.whatsappSessao.updateMany({ where: { id: { not: { startsWith: P } }, OR: [{ ipLegado: true }, { migrarIp: true }, { trocaIp: true }] }, data: { ipLegado: false, migrarIp: false, trocaIp: false } });
  await prisma.whatsappSessao.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.ipWhatsapp.deleteMany({ where: { endereco: { startsWith: "10.8." } } });
}
const ip = (n: number) => prisma.ipWhatsapp.create({ data: { id: P + "ip" + n, endereco: `10.8.0.${n}`, porta: 8000, tipo: TipoIp.INDIVIDUAL, vagas: 2 } });
const sessao = (id: string, usuarioId: string, ipId: string | null) => prisma.whatsappSessao.create({ data: { id: P + id, usuarioId, ipId, creds: "v1:x" } });
const u = (e: string) => P + "u-" + e;
const ipDe = async (id: string) => (await prisma.whatsappSessao.findUniqueOrThrow({ where: { id: P + id } })).ipId;
const sessaoDe = (id: string) => prisma.whatsappSessao.findUniqueOrThrow({ where: { id: P + id } });
/** Faz a queda parecer antiga (passou o tempo de espera) */
const envelhecer = (n: number) => prisma.ipWhatsapp.update({ where: { id: P + "ip" + n }, data: { quedaEm: new Date(Date.now() - 6 * 60_000) } });

before(async () => {
  cfgAntes = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { ipsAtivadoEm: true } });
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.empresa.deleteMany({ where: { id: { startsWith: P } } });
  for (const e of ["a", "b", "c"]) {
    await prisma.empresa.create({ data: { id: P + e, codigo: "Q" + e, nome: e, modulo: Modulo.INDIVIDUAL, pacote: "T", limiteUsuarios: 1, expiraEm: new Date("2030-01-01") } });
    await prisma.usuario.create({ data: { id: P + "u-" + e, codigo: "QU" + e, nome: e, email: `${e}@queda.local`, cargo: Cargo.USUARIO, empresaId: P + e } });
  }
});
beforeEach(async () => {
  await limpar();
  alertas.length = caidos.length = voltaram.length = 0; vivos = {};
  await prisma.configVenda.upsert({ where: { id: "config" }, update: { ipsAtivadoEm: new Date(), ipsEsperaQuedaMin: 5, ipsIntervaloMigracaoMin: 3 }, create: { id: "config", ipsAtivadoEm: new Date() } });
  avisos.length = 0;
  g = new GestorIps(log, async (i) => (vivos[i.endereco] === false ? { ok: false, erro: "Tempo esgotado: o IP não respondeu." } : { ok: true, erro: "" }), async (donoId, texto) => { avisos.push({ donoId, texto }); });
});
after(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.empresa.deleteMany({ where: { id: { startsWith: P } } });
  await prisma.configVenda.update({ where: { id: "config" }, data: { ipsAtivadoEm: cfgAntes?.ipsAtivadoEm ?? null } });
  await prisma.$disconnect();
});

test("falha isolada não derruba nada: só marca o início da queda e espera confirmar", async () => {
  await ip(1); await sessao("a", u("a"), P + "ip1");
  vivos["10.8.0.1"] = false;
  await g.verificarIps(acoes);
  const i = await prisma.ipWhatsapp.findUniqueOrThrow({ where: { id: P + "ip1" } });
  assert.ok(i.quedaEm); assert.equal(i.quedaConfirmadaEm, null); assert.equal(i.estado, "FALHA");
  assert.equal((await sessaoDe("a")).trocaIp, false); assert.equal(caidos.length, 0);
  assert.equal(typeof (await g.resolver(P + "a")), "object"); // ainda conecta pelo IP (queda não confirmada)
});

test("IP volta antes de 5 min: tudo normal, sem troca", async () => {
  await ip(1); await sessao("a", u("a"), P + "ip1");
  vivos["10.8.0.1"] = false; await g.verificarIps(acoes);
  vivos["10.8.0.1"] = true; await g.verificarIps(acoes);
  const i = await prisma.ipWhatsapp.findUniqueOrThrow({ where: { id: P + "ip1" } });
  assert.equal(i.quedaEm, null); assert.equal(i.estado, "OK"); assert.equal(caidos.length, 0);
});

test("queda confirmada após 5 min: números entram na fila, avisa e alerta", async () => {
  await ip(1); await ip(2);
  await sessao("a", u("a"), P + "ip1"); await sessao("b", u("b"), P + "ip1");
  vivos["10.8.0.1"] = false; await g.verificarIps(acoes); await envelhecer(1); await g.verificarIps(acoes);
  assert.equal((await sessaoDe("a")).trocaIp, true); assert.equal((await sessaoDe("b")).trocaIp, true);
  assert.deepEqual(caidos.sort(), [P + "a", P + "b"]);
  assert.equal(alertas.length, 1);
  assert.match((await sessaoDe("a")).erro ?? "", /Refazendo a conexão com a troca de IP.*3 minutos/);
  assert.match((await sessaoDe("b")).erro ?? "", /fila para a troca de IP \(posição 2\).*6 minutos/);
  const r = await g.resolver(P + "a");
  assert.ok(typeof r === "object" && "aguardando" in r); // não conecta pelo IP que caiu
  assert.ok((await prisma.log.count({ where: { texto: { contains: "10.8.0.1:8000 caiu" } } })) >= 1);
});

test("troca: 1 número por vez, para IP livre, e nunca volta ao IP que caiu", async () => {
  await ip(1); await ip(2);
  await sessao("a", u("a"), P + "ip1"); await sessao("b", u("b"), P + "ip1");
  vivos["10.8.0.1"] = false; await g.verificarIps(acoes); await envelhecer(1); await g.verificarIps(acoes);
  const um = await g.migrarUm();
  assert.equal(um, P + "a");
  assert.equal(await ipDe("a"), P + "ip2"); assert.equal((await sessaoDe("a")).trocaIp, false);
  assert.equal(await ipDe("b"), P + "ip1"); // o segundo espera a próxima rodada
  assert.match((await sessaoDe("b")).erro ?? "", /Refazendo a conexão.*3 minutos/); // previsão atualizada
  assert.equal(await g.migrarUm(), P + "b");
  assert.equal(await ipDe("b"), P + "ip2");
  assert.equal(await g.migrarUm(), null);
});

test("troca sem IP livre: número espera vaga e conecta quando um IP novo é cadastrado", async () => {
  await ip(1); await sessao("a", u("a"), P + "ip1");
  vivos["10.8.0.1"] = false; await g.verificarIps(acoes); await envelhecer(1); await g.verificarIps(acoes);
  assert.equal(await g.migrarUm(), "sem-vaga");
  const s = await sessaoDe("a");
  assert.equal(s.aguardandoIp, true); assert.equal(s.ipId, null); assert.match(s.erro ?? "", /esperando um IP livre/);
  await ip(2);
  const liberados: string[] = [];
  assert.equal(await g.reavaliarAguardando(async (id) => { liberados.push(id); }), 1);
  assert.deepEqual(liberados, [P + "a"]); assert.equal(await ipDe("a"), P + "ip2");
});

test("IP volta depois de confirmado: quem não trocou volta a conectar nele", async () => {
  await ip(1); await sessao("a", u("a"), P + "ip1");
  vivos["10.8.0.1"] = false; await g.verificarIps(acoes); await envelhecer(1); await g.verificarIps(acoes);
  vivos["10.8.0.1"] = true; await g.verificarIps(acoes);
  const s = await sessaoDe("a");
  assert.equal(s.trocaIp, false); assert.equal(s.ipId, P + "ip1");
  assert.deepEqual(voltaram, [P + "a"]);
  assert.equal((await prisma.ipWhatsapp.findUniqueOrThrow({ where: { id: P + "ip1" } })).quedaConfirmadaEm, null);
});

test("alerta de queda é enviado uma vez só", async () => {
  await ip(1); await sessao("a", u("a"), P + "ip1");
  vivos["10.8.0.1"] = false; await g.verificarIps(acoes); await envelhecer(1);
  await g.verificarIps(acoes); await g.verificarIps(acoes); await g.verificarIps(acoes);
  assert.equal(alertas.length, 1);
});

test("avisos por WhatsApp ao dono: queda, troca concluída e IP que volta", async () => {
  await ip(1); await ip(2); await sessao("a", u("a"), P + "ip1");
  vivos["10.8.0.1"] = false; await g.verificarIps(acoes); await envelhecer(1); await g.verificarIps(acoes);
  assert.equal(avisos.length, 1); assert.equal(avisos[0]!.donoId, u("a")); assert.match(avisos[0]!.texto, /Refazendo a conexão com a troca de IP.*minutos/);
  await g.migrarUm();
  assert.match(avisos[1]!.texto, /Troca de IP concluída/);
});

test("avisos: IP volta antes da troca e troca sem IP livre", async () => {
  await ip(1); await sessao("a", u("a"), P + "ip1");
  vivos["10.8.0.1"] = false; await g.verificarIps(acoes); await envelhecer(1); await g.verificarIps(acoes);
  avisos.length = 0;
  assert.equal(await g.migrarUm(), "sem-vaga");
  assert.match(avisos[0]!.texto, /esperando um IP livre/);
  await prisma.whatsappSessao.update({ where: { id: P + "a" }, data: { aguardandoIp: false, trocaIp: true, ipId: P + "ip1" } });
  avisos.length = 0; vivos["10.8.0.1"] = true; await g.verificarIps(acoes);
  assert.match(avisos[0]!.texto, /normalizou/);
});
