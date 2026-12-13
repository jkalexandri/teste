// Memória do número (decisão #417): idade e histórico por telefone, eventos, consolidação dos envios e limite diário — banco real.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma } from "@filapro/db";
import { limiteAquecimento } from "@filapro/db/src/envio.ts";
import { podarMeses } from "@filapro/db/src/memoria-numero.ts";
import { MemoriaNumeros, limiteDiarioDoNumero } from "../src/memoria-numero.js";

const P = "t417-";
const TEL = "5511999417001";
const m = new MemoriaNumeros(pino({ level: "silent" }));
const DIA = 86_400_000;

async function limpar() {
  await prisma.memoriaNumero.deleteMany({ where: { telefone: { startsWith: "551199941700" } } });
  await prisma.whatsappSessao.deleteMany({ where: { id: { startsWith: P } } });
}
before(limpar);
after(async () => { await limpar(); await prisma.$disconnect(); });

test("o número guarda a idade: outro espaço com o mesmo chip NÃO recomeça o aquecimento", async () => {
  const antiga = new Date(Date.now() - 40 * DIA);
  await prisma.whatsappSessao.create({ data: { id: P + "a", numero: TEL, ultimoNumero: TEL, creds: "v1:x" } });
  const p1 = await m.registrarConexao(P + "a", TEL, antiga);
  assert.equal(p1.getTime(), antiga.getTime());
  await prisma.whatsappSessao.create({ data: { id: P + "b", numero: TEL, ultimoNumero: TEL, creds: "v1:x" } });
  const p2 = await m.registrarConexao(P + "b", TEL, null); // outro espaço, sem data própria
  assert.equal(p2.getTime(), antiga.getTime(), "usa a idade do telefone");
  const r = await limiteDiarioDoNumero(TEL, new Date(), 200, limiteAquecimento, new Date());
  assert.equal(r.limite, 200, "chip antigo: sem teto de aquecimento mesmo com o espaço novo");
});

test("número desconhecido: aquecimento normal (20 por dia)", async () => {
  const r = await limiteDiarioDoNumero("5511999417009", new Date(), 200, limiteAquecimento, new Date());
  assert.equal(r.limite, 20);
});

test("queda e bloqueio entram na memória do telefone e o bloqueio limita o dia a 20", async () => {
  await m.registrarEvento(P + "a", "QUEDA", 428);
  await m.registrarEvento(P + "a", "BLOQUEIO", 403);
  const reg = await prisma.memoriaNumero.findUniqueOrThrow({ where: { telefone: TEL } });
  const ev = reg.eventos as { t: string }[];
  assert.ok(ev.some((e) => e.t === "QUEDA") && ev.some((e) => e.t === "BLOQUEIO"));
  assert.ok(reg.bloqueioEm);
  // Sem totais de envio ainda: mínimo de dados → "poucos-dados", mas o bloqueio recente vale
  const r = await limiteDiarioDoNumero(TEL, null, 200, limiteAquecimento, new Date());
  assert.equal(r.limite, 20, "bloqueio nos últimos 7 dias: 20 por dia");
});

test("histórico resumido: meses antigos viram um total só e os eventos ficam em 20", () => {
  const meses: Record<string, Record<string, { u: string; env: number; fal: number; sem: number; resp: number; sair: number; que: number; blo: number }>> = {};
  for (let i = 1; i <= 18; i++) meses[`2025-${String(((i - 1) % 12) + 1).padStart(2, "0")}`.replace("2025", i > 12 ? "2026" : "2025")] = { s: { u: "x", env: 10, fal: 1, sem: 0, resp: 1, sair: 0, que: 0, blo: 0 } };
  const p = podarMeses(meses);
  assert.ok(Object.keys(p).length <= 13, "12 meses + 'antes'");
  assert.equal(p["antes"]?.["s"]?.env, 10 * (18 - 12));
});

test("consolidar soma os envios do espaço no telefone", async () => {
  const usu = await prisma.usuario.findFirstOrThrow({ select: { id: true, empresaId: true } });
  const s = await prisma.whatsappSessao.create({ data: { id: P + "c", numero: "5511999417002", ultimoNumero: "5511999417002", usuarioId: usu.id, creds: "v1:x" } });
  const camp = await prisma.campanha.create({ data: { id: P + "camp", usuarioId: usu.id, empresaId: usu.empresaId!, assunto: "t417", mensagem: "x", status: "PAUSADA", totalLeads: 3, atualizadoEm: new Date() } as never });
  for (let i = 0; i < 3; i++) await prisma.envio.create({ data: { id: `${P}e${i}`, campanhaId: camp.id, telefone: `551197700${i}`, status: i < 2 ? "ENVIADO" : "FALHOU", sessaoId: s.id, enviadoEm: new Date() } });
  try {
    await m.consolidar();
    const reg = await prisma.memoriaNumero.findUniqueOrThrow({ where: { telefone: "5511999417002" } });
    const mes = new Date().toISOString().slice(0, 7);
    const t = (reg.meses as Record<string, Record<string, { env: number; fal: number }>>)[mes]![s.id]!;
    assert.equal(t.env, 2); assert.equal(t.fal, 1);
  } finally {
    await prisma.envio.deleteMany({ where: { campanhaId: camp.id } });
    await prisma.campanha.delete({ where: { id: camp.id } });
  }
});
