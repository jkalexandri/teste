// Painel de Avisos (decisão #439): canais por tipo de aviso (WhatsApp e Celular) e as repetições corrigidas
// (leads esperando com o WhatsApp fora = 1 aviso por desconexão; áudio = 1 aviso só).
// Banco real (compartilhado): cada teste usa os seus próprios registros e devolve ConfigVenda.avisosFixos como estava.
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { canaisPara, canaisDoAviso } from "@filapro/db/src/avisos-tipos.ts";
import { Avisador } from "../src/avisos.js";
import { Atendente, TEXTO_AUDIO } from "../src/conversas.js";
import type { Conteudo, Remetente } from "../src/disparos.js";

const EMP = "teste-avc-emp", USU = "teste-avc-usu", SA = "teste-avc-sa", TEL = "5511990002222";
const NUM_AVISOS = "5511988881111";
const log = pino({ level: "silent" });

class Falso implements Remetente {
  conectadoAgora = true;
  enviados: { jid: string; conteudo: Conteudo }[] = [];
  conectado() { return this.conectadoAgora; }
  async verificarNumero(_s: string, tel: string) { return `${tel}@s.whatsapp.net`; }
  async digitando() {}
  async enviar(_s: string, jid: string, conteudo: Conteudo) { this.enviados.push({ jid, conteudo }); return undefined; }
}

let wa: Falso, at: Atendente, av: Avisador;
/** Avisos que saíram pelo WhatsApp da plataforma (Atendente e Avisador usam o mesmo notificar falso) */
let avisos: { para: string; texto: string }[] = [];
let fixosAntes: unknown = undefined;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function aguardar() { for (let i = 0; i < 100 && at.pendentes(); i++) await espera(20); await espera(200); }
const fixos = (v: unknown) => prisma.configVenda.upsert({ where: { id: "config" }, update: { avisosFixos: v as object }, create: { id: "config", avisosFixos: v as object } });
let n = 0;
/** Lead novo; `{ telefone: TEL }` para o lead que vai escrever pelo receber */
const novoLead = (extra: Record<string, unknown> = {}) => {
  n++;
  return prisma.lead.create({ data: { codigo: `TAVC${n}`, nome: `Lead ${n}`, telefone: `55119900033${String(n).padStart(2, "0")}`, usuarioId: USU, empresaId: EMP, codigoUsuario: "TAVU", codigoEmpresa: "TAVE", ...extra } });
};

before(async () => {
  fixosAntes = (await prisma.configVenda.findUnique({ where: { id: "config" }, select: { avisosFixos: true } }))?.avisosFixos;
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.whatsappSessao.deleteMany({ where: { usuarioId: USU } });
  await prisma.usuario.deleteMany({ where: { id: { in: [USU, SA] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "TAVE", nome: "Empresa Avisos Canais", modulo: Modulo.INDIVIDUAL, pacote: "Teste", limiteUsuarios: 1, expiraEm: new Date("2030-01-01") } });
  await prisma.usuario.create({ data: { id: USU, codigo: "TAVU", nome: "Vendedor", email: "avc@teste.local", numeroAvisos: NUM_AVISOS, cargo: Cargo.USUARIO, empresaId: EMP } });
  // Super Admin de teste BLOQUEADO: não entra na lista de Super Admins ativos que outros testes usam
  await prisma.usuario.create({ data: { id: SA, codigo: "TAVS", nome: "Super", email: "avc-sa@teste.local", cargo: Cargo.SUPERADMIN, status: "BLOQUEADO" } });
});
beforeEach(async () => {
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.whatsappSessao.deleteMany({ where: { usuarioId: USU } });
  await prisma.avisoEnviado.deleteMany({ where: { usuarioId: { in: [USU, SA] } } });
  await prisma.avisoPendente.deleteMany({ where: { usuarioId: { in: [USU, SA] } } });
  await prisma.usuario.update({ where: { id: USU }, data: { iaConversas: true, avisoCanais: {}, avisoCelular: true, avisoQuente: true, avisoRespondeu: true, ultimoAvisoEm: null, silencioAtivo: false } });
  await fixos({});
  wa = new Falso();
  avisos = [];
  const notificar = async (para: string, texto: string) => { avisos.push({ para, texto }); };
  av = new Avisador(log, { notificar });
  at = new Atendente(wa, log, { pastaArquivos: "/tmp", esperaMs: () => 0, notificar, avisos: av });
});
after(async () => {
  at?.parar();
  await fixos(fixosAntes ?? {});
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.whatsappSessao.deleteMany({ where: { usuarioId: USU } });
  await prisma.avisoEnviado.deleteMany({ where: { usuarioId: { in: [USU, SA] } } });
  await prisma.avisoPendente.deleteMany({ where: { usuarioId: { in: [USU, SA] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [USU, SA] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("tipo do usuário com WhatsApp ligado e Celular desligado: só o WhatsApp sai", async () => {
  await prisma.usuario.update({ where: { id: USU }, data: { avisoCanais: { audio: { w: true, c: false } } } });
  assert.deepEqual(await canaisDoAviso(USU, "audio"), { whatsapp: true, celular: false });
  await novoLead({ telefone: TEL });
  await at.receber(USU, USU, TEL, { texto: "", tipo: "audio" });
  await aguardar();
  assert.equal(wa.enviados[0]?.conteudo.texto, TEXTO_AUDIO);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0]!.texto, /mandou um áudio/);
  assert.equal(avisos[0]!.para, NUM_AVISOS);
});

test("tipo fixo desligado pelo Super Admin (ConfigVenda.avisosFixos) não sai para o usuário", async () => {
  await fixos({ "ia-limite": { w: false, c: false } });
  assert.deepEqual(await canaisDoAviso(USU, "ia-limite"), { whatsapp: false, celular: false });
  // Mesmo que o usuário tente ligar na tela, o aviso fixo segue a escolha do Super Admin
  await prisma.usuario.update({ where: { id: USU }, data: { avisoCanais: { "ia-limite": { w: true, c: true } } } });
  assert.deepEqual(await canaisDoAviso(USU, "ia-limite"), { whatsapp: false, celular: false });
  const l = await novoLead({ telefone: TEL });
  await prisma.mensagem.createMany({ data: Array.from({ length: 200 }, () => ({ leadId: l.id, autor: "IA" as const, texto: "ok" })) });
  await at.receber(USU, USU, TEL, { texto: "Mais uma pergunta", tipo: "texto" });
  await aguardar();
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).iaPausada, true, "a IA parou pelo limite");
  assert.equal(avisos.filter((a) => /parou de responder/.test(a.texto)).length, 0, "aviso fixo desligado: não sai");
  assert.equal(await prisma.avisoEnviado.count({ where: { usuarioId: USU, chave: { startsWith: "limite-ia|" } } }), 0, "desligado nos dois canais: a chave não é reservada");
});

test("Super Admin recebe o tipo fixo pelas chaves dele, não pela escolha para todos", async () => {
  await fixos({ "ia-limite": { w: false, c: false } });
  assert.deepEqual(await canaisDoAviso(SA, "ia-limite"), { whatsapp: true, celular: true }, "padrão do Super Admin: ligado");
  await prisma.usuario.update({ where: { id: SA }, data: { avisoCanais: { "ia-limite": { w: false, c: true } } } });
  assert.deepEqual(await canaisDoAviso(SA, "ia-limite"), { whatsapp: false, celular: true });
  // Avisos da plataforma: só o Super Admin recebe
  assert.deepEqual(canaisPara({ cargo: "USUARIO" }, "plataforma-numero", {}), { whatsapp: false, celular: false });
  assert.deepEqual(canaisPara({ cargo: "SUPERADMIN" }, "plataforma-numero", {}), { whatsapp: true, celular: true });
});

test("escolhas antigas (avisoQuente=false, sem avisoCanais) continuam valendo", async () => {
  assert.deepEqual(canaisPara({ cargo: "USUARIO", avisoQuente: false }, "quente", {}), { whatsapp: false, celular: false });
  assert.deepEqual(canaisPara({ cargo: "USUARIO", avisoRespondeu: true, avisoCelular: false }, "respondeu", {}), { whatsapp: true, celular: false });
  await prisma.usuario.update({ where: { id: USU }, data: { avisoQuente: false } });
  assert.deepEqual(await canaisDoAviso(USU, "quente"), { whatsapp: false, celular: false });
  await av.avisar("QUENTE", USU, "🔥 Lead Quente: Maria");
  assert.equal(avisos.length, 0);
  // Salvou a tela nova: a escolha nova vale no lugar da antiga
  await prisma.usuario.update({ where: { id: USU }, data: { avisoCanais: { quente: { w: true, c: false } } } });
  await av.avisar("QUENTE", USU, "🔥 Lead Quente: Ana");
  assert.deepEqual(avisos.map((a) => a.texto), ["🔥 Lead Quente: Ana"]);
});

test("resumo do silêncio separa os canais: o WhatsApp recebe só o que está ligado nele", async () => {
  await prisma.avisoPendente.create({ data: { usuarioId: USU, texto: "💬 só no WhatsApp", whatsapp: true, celular: false } });
  await prisma.avisoPendente.create({ data: { usuarioId: USU, texto: "🔥 só no celular", whatsapp: false, celular: true } });
  await av.enviarResumos();
  assert.deepEqual(avisos.map((a) => a.texto), ["💬 só no WhatsApp"]);
  assert.equal(await prisma.avisoPendente.count({ where: { usuarioId: USU } }), 0);
});

test("leads esperando com o WhatsApp fora: 3 leads = 1 aviso por desconexão", async () => {
  const agora = new Date();
  at = new Atendente(wa, log, { pastaArquivos: "/tmp", esperaMs: () => 0, notificar: async (para, texto) => { avisos.push({ para, texto }); }, avisos: av, agora: () => agora });
  wa.conectadoAgora = false;
  const desde = new Date(agora.getTime() - 10 * 60_000);
  const leads = [await novoLead({ respostaPendenteDesde: desde }), await novoLead({ respostaPendenteDesde: desde }), await novoLead({ respostaPendenteDesde: desde })];
  for (const l of leads) await at.processar(l.id);
  at.parar();
  const esperando = avisos.filter((a) => /leads aguardam/.test(a.texto));
  assert.equal(esperando.length, 1, "um aviso só para a mesma desconexão");
  assert.match(esperando[0]!.texto, /3 leads aguardam/);

  // O número conectou e caiu de novo: desconexão nova = aviso novo
  avisos = [];
  await prisma.whatsappSessao.create({ data: { id: USU, usuarioId: USU, status: "RECONECTANDO", conectadoEm: new Date(agora.getTime() - 3600_000), quedaEm: new Date(agora.getTime() - 60_000) } });
  await prisma.lead.updateMany({ where: { usuarioId: USU }, data: { avisoEsperaEm: null } });
  for (const l of leads) await at.processar(l.id);
  at.parar();
  assert.equal(avisos.filter((a) => /leads aguardam/.test(a.texto)).length, 1);

  // Continua fora (caiu de vez, sem reconectar): não repete
  avisos = [];
  await prisma.whatsappSessao.update({ where: { id: USU }, data: { status: "DESCONECTADO", quedaEm: null } });
  await prisma.lead.updateMany({ where: { usuarioId: USU }, data: { avisoEsperaEm: null } });
  for (const l of leads) await at.processar(l.id);
  at.parar();
  assert.equal(avisos.length, 0, "mesma desconexão: não repete");
});

test("áudio: sai só o aviso de áudio (sem o \"lead respondeu\" repetido); com o áudio desligado, sai o \"lead respondeu\"", async () => {
  await novoLead({ telefone: TEL });
  await at.receber(USU, USU, TEL, { texto: "", tipo: "audio" });
  await aguardar();
  assert.deepEqual(avisos.map((a) => a.texto.slice(0, 2)), ["🎤"], "um aviso só para o mesmo áudio");

  // Desligou os dois canais do aviso de áudio: ninguém deixa de saber, sai o "lead respondeu"
  avisos = [];
  await prisma.usuario.update({ where: { id: USU }, data: { avisoCanais: { audio: { w: false, c: false } }, ultimoAvisoEm: null } });
  await at.receber(USU, USU, TEL, { texto: "", tipo: "audio" });
  await aguardar();
  assert.equal(avisos.length, 1);
  assert.match(avisos[0]!.texto, /respondeu: \(áudio\)/);
});
