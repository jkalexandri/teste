// Testes do motor de disparos (etapa 8b) com um WhatsApp simulado e o banco real.
// Rodar: DATABASE_URL=... pnpm --filter worker test
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, StatusCampanha, StatusEnvio, StatusLead, Modulo, Cargo } from "@filapro/db";
import { limparCacheManutencao } from "../src/manutencao.js";
import { MOTIVO_CONTA, motivoContaSemAcesso } from "../src/conta-acesso.js";
import { MotorDisparos, MOTIVO_ESPERA_CAMPANHA, MOTIVO_ENVIANDO, MOTIVO_INTERROMPIDO, MOTIVO_PAUSA_30, MOTIVO_DESCONECTADO, MOTIVO_JANELA, type Conteudo, type Remetente } from "../src/disparos.js";
import { deslocamentoInicioDia } from "@filapro/db/src/envio.ts";

const EMP = "teste-motor-emp", USU = "teste-motor-usu";
// Segunda-feira, 23/11/2026, 11:00 em São Paulo (dentro da janela 8h–20h)
let agora = new Date("2026-11-23T14:00:00Z");

class Falso implements Remetente {
  conectadoAgora = true;
  semWhatsapp = new Set<string>();
  falhar = false;
  /** Falha só na N-ésima chamada de envio (1 = a primeira), para testar a 2ª parte do "Quebrado em 2" */
  falharNaChamada: number | null = null;
  chamadas = 0;
  digitandoMs: number[] = [];
  enviados: { jid: string; conteudo: Conteudo }[] = [];
  conectado() { return this.conectadoAgora; }
  async verificarNumero(_s: string, tel: string) { return this.semWhatsapp.has(tel) ? null : `${tel}@s.whatsapp.net`; }
  async digitando(_s: string, _j: string, ms: number) { this.digitandoMs.push(ms); }
  async enviar(_s: string, jid: string, conteudo: Conteudo) {
    this.chamadas++;
    if (this.falhar || this.chamadas === this.falharNaChamada) throw new Error("erro simulado");
    this.enviados.push({ jid, conteudo });
  }
}

let wa: Falso;
let motor: MotorDisparos;
let avisos: { para: string; texto: string }[] = [];
const log = pino({ level: "silent" });

async function lead(n: number, extra: Record<string, unknown> = {}) {
  return prisma.lead.create({
    data: { codigo: `TM${n}`, nome: `Lead ${n} Silva`, telefone: `55119900${String(n).padStart(5, "0")}`, usuarioId: USU, empresaId: EMP, codigoUsuario: "TMU", codigoEmpresa: "TME", ...extra },
  });
}
async function campanha(leads: { id: string; telefone: string; nome: string }[], extra: Record<string, unknown> = {}) {
  const c = await prisma.campanha.create({
    data: { usuarioId: USU, empresaId: EMP, assunto: "Teste motor", mensagem: "{saudacao} {nome}, tudo bem?", status: StatusCampanha.EM_ANDAMENTO, iniciadaEm: agora, totalLeads: leads.length, randomizar: false, ...extra },
  });
  await prisma.envio.createMany({ data: leads.map((l, i) => ({ campanhaId: c.id, leadId: l.id, telefone: l.telefone, nome: l.nome, ordem: i })) });
  return c;
}
async function rodar(limite = 200) {
  const r = [];
  for (let i = 0; i < limite; i++) {
    const p = await motor.passo(USU);
    r.push(p);
    if (p.acao === "nada" || (p.acao === "aguardar" && p.esperaMs > 0)) break;
  }
  return r;
}
const status = (id: string) => prisma.campanha.findUniqueOrThrow({ where: { id } });

before(async () => {
  await prisma.empresa.deleteMany({ where: { id: EMP } }).catch(() => undefined);
  await prisma.empresa.create({ data: { id: EMP, codigo: "TME", nome: "Empresa Motor", modulo: Modulo.EMPRESARIAL, pacote: "Teste", limiteUsuarios: 5, expiraEm: new Date("2030-01-01") } });
  await prisma.usuario.create({ data: { id: USU, codigo: "TMU", nome: "Usuário Motor", email: "motor@teste.local", whatsapp: "(11) 97777-1234", cargo: Cargo.USUARIO, empresaId: EMP } });
  await prisma.configEnvio.deleteMany();
});
beforeEach(async () => {
  agora = new Date("2026-11-23T14:00:00Z");
  await prisma.campanha.deleteMany({ where: { usuarioId: USU } });
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.whatsappSessao.deleteMany({ where: { id: USU } });
  await prisma.whatsappSessao.create({ data: { id: USU, usuarioId: USU, status: "CONECTADO", primeiraConexaoEm: new Date("2026-09-01") } });
  // Início do período antes do relógio do teste (senão os envios do relógio fixo ficam "fora" do período e o saldo não conta)
  await prisma.empresa.update({ where: { id: EMP }, data: { limiteDisparos: null, janelaInicio: 480, janelaFim: 1200, inicioPeriodo: new Date(agora.getTime() - 86400_000) } });
  wa = new Falso();
  avisos = [];
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: () => 0.5, notificar: async (para, texto) => { avisos.push({ para, texto }); } });
});
after(async () => {
  await prisma.campanha.deleteMany({ where: { usuarioId: USU } });
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("envia a fila com nome, saudação e descadastro, e conclui a campanha", async () => {
  const ls = [await lead(1), await lead(2), await lead(3)];
  const c = await campanha(ls);
  const r = await rodar();
  assert.equal(wa.enviados.length, 3);
  assert.match(wa.enviados[0]!.conteudo.texto, /^(Oi|Olá|Bom dia) Lead, tudo bem\?/);
  assert.match(wa.enviados[0]!.conteudo.texto, /responda \*SAIR\*/);
  // Intervalo entre envios dentro do modo Conservador (30 a 60 s)
  const espera = r.find((x) => x.acao === "enviou")!.esperaMs;
  assert.ok(espera >= 30_000 && espera <= 60_000, String(espera));
  assert.equal((await status(c.id)).status, StatusCampanha.CONCLUIDA);
  assert.equal(await prisma.envio.count({ where: { campanhaId: c.id, status: StatusEnvio.ENVIADO } }), 3);
});

test("troca de WhatsApp: com a espera ligada nada sai (e a campanha segue Em andamento); vencida, volta a enviar", async () => {
  const ls = [await lead(1), await lead(2)];
  const c = await campanha(ls);
  await prisma.campanha.update({ where: { id: c.id }, data: { pausaTrocaAte: new Date(agora.getTime() + 2 * 60_000), trocaConfirmada: true } });
  const r = await rodar();
  assert.equal(r[0]!.acao, "nada");
  assert.equal(wa.enviados.length, 0);
  assert.equal((await status(c.id)).status, StatusCampanha.EM_ANDAMENTO);
  // Passaram 2 minutos: a espera vence e o envio recomeça sozinho
  agora = new Date(agora.getTime() + 2 * 60_000 + 1000);
  await rodar();
  assert.equal(wa.enviados.length, 2);
  agora = new Date("2026-11-23T14:00:00Z");
});

test("pula: inativo, pediu para sair, sem WhatsApp, bloqueio 24h e 2 sem resposta em 30 dias", async () => {
  const inativo = await lead(1, { ativo: false });
  const saiu = await lead(2, { status: StatusLead.PEDIU_SAIR, pediuSairEm: agora });
  const semWa = await lead(3);
  const recente = await lead(4);
  const insistido = await lead(5);
  const ok = await lead(6);
  wa.semWhatsapp.add(semWa.telefone);
  // "recente" recebeu há 2 h numa outra campanha; "insistido" recebeu 2 vezes nos últimos 30 dias sem responder
  const antiga = await campanha([], { status: StatusCampanha.CONCLUIDA });
  await prisma.envio.createMany({
    data: [
      { campanhaId: antiga.id, telefone: recente.telefone, status: StatusEnvio.ENVIADO, enviadoEm: new Date(agora.getTime() - 2 * 3600_000) },
      { campanhaId: antiga.id, telefone: insistido.telefone, status: StatusEnvio.ENVIADO, enviadoEm: new Date(agora.getTime() - 10 * 86400_000) },
    ],
  });
  const antiga2 = await campanha([], { status: StatusCampanha.CONCLUIDA });
  await prisma.envio.create({ data: { campanhaId: antiga2.id, telefone: insistido.telefone, status: StatusEnvio.ENVIADO, enviadoEm: new Date(agora.getTime() - 5 * 86400_000) } });

  const c = await campanha([inativo, saiu, semWa, recente, insistido, ok]);
  await rodar();
  const motivos = Object.fromEntries((await prisma.envio.findMany({ where: { campanhaId: c.id } })).map((e) => [e.telefone, `${e.status}:${e.motivo ?? ""}`]));
  assert.equal(motivos[inativo.telefone], "PULADO:Lead inativo");
  assert.equal(motivos[saiu.telefone], "PULADO:Pediu para sair");
  assert.equal(motivos[semWa.telefone], "PULADO:Sem WhatsApp");
  assert.equal(motivos[recente.telefone], "PULADO:Bloqueio 24h");
  assert.equal(motivos[insistido.telefone], "PULADO:2 mensagens sem resposta em 30 dias");
  assert.equal(motivos[ok.telefone], "ENVIADO:");
  assert.equal(wa.enviados.length, 1);
});

test("fora da janela (domingo, feriado, madrugada) não envia e avisa", async () => {
  const c = await campanha([await lead(1)]);
  agora = new Date("2026-11-22T14:00:00Z"); // domingo
  assert.equal((await motor.passo(USU)).motivo, "domingo");
  agora = new Date("2026-11-20T14:00:00Z"); // 20/11 — feriado nacional
  assert.equal((await motor.passo(USU)).motivo, "feriado");
  agora = new Date("2026-11-23T09:00:00Z"); // segunda, 6h em SP
  assert.equal((await motor.passo(USU)).motivo, "fora do horário");
  assert.equal((await status(c.id)).motivo, MOTIVO_JANELA);
  assert.equal(wa.enviados.length, 0);
  agora = new Date("2026-11-23T14:00:00Z");
  await rodar();
  assert.equal(wa.enviados.length, 1);
  assert.equal((await status(c.id)).motivo, null);
});

test("WhatsApp desconectado pausa a campanha, e ela volta sozinha ao reconectar", async () => {
  const c = await campanha([await lead(1)]);
  wa.conectadoAgora = false;
  await motor.passo(USU);
  assert.equal((await status(c.id)).status, StatusCampanha.PAUSADA);
  assert.equal((await status(c.id)).motivo, MOTIVO_DESCONECTADO);
  assert.match(avisos[0]?.texto ?? "", /WhatsApp desconectou/);
  wa.conectadoAgora = true;
  await motor.ciclo();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(wa.enviados.length, 1);
});

test("campanha agendada começa sozinha na hora marcada", async () => {
  const c = await campanha([await lead(1)], { status: StatusCampanha.AGENDADA, agendadaPara: new Date(agora.getTime() + 3600_000), iniciadaEm: null });
  await motor.ciclo();
  assert.equal((await status(c.id)).status, StatusCampanha.AGENDADA);
  agora = new Date(agora.getTime() + 3600_000 + 1000);
  await motor.ciclo();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(wa.enviados.length, 1);
});

test("modo manutenção: nada sai durante a atualização e a campanha continua depois (decisão #103)", async () => {
  const c = await campanha([await lead(1), await lead(2)]);
  await prisma.manutencao.upsert({ where: { id: "geral" }, create: { id: "geral", ligada: true }, update: { ligada: true } });
  limparCacheManutencao();
  try {
    await motor.ciclo();
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(wa.enviados.length, 0);
    assert.equal((await status(c.id)).status, StatusCampanha.EM_ANDAMENTO);
  } finally {
    await prisma.manutencao.update({ where: { id: "geral" }, data: { ligada: false } });
    limparCacheManutencao();
  }
  await motor.ciclo();
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(wa.enviados.length, 2);
});

test("aquecimento: número novo envia no máximo 20 por dia", async () => {
  await prisma.whatsappSessao.update({ where: { id: USU }, data: { primeiraConexaoEm: agora } });
  const ls = [];
  for (let i = 1; i <= 22; i++) ls.push(await lead(i));
  const c = await campanha(ls);
  const r = await rodar(100);
  assert.equal(wa.enviados.length, 20);
  assert.equal(r.at(-1)!.motivo, "limite diário");
  // Não pausa (decisão #70): continua em andamento e avisa pelo WhatsApp da plataforma, uma vez só
  const s = await status(c.id);
  assert.equal(s.status, StatusCampanha.EM_ANDAMENTO);
  assert.match(s.motivo ?? "", /Limite diário/);
  await motor.passo(USU);
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0]!.para, "5511977771234");
  assert.match(avisos[0]!.texto, /limite de 20 envios de hoje/);
  // No dia seguinte (terça) volta a enviar sozinha
  agora = new Date("2026-11-24T14:00:00Z");
  await prisma.whatsappSessao.update({ where: { id: USU }, data: { primeiraConexaoEm: new Date("2026-11-23T10:00:00Z") } });
  await rodar();
  assert.equal(wa.enviados.length, 22);
});

test("5 falhas seguidas pausam a campanha", async () => {
  const ls = [];
  for (let i = 1; i <= 6; i++) ls.push(await lead(i));
  const c = await campanha(ls);
  wa.falhar = true;
  for (let i = 0; i < 5; i++) await motor.passo(USU);
  const s = await status(c.id);
  assert.equal(s.status, StatusCampanha.PAUSADA);
  assert.match(s.motivo ?? "", /5 falhas seguidas/);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0]!.texto, /foi pausada\. 5 falhas seguidas/);
});

test("mais de 30% sem WhatsApp pausa a campanha", async () => {
  const ls = [];
  for (let i = 1; i <= 25; i++) ls.push(await lead(i));
  ls.slice(0, 8).forEach((l) => wa.semWhatsapp.add(l.telefone));
  const c = await campanha(ls);
  // os 8 primeiros sem WhatsApp, depois envia; ao chegar em 20 processados (8/20 = 40%) pausa
  for (let i = 0; i < 40; i++) { const p = await motor.passo(USU); if (p.acao === "nada") break; if ((await status(c.id)).status !== StatusCampanha.EM_ANDAMENTO) break; }
  const s = await status(c.id);
  assert.equal(s.status, StatusCampanha.PAUSADA);
  assert.match(s.motivo ?? "", /não têm WhatsApp/);
});

test("retomar depois da pausa por 30% sem WhatsApp recomeça a conta (Módulo 6, A1)", async () => {
  const ls = [];
  for (let i = 1; i <= 60; i++) ls.push(await lead(i));
  ls.slice(0, 8).forEach((l) => wa.semWhatsapp.add(l.telefone));
  const c = await campanha(ls);
  for (let i = 0; i < 40; i++) { await motor.passo(USU); if ((await status(c.id)).status !== StatusCampanha.EM_ANDAMENTO) break; }
  assert.equal((await status(c.id)).status, StatusCampanha.PAUSADA);
  // o que a ação "Retomar" grava: base da conta = o que já foi processado
  const sem = await prisma.envio.count({ where: { campanhaId: c.id, motivo: "Sem WhatsApp" } });
  const proc = await prisma.envio.count({ where: { campanhaId: c.id, status: { not: StatusEnvio.PENDENTE } } });
  await prisma.campanha.update({ where: { id: c.id }, data: { status: StatusCampanha.EM_ANDAMENTO, motivo: null, baseSemWhatsapp: sem, baseProcessados: proc } });
  for (let i = 0; i < 5; i++) { await motor.passo(USU); agora = new Date(agora.getTime() + 120_000); }
  // com a conta recomeçada, poucos envios depois não pausam de novo
  assert.equal((await status(c.id)).status, StatusCampanha.EM_ANDAMENTO);
});

test("o ritmo do número sobrevive a um reinício do serviço (Módulo 6, M2)", async () => {
  const ls = [];
  for (let i = 1; i <= 52; i++) ls.push(await lead(i));
  await prisma.whatsappSessao.update({ where: { id: USU }, data: { primeiraConexaoEm: new Date("2026-01-01") } });
  await campanha(ls, { modo: "CONSERVADOR" });
  for (let i = 0; i < 30; i++) { await motor.passo(USU); agora = new Date(agora.getTime() + 120_000); }
  // "reinício": motor novo, sem nada na memória
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: () => 0.5 });
  const esperas = [];
  for (let i = 0; i < 22; i++) { esperas.push((await motor.passo(USU)).esperaMs); agora = new Date(agora.getTime() + 120_000); }
  // bloco de 50: o 50º envio no total (o 20º depois do reinício) tem a pausa de 10 min, como se o serviço não tivesse reiniciado
  assert.equal(esperas[19], 10 * 60_000);
});

test("duas campanhas do mesmo número: a segunda espera com motivo e respeita 30 min (Módulo 6, M8)", async () => {
  const l1 = [await lead(1), await lead(2)];
  const l2 = [await lead(3), await lead(4)];
  const c1 = await campanha(l1);
  await prisma.campanha.update({ where: { id: c1.id }, data: { iniciadaEm: new Date(agora.getTime() - 60_000) } });
  const c2 = await campanha(l2);
  await prisma.campanha.update({ where: { id: c2.id }, data: { iniciadaEm: agora } });
  await motor.passo(USU);
  // a 2ª mostra por que está parada
  assert.equal((await status(c2.id)).motivo, MOTIVO_ESPERA_CAMPANHA);
  for (let i = 0; i < 4; i++) { await motor.passo(USU); agora = new Date(agora.getTime() + 60_000); }
  assert.equal((await status(c1.id)).status, StatusCampanha.CONCLUIDA);
  // a 1ª acabou há poucos minutos: a 2ª não pode começar ainda, no mesmo número
  const r = await motor.passo(USU);
  assert.equal(r.acao, "aguardar");
  assert.equal((await status(c2.id)).motivo, MOTIVO_PAUSA_30);
  assert.equal(await prisma.envio.count({ where: { campanhaId: c2.id, status: "ENVIADO" } }), 0);
  // 31 min depois, começa
  agora = new Date(agora.getTime() + 31 * 60_000);
  await motor.passo(USU);
  assert.equal(await prisma.envio.count({ where: { campanhaId: c2.id, status: "ENVIADO" } }), 1);
  assert.equal((await status(c2.id)).motivo, null);
});

test("envio interrompido pela queda do serviço não é reenviado (Módulo 6, B4)", async () => {
  const ls = [await lead(1), await lead(2)];
  const c = await campanha(ls);
  // simula o serviço caindo com o 1º envio "saindo"
  await prisma.envio.updateMany({ where: { campanhaId: c.id, leadId: ls[0]!.id }, data: { motivo: MOTIVO_ENVIANDO } });
  for (let i = 0; i < 6; i++) { await motor.passo(USU); agora = new Date(agora.getTime() + 120_000); }
  const e1 = await prisma.envio.findFirstOrThrow({ where: { campanhaId: c.id, leadId: ls[0]!.id } });
  assert.equal(e1.status, "FALHOU");
  assert.equal(e1.motivo, MOTIVO_INTERROMPIDO);
  assert.equal(wa.enviados.filter((x) => x.jid.includes(ls[0]!.telefone)).length, 0);
  // o outro lead segue normalmente
  assert.equal((await prisma.envio.findFirstOrThrow({ where: { campanhaId: c.id, leadId: ls[1]!.id } })).status, "ENVIADO");
});

test("frase clara de saída marca Pediu para sair e tira da fila (Módulo 5, A2)", async () => {
  const ls = [await lead(1), await lead(2)];
  const c = await campanha(ls);
  await motor.registrarResposta(USU, ls[0]!.telefone, "Não quero mais receber mensagens");
  assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: ls[0]!.id } })).status, "PEDIU_SAIR");
  const e = await prisma.envio.findFirstOrThrow({ where: { campanhaId: c.id, leadId: ls[0]!.id } });
  assert.equal(e.status, "PULADO");
  assert.equal(e.motivo, "Pediu para sair");
  // recusa comum não marca
  await motor.registrarResposta(USU, ls[1]!.telefone, "não quero agora, me chama amanhã");
  assert.notEqual((await prisma.lead.findUniqueOrThrow({ where: { id: ls[1]!.id } })).status, "PEDIU_SAIR");
});

test("pausa maior entre blocos de tamanho variável", async () => {
  const ls = [];
  for (let i = 1; i <= 52; i++) ls.push(await lead(i));
  await prisma.whatsappSessao.update({ where: { id: USU }, data: { primeiraConexaoEm: new Date("2026-01-01") } });
  await campanha(ls, { modo: "CONSERVADOR" });
  const esperas = [];
  // o relógio anda 2 min por envio (assim não bate o limite por hora)
  for (let i = 0; i < 52; i++) { esperas.push((await motor.passo(USU)).esperaMs); agora = new Date(agora.getTime() + 120_000); }
  // sorteio 0,5 → bloco de 50 mensagens; a 50ª espera 10 minutos
  assert.equal(esperas[49], 10 * 60_000);
  assert.ok(esperas.slice(0, 49).every((e) => e < 60_001));
});

test("Camada 3: pausa longa de 15 a 30 min a cada 100 envios do número (decisão #241)", async () => {
  const ls = [];
  for (let i = 1; i <= 101; i++) ls.push(await lead(500 + i));
  await prisma.whatsappSessao.update({ where: { id: USU }, data: { primeiraConexaoEm: new Date("2026-01-01") } });
  await campanha(ls, { modo: "RAPIDO" }); // bloco de 120: só a pausa longa aparece antes
  const r = [];
  for (let i = 0; i < 101; i++) { r.push(await motor.passo(USU)); agora = new Date(agora.getTime() + 120_000); }
  assert.equal(r[99]!.motivo, "pausa longa");
  assert.equal(r[99]!.esperaMs, Math.round(22.5 * 60_000)); // sorteio 0,5 → 15 + 0,5 × 15 min
  assert.ok(r.slice(0, 99).every((x) => x.esperaMs <= 25_000), "antes do 100º só há o intervalo normal");
  assert.ok(r[100]!.esperaMs <= 25_000, "depois da pausa o ritmo normal volta");
});

test("Camada 9: pausa de almoço só vale se a campanha ligou, das 12h às 13h de Brasília (decisão #241)", async () => {
  const c = await campanha([await lead(600), await lead(601)], { pausaAlmoco: true });
  agora = new Date("2026-11-23T15:30:00Z"); // segunda, 12h30 em SP
  const p = await motor.passo(USU);
  assert.equal(p.motivo, "pausa de almoço");
  assert.equal(wa.enviados.length, 0);
  agora = new Date("2026-11-23T16:05:00Z"); // 13h05: volta
  await rodar();
  assert.equal(wa.enviados.length, 2);
  await prisma.campanha.deleteMany({ where: { id: c.id } });
  await campanha([await lead(610)], { pausaAlmoco: false });
  agora = new Date("2026-11-23T15:30:00Z");
  await rodar();
  assert.equal(wa.enviados.length, 3, "sem a chave, envia no almoço");
});

test("Camada 9: o início da janela anda de 0 a 30 min por dia (decisão #241)", async () => {
  // 1ª data de dia útil com deslocamento de pelo menos 1 minuto
  const dias = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"];
  const dia = dias.find((d) => deslocamentoInicioDia(d) >= 1)!;
  const off = deslocamentoInicioDia(dia);
  await campanha([await lead(620)]);
  const inicioUTC = new Date(`${dia}T11:00:00Z`).getTime(); // 08h00 em SP = início da janela (480)
  agora = new Date(inicioUTC + (off - 1) * 60_000);
  assert.equal((await motor.passo(USU)).motivo, "fora do horário");
  agora = new Date(inicioUTC + off * 60_000);
  await rodar();
  assert.equal(wa.enviados.length, 1);
});

test("limite de disparos do teste grátis", async () => {
  await prisma.empresa.update({ where: { id: EMP }, data: { limiteDisparos: 2 } });
  const c = await campanha([await lead(1), await lead(2), await lead(3)]);
  await rodar();
  assert.equal(wa.enviados.length, 2);
  const s = await status(c.id);
  assert.equal(s.status, StatusCampanha.PAUSADA);
  assert.match(s.motivo ?? "", /^Disparos do período acabaram/);
});

test("resposta do lead: SAIR marca 'Pediu para sair'; outra resposta vira 'Em conversa'; ambos saem da fila", async () => {
  const a = await lead(1), b = await lead(2), x = await lead(3);
  const c = await campanha([x, a, b]);
  await motor.passo(USU); // envia para x
  await motor.registrarResposta(USU, a.telefone, "  sair ");
  await motor.registrarResposta(USU, b.telefone, "Quero saber o preço");
  const la = await prisma.lead.findUniqueOrThrow({ where: { id: a.id } });
  const lb = await prisma.lead.findUniqueOrThrow({ where: { id: b.id } });
  assert.equal(la.status, StatusLead.PEDIU_SAIR);
  assert.ok(la.pediuSairEm);
  assert.equal(lb.status, StatusLead.EM_CONVERSA);
  assert.ok(lb.ultimaRespostaEm);
  const env = Object.fromEntries((await prisma.envio.findMany({ where: { campanhaId: c.id } })).map((e) => [e.telefone, `${e.status}:${e.motivo ?? ""}`]));
  assert.equal(env[a.telefone], "PULADO:Pediu para sair");
  assert.equal(env[b.telefone], "PULADO:Respondeu");
});

test("anexo vai junto, com o texto como legenda", async () => {
  const arq = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "oferta.png", tipo: "image/png", tamanho: 10 } });
  await campanha([await lead(1)], { arquivoId: arq.id });
  await rodar();
  assert.equal(wa.enviados[0]!.conteudo.anexo?.tipo, "image/png");
  assert.equal(wa.enviados[0]!.conteudo.anexo?.caminho, `/tmp/${arq.id}`);
  assert.match(wa.enviados[0]!.conteudo.texto, /tudo bem\?/);
});

test("randomização usa as variações; pausa/cancelamento na tela valem na hora", async () => {
  const ls = [await lead(1), await lead(2)];
  const c = await campanha(ls, { randomizar: true, mensagem: "Principal {nome}", variacoes: ["Variação A {nome}", "", "Variação C {nome}"] });
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: () => 0.99 });
  await motor.passo(USU);
  assert.match(wa.enviados[0]!.conteudo.texto, /^Variação C Lead/);
  await prisma.campanha.update({ where: { id: c.id }, data: { status: StatusCampanha.PAUSADA } });
  assert.equal((await motor.passo(USU)).acao, "nada");
  assert.equal(wa.enviados.length, 1);
});

test("Camada 1: sorteia entre a principal e as versões e nunca repete a mesma em 2 leads seguidos (decisão #232)", async () => {
  const ls = [];
  for (let i = 40; i < 64; i++) ls.push(await lead(i));
  const v = (texto: string) => ({ texto, estrutura: "DIRETO", origem: "ia" });
  const c = await campanha(ls, { mensagem: "Principal {nome}", versoes: [v("Versão A {nome}"), v("Versão B {nome}"), v("Versão C {nome}")], variarVersoes: true });
  let k = 0;
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: () => ((k++ * 0.37) + 0.11) % 1 });
  for (let i = 0; i < ls.length; i++) await motor.passo(USU);
  const nomes = wa.enviados.map((e) => /^(Principal|Versão [ABC])/.exec(e.conteudo.texto)?.[1] ?? "?");
  assert.equal(nomes.length, ls.length);
  for (let i = 1; i < nomes.length; i++) assert.notEqual(nomes[i], nomes[i - 1], `repetiu na posição ${i}: ${nomes.join(", ")}`);
  assert.equal(new Set(nomes).size, 4, `usou só ${[...new Set(nomes)].join(", ")}`);
  // O número da versão fica gravado no envio (0 = principal)
  const gravadas = await prisma.envio.findMany({ where: { campanhaId: c.id, status: StatusEnvio.ENVIADO }, select: { versao: true } });
  assert.ok(gravadas.every((g) => g.versao !== null && g.versao >= 0 && g.versao <= 3));
});

test("Camada 1 desligada: só a mensagem principal é enviada, mesmo com versões na lista", async () => {
  const ls = [];
  for (let i = 70; i < 76; i++) ls.push(await lead(i));
  await campanha(ls, { mensagem: "Só a principal {nome}", versoes: [{ texto: "Versão A {nome}", estrutura: "DIRETO", origem: "ia" }], variarVersoes: false });
  let k = 0;
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: () => ((k++ * 0.37) + 0.11) % 1 });
  for (let i = 0; i < ls.length; i++) await motor.passo(USU);
  assert.equal(wa.enviados.length, ls.length);
  assert.ok(wa.enviados.every((e) => /^Só a principal/.test(e.conteudo.texto)));
});

test("Camada 1: com só a principal (sem versões) envia sempre a principal", async () => {
  const ls = [await lead(80), await lead(81), await lead(82)];
  await campanha(ls, { mensagem: "Única {nome}", variarVersoes: true });
  for (let i = 0; i < ls.length; i++) await motor.passo(USU);
  assert.equal(wa.enviados.length, 3);
  assert.ok(wa.enviados.every((e) => /^Única/.test(e.conteudo.texto)));
});

// ===================== Camada 2 — estruturas e "Quebrado em 2" (decisão #235) =====================
const LONGO = "Oi {nome}, tudo bem? Aqui é a Ana da Clínica Sorriso. Estamos com uma condição especial de limpeza dental neste mês! Posso te contar os detalhes?";
const verE = (texto: string, estrutura: string) => ({ texto, estrutura, origem: "ia" });
const sorteioVariado = () => { let k = 0; return () => ((k++ * 0.37) + 0.11) % 1; };

test("Camada 2: nunca repete a estrutura em 2 leads seguidos, usa as 4 e grava estrutura e partes", async () => {
  const ls = [];
  // 24 leads: o limite por hora do Conservador é de 40 MENSAGENS (o Quebrado em 2 conta 2), então mais que isso esperaria a próxima hora
  for (let i = 100; i < 124; i++) ls.push(await lead(i));
  const c = await campanha(ls, { mensagem: LONGO, versoes: [verE("Você já conhece a nossa novidade em limpeza dental?", "PERGUNTA"), verE("Mais de 300 clientes já cuidam do sorriso com a gente. Quer ver como?", "PROVA_SOCIAL")], variarVersoes: true, variarEstrutura: true });
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: sorteioVariado() });
  for (let i = 0; i < ls.length; i++) await motor.passo(USU);
  const envios = await prisma.envio.findMany({ where: { campanhaId: c.id, status: StatusEnvio.ENVIADO }, orderBy: { ordem: "asc" }, select: { estrutura: true, partes: true, versao: true } });
  assert.equal(envios.length, ls.length);
  for (let i = 1; i < envios.length; i++) assert.notEqual(envios[i]!.estrutura, envios[i - 1]!.estrutura, `repetiu na posição ${i}: ${envios.map((e) => e.estrutura).join(", ")}`);
  assert.deepEqual([...new Set(envios.map((e) => e.estrutura))].sort(), ["DIRETO", "PERGUNTA", "PROVA_SOCIAL", "QUEBRADO"]);
  for (const e of envios) assert.equal(e.partes, e.estrutura === "QUEBRADO" ? 2 : 1);
  // Cada estrutura de texto usa uma versão dessa estrutura (0 = principal, 1 = pergunta, 2 = prova social)
  for (const e of envios) { if (e.estrutura === "PERGUNTA") assert.equal(e.versao, 1); if (e.estrutura === "PROVA_SOCIAL") assert.equal(e.versao, 2); }
  // Mensagens realmente enviadas = soma das partes
  assert.equal(wa.enviados.length, envios.reduce((a, e) => a + e.partes, 0));
  // Marca: nada do que o lead recebe cita a plataforma
  assert.ok(wa.enviados.every((e) => !/filapro/i.test(e.conteudo.texto)));
});

test("Quebrado em 2: 1ª parte com o anexo, espera de 4 a 8 s, 2ª parte com carimbo e cancelamento; histórico guarda uma mensagem", async () => {
  const arquivo = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "oferta.png", tipo: "image/png", tamanho: 1234 } });
  const ls = [await lead(150), await lead(151), await lead(152), await lead(153)];
  const historico: string[] = [];
  const c = await campanha(ls, { mensagem: LONGO, variarVersoes: false, variarEstrutura: true, incluirDataHora: true, arquivoId: arquivo.id });
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: sorteioVariado(), aoEnviar: async (_l, conteudo) => { historico.push(conteudo.texto); } });
  for (let i = 0; i < ls.length; i++) await motor.passo(USU);
  const envios = await prisma.envio.findMany({ where: { campanhaId: c.id }, orderBy: { ordem: "asc" }, select: { estrutura: true, partes: true } });
  // Só a principal (Direto) pode ser quebrada: alterna Direto e Quebrado
  assert.deepEqual(envios.map((e) => e.estrutura), ["DIRETO", "QUEBRADO", "DIRETO", "QUEBRADO"]);
  // A ordem das mensagens no WhatsApp falso: [inteira], [parte 1, parte 2], [inteira], [parte 1, parte 2]
  assert.equal(wa.enviados.length, 6);
  const [p1, p2] = [wa.enviados[1]!.conteudo, wa.enviados[2]!.conteudo];
  assert.ok(p1.anexo && p1.anexo.nome === "oferta.png", "o anexo vai na 1ª parte");
  assert.equal(p2.anexo, undefined, "a 2ª parte não leva o anexo");
  assert.ok(!/responda/.test(p1.texto) && !/\d{2}\/\d{2}/.test(p1.texto), "a 1ª parte não leva carimbo nem cancelamento");
  assert.ok(/responda \*SAIR\*/.test(p2.texto) && /\d{2}\/\d{2}/.test(p2.texto), "a 2ª parte leva o carimbo e o cancelamento");
  assert.ok(p1.texto.endsWith("Sorriso.") || /[.!?]$/.test(p1.texto), "a 1ª parte termina numa frase inteira");
  // Espera entre as partes: de 4 a 8 segundos com "digitando…"
  const esperas = wa.digitandoMs.filter((ms) => ms >= 4000 && ms <= 8000);
  assert.ok(esperas.length >= 2, `esperas de 4 a 8 s não encontradas: ${wa.digitandoMs.join(", ")}`);
  // Histórico da conversa: 1 mensagem por lead (as partes juntas), e o plano conta 1 disparo por lead
  assert.equal(historico.length, 4);
  assert.ok(historico[1]!.includes(p1.texto) && historico[1]!.includes(p2.texto));
  assert.equal(await prisma.envio.count({ where: { campanhaId: c.id, status: StatusEnvio.ENVIADO } }), 4);
});

test("Quebrado em 2: se a 2ª parte falhar, o lead NÃO recebe a 1ª de novo e o envio fica registrado", async () => {
  const ls = [await lead(160), await lead(161)];
  const c = await campanha(ls, { mensagem: LONGO, variarVersoes: false, variarEstrutura: true });
  // Sorteio fixo que cai em "Quebrado" no 1º lead (estruturas: DIRETO, QUEBRADO; 0.99 escolhe a última)
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: () => 0.99 });
  wa.falharNaChamada = 2; // 1ª chamada = parte 1 (ok); 2ª chamada = parte 2 (falha)
  await motor.passo(USU);
  const e1 = await prisma.envio.findFirst({ where: { campanhaId: c.id, status: StatusEnvio.ENVIADO } });
  assert.ok(e1, "o envio foi marcado como enviado (a 1ª parte chegou)");
  assert.equal(e1!.estrutura, "QUEBRADO"); assert.equal(e1!.partes, 1); assert.equal(e1!.motivo, "2ª parte não enviada");
  assert.equal(wa.enviados.length, 1, "só a 1ª parte saiu");
  // O lead não volta para a fila: o próximo passo é o outro lead
  assert.equal(await prisma.envio.count({ where: { campanhaId: c.id, status: StatusEnvio.PENDENTE } }), 1);
});

test("Camada 2 desligada: nunca quebra, não grava estrutura e envia 1 parte", async () => {
  const ls = [await lead(170), await lead(171), await lead(172)];
  const c = await campanha(ls, { mensagem: LONGO, variarVersoes: false, variarEstrutura: false });
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: sorteioVariado() });
  for (let i = 0; i < ls.length; i++) await motor.passo(USU);
  const envios = await prisma.envio.findMany({ where: { campanhaId: c.id }, select: { estrutura: true, partes: true } });
  assert.ok(envios.every((e) => e.estrutura === null && e.partes === 1));
  assert.equal(wa.enviados.length, 3);
  assert.ok(wa.enviados.every((e) => /^(Oi|Olá|Bom dia|Boa tarde|Boa noite) Lead, tudo bem\? Aqui é a Ana.*detalhes\?/s.test(e.conteudo.texto)));
});

test("Camada 6: alterna as imagens sem repetir a do lead anterior e grava a imagem de cada envio (decisão #236)", async () => {
  const mk = (nome: string, hash: string) => prisma.arquivo.create({ data: { usuarioId: USU, nome, tipo: "image/png", tamanho: 100, hash } });
  const [a, b, x] = [await mk("a.png", "ha"), await mk("b.png", "hb"), await mk("c.png", "hc")];
  const ls = [] as Awaited<ReturnType<typeof lead>>[];
  for (let i = 0; i < 12; i++) ls.push(await lead(180 + i));
  const c = await campanha(ls, { variarVersoes: false, variarEstrutura: false, arquivoId: a.id, midiasExtras: [b.id, x.id] });
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: sorteioVariado() });
  for (let i = 0; i < ls.length; i++) await motor.passo(USU);
  const envios = await prisma.envio.findMany({ where: { campanhaId: c.id }, orderBy: { ordem: "asc" }, select: { midiaId: true, status: true } });
  assert.equal(envios.filter((e) => e.status === "ENVIADO").length, 12);
  for (let i = 1; i < envios.length; i++) assert.notEqual(envios[i]!.midiaId, envios[i - 1]!.midiaId, `lead ${i}: repetiu a imagem do anterior`);
  assert.equal(new Set(envios.map((e) => e.midiaId)).size, 3, "usa as 3 imagens");
  // O arquivo que sai é o mesmo que ficou gravado
  assert.deepEqual(wa.enviados.map((e) => e.conteudo.anexo?.caminho), envios.map((e) => `/tmp/${e.midiaId}`));
});

test("Camada 6 desligada ou principal que não é imagem: todos recebem o anexo da campanha", async () => {
  const img = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "a.png", tipo: "image/png", tamanho: 100 } });
  const extra = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "b.png", tipo: "image/png", tamanho: 100 } });
  const pdf = await prisma.arquivo.create({ data: { usuarioId: USU, nome: "t.pdf", tipo: "application/pdf", tamanho: 100 } });
  const l1 = [await lead(200), await lead(201), await lead(202)];
  await campanha(l1, { variarVersoes: false, variarEstrutura: false, arquivoId: img.id, midiasExtras: [extra.id], variarMidia: false });
  for (let i = 0; i < 3; i++) await motor.passo(USU);
  assert.ok(wa.enviados.every((e) => e.conteudo.anexo?.caminho === `/tmp/${img.id}`), "camada desligada: sempre a principal");
  await prisma.campanha.deleteMany({ where: { usuarioId: USU } });
  wa.enviados.length = 0;
  const l2 = [await lead(210), await lead(211)];
  await campanha(l2, { variarVersoes: false, variarEstrutura: false, arquivoId: pdf.id, midiasExtras: [extra.id] });
  for (let i = 0; i < 2; i++) await motor.passo(USU);
  assert.ok(wa.enviados.every((e) => e.conteudo.anexo?.caminho === `/tmp/${pdf.id}`), "principal PDF não alterna");
});

test("Camada 6: {link} vira um link por lead, sem repetir o do lead anterior, e grava a posição (decisão #237)", async () => {
  const ls = [] as Awaited<ReturnType<typeof lead>>[];
  for (let i = 0; i < 12; i++) ls.push(await lead(300 + i));
  const links = ["https://a.com.br/x", "https://b.com.br/y", "https://c.com.br/z"];
  const c = await campanha(ls, { mensagem: "Oi {nome}, veja a oferta: {link} Qualquer dúvida é só responder.", variarVersoes: false, variarEstrutura: false, links });
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: sorteioVariado() });
  for (let i = 0; i < ls.length; i++) await motor.passo(USU);
  const envios = await prisma.envio.findMany({ where: { campanhaId: c.id }, orderBy: { ordem: "asc" }, select: { linkIdx: true } });
  for (let i = 1; i < envios.length; i++) assert.notEqual(envios[i]!.linkIdx, envios[i - 1]!.linkIdx);
  assert.equal(new Set(envios.map((e) => e.linkIdx)).size, 3);
  wa.enviados.forEach((e, i) => { assert.ok(e.conteudo.texto.includes(links[envios[i]!.linkIdx!]!)); assert.doesNotMatch(e.conteudo.texto, /\{link\}/); });
});

test("Camada 6: {link} nunca é cortado ao quebrar em 2 e a camada desligada usa sempre o 1º link", async () => {
  const msg = "Oi {nome}, tudo bem? Temos uma condição especial neste mês. Veja tudo em {link} e me diga o que achou. Posso te explicar os detalhes?";
  const l1 = [await lead(320), await lead(321), await lead(322), await lead(323)];
  await campanha(l1, { mensagem: msg, variarVersoes: false, variarEstrutura: true, links: ["https://a.com.br/x.html", "https://b.com.br/y.html"] });
  motor = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: sorteioVariado() });
  for (let i = 0; i < 4; i++) await motor.passo(USU);
  const juntos = wa.enviados.map((e) => e.conteudo.texto);
  assert.ok(juntos.every((t) => !/\{link\}/.test(t)));
  // O endereço sai inteiro, nunca partido no ponto: toda mensagem que tem "https://" tem o endereço completo até ".html"
  const comEndereco = juntos.filter((t) => t.includes("https://"));
  assert.equal(comEndereco.length, 4);
  assert.ok(comEndereco.every((t) => /https:\/\/[ab]\.com\.br\/[xy]\.html/.test(t)));
  await prisma.campanha.deleteMany({ where: { usuarioId: USU } });
  wa.enviados.length = 0;
  await campanha([await lead(330), await lead(331), await lead(332)], { mensagem: "Veja {link}", variarVersoes: false, variarEstrutura: false, variarMidia: false, links: ["https://a.com.br/x", "https://b.com.br/y"] });
  for (let i = 0; i < 3; i++) await motor.passo(USU);
  assert.ok(wa.enviados.every((e) => e.conteudo.texto.includes("https://a.com.br/x")));
});

test("Camada 7: {origem} vira Facebook ou Google só para lead de anúncio; para os outros o trecho some (decisão #239)", async () => {
  const l1 = await lead(400), l2 = await lead(401), l3 = await lead(402);
  await prisma.leadAnuncio.create({ data: { usuarioId: USU, origem: "facebook", nome: l1.nome, telefone: l1.telefone, leadId: l1.id } });
  await prisma.leadAnuncio.create({ data: { usuarioId: USU, origem: "google", nome: l2.nome, telefone: l2.telefone, leadId: l2.id } });
  const c = await campanha([l1, l2, l3], { mensagem: "Oi {nome}, vi que você veio pelo {origem}. Posso ajudar?", variarVersoes: false, variarEstrutura: false, descadastro: false });
  for (let i = 0; i < 3; i++) await motor.passo(USU);
  const textos = wa.enviados.map((e) => e.conteudo.texto);
  assert.equal(textos[0], "Oi Lead, vi que você veio pelo Facebook. Posso ajudar?");
  assert.equal(textos[1], "Oi Lead, vi que você veio pelo Google. Posso ajudar?");
  assert.equal(textos[2], "Oi Lead, vi que você veio pelo. Posso ajudar?");
  assert.ok(textos.every((t) => !t.includes("{origem}")));
  await prisma.leadAnuncio.deleteMany({ where: { usuarioId: USU } });
  assert.ok(c.id);
});

test("Produto do lead (decisão #246): a ÚLTIMA campanha enviada define o produto; campanha sem vínculo zera", async () => {
  const ficha = await prisma.fichaEmpresa.upsert({ where: { empresaId: EMP }, update: {}, create: { empresaId: EMP, nome: "Empresa Motor" } });
  const pA = await prisma.produto.create({ data: { fichaId: ficha.id, nome: "Produto A" } });
  const pB = await prisma.produto.create({ data: { fichaId: ficha.id, nome: "Produto B" } });
  const l = await lead(700);
  try {
    await campanha([l], { variarVersoes: false, variarEstrutura: false, produtoId: pA.id, produtoDefinido: true });
    await rodar();
    assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).produtoId, pA.id, "campanha do produto A");
    // 2ª campanha (outro produto) para o mesmo lead: bloqueio de 24h desligado e relógio adiantado
    await prisma.campanha.deleteMany({ where: { usuarioId: USU } });
    agora = new Date(agora.getTime() + 3 * 86400_000);
    await prisma.lead.update({ where: { id: l.id }, data: { ultimaRespostaEm: agora } });
    await campanha([l], { variarVersoes: false, variarEstrutura: false, produtoId: pB.id, produtoDefinido: true, bloqueio24h: false });
    await rodar();
    assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).produtoId, pB.id, "a última campanha vale");
    // Campanha sem vínculo
    await prisma.campanha.deleteMany({ where: { usuarioId: USU } });
    agora = new Date(agora.getTime() + 4 * 86400_000); // quinta + 4 dias = segunda (domingo não envia)
    await prisma.lead.update({ where: { id: l.id }, data: { ultimaRespostaEm: agora } });
    await campanha([l], { variarVersoes: false, variarEstrutura: false, produtoId: null, produtoDefinido: true, bloqueio24h: false });
    await rodar();
    assert.equal((await prisma.lead.findUniqueOrThrow({ where: { id: l.id } })).produtoId, null, "sem vínculo: o lead fica sem produto");
  } finally {
    await prisma.produto.deleteMany({ where: { fichaId: ficha.id } });
  }
});

test("Limite do dia conta MENSAGENS: 100 envios em 2 partes (200 mensagens) travam o número; 100 em 1 parte não", async () => {
  const antigos = async (partes: number) => {
    const ant = await prisma.campanha.create({ data: { usuarioId: USU, empresaId: EMP, assunto: "Antiga", mensagem: "x", status: StatusCampanha.EM_ANDAMENTO, randomizar: false } });
    await prisma.envio.createMany({ data: Array.from({ length: 100 }, (_, i) => ({ campanhaId: ant.id, telefone: `5511977${String(i).padStart(6, "0")}`, status: StatusEnvio.ENVIADO, sessaoId: USU, partes, enviadoEm: new Date(agora.getTime() - 3 * 3_600_000), ordem: i })) });
    await prisma.campanha.update({ where: { id: ant.id }, data: { status: StatusCampanha.CONCLUIDA } });
    return ant;
  };
  // 100 envios de 2 mensagens = 200 = limite do Conservador: aguarda o próximo dia
  const a1 = await antigos(2);
  const ls = [await lead(180)];
  await campanha(ls, { mensagem: "Oi {nome}, tudo bem?", variarEstrutura: false });
  const r1 = await motor.passo(USU);
  assert.equal(r1.acao, "aguardar", `esperava limite do dia, veio ${r1.acao} (${r1.motivo})`);
  assert.match(r1.motivo ?? "", /limite/i);
  assert.equal(wa.enviados.length, 0);
  await prisma.campanha.delete({ where: { id: a1.id } });
  // 100 envios de 1 mensagem = 100 < 200: continua enviando
  await antigos(1);
  const r2 = await motor.passo(USU);
  assert.equal(r2.acao, "enviou");
  assert.equal(wa.enviados.length, 1);
});

test("avisos: padrão 1 por dia de cada tipo; com 'avisar sempre', cada problema avisa (decisão #71)", async () => {
  const ls = [];
  for (let i = 1; i <= 12; i++) ls.push(await lead(i));
  // Padrão: duas pausas por falhas no mesmo dia → 1 aviso
  const c1 = await campanha(ls.slice(0, 10));
  wa.falhar = true;
  for (let i = 0; i < 5; i++) await motor.passo(USU);
  await prisma.campanha.update({ where: { id: c1.id }, data: { status: StatusCampanha.EM_ANDAMENTO } });
  for (let i = 0; i < 5; i++) await motor.passo(USU);
  assert.equal((await status(c1.id)).status, StatusCampanha.PAUSADA);
  assert.equal(avisos.length, 1);
  // "Avisar sempre": cada pausa gera aviso
  await prisma.campanha.delete({ where: { id: c1.id } });
  const c2 = await campanha(ls, { avisarSempre: true });
  for (let i = 0; i < 5; i++) await motor.passo(USU);
  agora = new Date(agora.getTime() + 60_000);
  await prisma.campanha.update({ where: { id: c2.id }, data: { status: StatusCampanha.EM_ANDAMENTO } });
  for (let i = 0; i < 5; i++) await motor.passo(USU);
  assert.equal(avisos.length, 3);
});

test("avisos: 'número desconectado' e 'limite do dia' se revezando saem 1 vez cada por dia (decisão #438)", async () => {
  // Falha relatada pelo dono: os dois avisos se alternavam a cada 10 minutos porque dividiam um campo só
  const c = await campanha([await lead(1)]);
  const avisar = (tipo: string, detalhe = "") => (motor as unknown as { avisar: (c: string, t: string, x: string, d?: string) => Promise<void> }).avisar(c.id, tipo, `aviso ${tipo}`, detalhe);
  for (let i = 0; i < 6; i++) { await avisar("numero-caiu", "s2"); await avisar("limite-dia"); agora = new Date(agora.getTime() + 10 * 60_000); }
  assert.equal(avisos.filter((a) => a.texto === "aviso numero-caiu").length, 1);
  assert.equal(avisos.filter((a) => a.texto === "aviso limite-dia").length, 1);
  // "Avisar sempre": o mesmo número caído não repete; outro número que cai é um problema novo e avisa
  const s = await campanha([await lead(2)], { avisarSempre: true });
  const avisarS = (tipo: string, detalhe = "") => (motor as unknown as { avisar: (c: string, t: string, x: string, d?: string) => Promise<void> }).avisar(s.id, tipo, `sempre ${tipo}`, detalhe);
  for (let i = 0; i < 4; i++) { await avisarS("numero-caiu", "s2"); await avisarS("limite-dia"); agora = new Date(agora.getTime() + 10 * 60_000); }
  await avisarS("numero-caiu", "s2,s3");
  assert.equal(avisos.filter((a) => a.texto === "sempre numero-caiu").length, 2);
  assert.equal(avisos.filter((a) => a.texto === "sempre limite-dia").length, 1);
});

// ===== Conta sem acesso (decisão #158 — S2c do Módulo 1) =====
const semAcesso = {
  "plano vencido": async () => { await prisma.empresa.update({ where: { id: EMP }, data: { expiraEm: new Date("2026-11-01") } }); },
  "empresa inativa": async () => { await prisma.empresa.update({ where: { id: EMP }, data: { ativa: false } }); },
  "usuário bloqueado": async () => { await prisma.usuario.update({ where: { id: USU }, data: { status: "BLOQUEADO" } }); },
} as const;
const comAcesso = async () => {
  await prisma.empresa.update({ where: { id: EMP }, data: { expiraEm: new Date("2030-01-01"), ativa: true } });
  await prisma.usuario.update({ where: { id: USU }, data: { status: "ATIVO" } });
};

for (const [nome, barrar] of Object.entries(semAcesso)) {
  test(`conta sem acesso (${nome}): campanha pausa sem enviar nem avisar, e volta sozinha com o acesso`, async () => {
    const c = await campanha([await lead(1), await lead(2)]);
    await barrar();
    const r = await motor.passo(USU);
    assert.equal(r.acao, "nada");
    assert.equal((await status(c.id)).status, StatusCampanha.PAUSADA);
    assert.equal((await status(c.id)).motivo, MOTIVO_CONTA);
    assert.equal(wa.enviados.length, 0);
    assert.equal(avisos.length, 0, "conta barrada não recebe aviso");
    // Ainda barrada: o ciclo não retoma
    await motor.ciclo();
    await new Promise((r) => setTimeout(r, 200));
    assert.equal((await status(c.id)).status, StatusCampanha.PAUSADA);
    assert.equal(wa.enviados.length, 0);
    // Acesso de volta (renovou / ativou / desbloqueou): volta sozinha
    await comAcesso();
    await motor.ciclo();
    await new Promise((r) => setTimeout(r, 400));
    assert.ok(wa.enviados.length >= 1, "voltou a enviar");
    assert.notEqual((await status(c.id)).motivo, MOTIVO_CONTA);
  });
}

test("plano só de Redes Sociais (sem disparos): a campanha é cancelada sem enviar nada (decisão #185)", async () => {
  const c = await campanha([await lead(1), await lead(2)]);
  await prisma.empresa.update({ where: { id: EMP }, data: { permiteDisparos: false } });
  try {
    const r = await motor.passo(USU);
    assert.equal(r.acao, "nada");
    assert.equal((await status(c.id)).status, StatusCampanha.CANCELADA);
    assert.equal(wa.enviados.length, 0);
  } finally { await prisma.empresa.update({ where: { id: EMP }, data: { permiteDisparos: true } }); }
});

test("aviso de início e de fim da campanha: cada um sai uma vez só, com o resultado (decisão #197)", async () => {
  const chamadas: { tipo: string; dono: string; texto: string }[] = [];
  const m = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: () => 0.5, avisoCampanha: async (tipo, dono, texto) => { chamadas.push({ tipo, dono, texto }); } });
  const c = await campanha([await lead(1), await lead(2)]);
  for (let i = 0; i < 30; i++) { const p = await m.passo(USU); if (p.acao === "nada" || (p.acao === "aguardar" && p.esperaMs > 0)) break; }
  assert.equal((await status(c.id)).status, StatusCampanha.CONCLUIDA);
  assert.deepEqual(chamadas.map((x) => x.tipo), ["INICIO", "FIM"]);
  assert.match(chamadas[0]!.texto, /começou a enviar/);
  assert.match(chamadas[0]!.texto, /Leads na fila: 2/);
  assert.match(chamadas[1]!.texto, /terminou/);
  assert.match(chamadas[1]!.texto, /Enviados: 2/);
  assert.equal(chamadas[0]!.dono, USU);
  // Passos a mais não repetem os avisos
  await m.passo(USU); await m.passo(USU);
  assert.equal(chamadas.length, 2);
});

test("aviso de início: retomar uma campanha pausada não repete o aviso", async () => {
  const chamadas: string[] = [];
  const m = new MotorDisparos(wa, log, { pastaArquivos: "/tmp", dormir: async () => {}, agora: () => agora, sorteio: () => 0.5, avisoCampanha: async (tipo) => { chamadas.push(tipo); } });
  const c = await campanha([await lead(1), await lead(2), await lead(3)]);
  await m.passo(USU);
  await prisma.campanha.update({ where: { id: c.id }, data: { status: StatusCampanha.PAUSADA } });
  await prisma.campanha.update({ where: { id: c.id }, data: { status: StatusCampanha.EM_ANDAMENTO } });
  await m.passo(USU); await m.passo(USU);
  assert.equal(chamadas.filter((x) => x === "INICIO").length, 1);
});

test("conta sem acesso: regra pura (Super Admin nunca é barrado; sem empresa = barrado)", () => {
  const agora0 = new Date("2026-11-23T14:00:00Z");
  const ok = { ativa: true, expiraEm: new Date("2027-01-01") };
  assert.equal(motivoContaSemAcesso({ cargo: "USUARIO", status: "ATIVO", empresa: ok }, agora0), null);
  assert.equal(motivoContaSemAcesso({ cargo: "USUARIO", status: "BLOQUEADO", empresa: ok }, agora0), "bloqueado");
  assert.equal(motivoContaSemAcesso({ cargo: "USUARIO", status: "ATIVO", empresa: { ativa: true, expiraEm: new Date("2026-11-01") } }, agora0), "expirado");
  assert.equal(motivoContaSemAcesso({ cargo: "USUARIO", status: "ATIVO", empresa: { ativa: false, expiraEm: new Date("2027-01-01") } }, agora0), "inativa");
  assert.equal(motivoContaSemAcesso({ cargo: "USUARIO", status: "ATIVO", empresa: null }, agora0), "bloqueado");
  assert.equal(motivoContaSemAcesso({ cargo: "SUPERADMIN", status: "ATIVO", empresa: null }, agora0), null);
  assert.equal(motivoContaSemAcesso({ cargo: "SUPERADMIN", status: "BLOQUEADO", empresa: null }, agora0), "bloqueado");
});
