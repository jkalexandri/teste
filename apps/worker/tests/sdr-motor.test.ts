// Motor do SDR (decisão #264): 1º contato, ritmo, janela, retorno de 48 h, respostas, pedido de saída, número sem WhatsApp.
// Usa um WhatsApp falso e uma IA falsa; o banco é o de teste.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo, StatusWhatsapp } from "@filapro/db";
import type { RodadaSdr } from "@filapro/ia/src/sdr.ts";
import { MotorSdr, comFraseDeSaida, pediuParaSair, sessaoDoSdr } from "../src/sdr-motor.js";

const EMP = "emp-sdrm", ADM = "adm-sdrm";
const log = pino({ level: "silent" });
let agora = new Date("2026-12-02T13:00:00Z"); // quarta, 10:00 em São Paulo
let enviados: { para: string; texto: string }[] = [];
/** Código que o "WhatsApp" devolve no próximo envio (estado de entrega — v1.124.0) */
let proximoId: string | undefined;
let semWhatsapp = new Set<string>();
let conectado = true;
let statusIA: "EM_CONVERSA" | "INTERESSADO" | "SEM_INTERESSE" = "EM_CONVERSA";
let chamadasIA = 0;
let acaoId = "";
const remetente = {
  conectado: () => conectado,
  verificarNumero: async (_s: string, tel: string) => (semWhatsapp.has(tel) ? null : `${tel}@s.whatsapp.net`),
  digitando: async () => undefined,
  enviar: async (_s: string, jid: string, c: { texto: string }) => { enviados.push({ para: jid.split("@")[0]!, texto: c.texto }); const id = proximoId; proximoId = undefined; return id; },
};
const responder = async (d: Parameters<typeof import("@filapro/ia/src/sdr.ts").responderSdr>[0]): Promise<RodadaSdr> => {
  chamadasIA++;
  const passo = Math.min(5, d.estado.passoAtual + 1);
  const estado = { ...d.estado, passoAtual: passo, totalPassos: 5, ultimaPergunta: `Pergunta ${passo}?`, status: statusIA };
  return { resposta: `Mensagem do passo ${passo}`, passoAtual: passo, totalPassos: 5, opcaoAtual: 0, ultimaPergunta: estado.ultimaPergunta, status: statusIA, estado, avisos: [], custoUsd: 0 };
};
const novoMotor = () => new MotorSdr(remetente, log, { agora: () => agora, sorteio: () => 0, digitandoMs: () => 0, responder: responder as never, pastaArquivos: "/tmp" });
let motor: MotorSdr;
const tel = (n: number) => `55119900000${String(n).padStart(2, "0")}`;
const leadDe = (n: number) => prisma.sdrLead.findFirstOrThrow({ where: { sdrAcaoId: acaoId, telefone: tel(n) } });
const horas = (h: number) => { agora = new Date(agora.getTime() + h * 3_600_000); };

async function limpar() {
  await prisma.fichaEmpresa.deleteMany({ where: { sdrEmpresaId: EMP } });
  await prisma.leadAnuncio.deleteMany({ where: { usuarioId: ADM } });
  await prisma.sdrAcao.deleteMany({ where: { empresaId: EMP } });
  await prisma.sdrScript.deleteMany({ where: { empresaId: EMP } });
  await prisma.whatsappSessao.deleteMany({ where: { id: sessaoDoSdr(EMP) } });
}
before(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: ADM } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "SDRM", nome: "Empresa SDR", modulo: Modulo.EMPRESARIAL, pacote: "Teste", limiteUsuarios: 9, expiraEm: new Date("2031-01-01"), sdrAte: new Date("2031-01-01") } });
  await prisma.usuario.create({ data: { id: ADM, codigo: "SDRMA", nome: "Chefe", email: "sdrm-adm@teste.local", cargo: Cargo.ADMIN_EMPRESA, empresaId: EMP } });
});
beforeEach(async () => {
  agora = new Date("2026-12-02T13:00:00Z"); enviados = []; semWhatsapp = new Set(); conectado = true; statusIA = "EM_CONVERSA"; chamadasIA = 0;
  await limpar();
  await prisma.whatsappSessao.create({ data: { id: sessaoDoSdr(EMP), usuarioId: ADM, sdr: true, status: StatusWhatsapp.CONECTADO, numero: "5511940000001", primeiraConexaoEm: new Date("2026-10-01T00:00:00Z") } });
  const s = await prisma.sdrScript.create({ data: { empresaId: EMP, usuarioId: ADM, nome: "S", conteudoScript: "Passo 1: abrir", status: "ATIVO" } });
  const a = await prisma.sdrAcao.create({ data: { empresaId: EMP, usuarioId: ADM, nome: "A", sdrScriptId: s.id, produtoOrigem: "Apto", status: "ATIVA", intervaloMinSeg: 40, intervaloMaxSeg: 120, nomeAtendenteIA: "Bia" } });
  acaoId = a.id;
  for (let i = 1; i <= 3; i++) await prisma.sdrLead.create({ data: { empresaId: EMP, usuarioId: ADM, sdrAcaoId: a.id, nome: `Lead ${i}`, telefone: tel(i), produtoOrigem: "Apto", criadoEm: new Date(agora.getTime() + i) } });
  for (let i = 1; i <= 5; i++) await prisma.sdrOpcao.create({ data: { sdrAcaoId: a.id, ordem: i, nomeEmpreendimento: `Op ${i}`, valor: "R$ 1", regiao: "X", diferencial: "Y" } });
  motor = novoMotor();
});
after(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: ADM } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("guarda o código da mensagem no WhatsApp e começa em \"enviada\" (1º contato)", async () => {
  proximoId = "WA-SDR-1";
  assert.equal(await motor.passoConta(EMP), "enviou");
  const l = await leadDe(1);
  const m = await prisma.sdrConversa.findFirstOrThrow({ where: { sdrLeadId: l.id, remetente: "IA" } });
  assert.equal(m.waId, "WA-SDR-1");
  assert.equal(m.entrega, 1);
});

test("1º contato: envia, grava a conversa, agenda o retorno de 48 h e passa para EM_CONVERSA", async () => {
  assert.equal(await motor.passoConta(EMP), "enviou");
  assert.deepEqual(enviados.map((e) => e.para), [tel(1)]);
  const l = await leadDe(1);
  assert.equal(l.status, "EM_CONVERSA"); assert.equal(l.conversaAtiva, true); assert.equal(l.passoAtual, 1); assert.equal(l.tentativasEnviadas, 1);
  assert.equal(await prisma.sdrConversa.count({ where: { sdrLeadId: l.id, remetente: "IA" } }), 1);
  const ag = await prisma.sdrFilaEnvio.findFirstOrThrow({ where: { sdrLeadId: l.id, status: "AGENDADO" } });
  assert.equal(ag.agendadoPara.getTime(), agora.getTime() + 48 * 3_600_000);
  assert.equal(await prisma.sdrFilaEnvio.count({ where: { sdrLeadId: l.id, status: "ENVIADO", tipo: "TENTATIVA_1" } }), 1);
  // Decisão #275: o 1º contato leva a frase de saída ("responda SAIR"), e o que foi enviado é o que fica gravado
  assert.match(enviados[0]!.texto, /\*SAIR\*/);
  assert.match((await prisma.sdrConversa.findFirstOrThrow({ where: { sdrLeadId: l.id, remetente: "IA" } })).mensagem, /\*SAIR\*/);
});

test("frase de saída (decisão #275): sorteio escolhe um dos 3 modelos, não repete se a mensagem já pede SAIR", () => {
  const a = comFraseDeSaida("Oi, tudo bem?", 0), b = comFraseDeSaida("Oi, tudo bem?", 0.99);
  assert.match(a, /^Oi, tudo bem\?\n\n_.*\*SAIR\*.*_$/);
  assert.notEqual(a, b);
  assert.equal(comFraseDeSaida("Se quiser parar, responda SAIR.", 0.5), "Se quiser parar, responda SAIR.");
});

test("ritmo: respeita o intervalo da Ação entre contatos", async () => {
  await motor.passoConta(EMP);
  assert.equal(await motor.passoConta(EMP), "aguardar");
  agora = new Date(agora.getTime() + 41_000);
  assert.equal(await motor.passoConta(EMP), "enviou");
  assert.deepEqual(enviados.map((e) => e.para), [tel(1), tel(2)]);
});

test("janela: fora do horário da Ação, no domingo e sem WhatsApp conectado não envia", async () => {
  agora = new Date("2026-12-02T23:00:00Z"); // 20:00 em SP, depois das 19:00
  assert.equal(await motor.passoConta(EMP), "nada");
  agora = new Date("2026-12-06T13:00:00Z"); // domingo
  assert.equal(await motor.passoConta(EMP), "nada");
  agora = new Date("2026-12-02T13:00:00Z"); conectado = false;
  assert.equal(await motor.passoConta(EMP), "aguardar");
  assert.equal(enviados.length, 0);
});

test("retorno de 48 h: sem resposta, a IA chama de novo e agenda o próximo; repete", async () => {
  await motor.passoConta(EMP);
  // os outros dois leads também recebem o 1º contato
  for (let i = 0; i < 2; i++) { agora = new Date(agora.getTime() + 130_000); await motor.passoConta(EMP); }
  enviados = [];
  horas(48);
  agora = new Date(agora.getTime() + 1000);
  assert.equal(await motor.passoConta(EMP), "enviou");
  assert.equal(enviados[0]!.para, tel(1), "o retorno mais antigo vai primeiro");
  const l = await leadDe(1);
  assert.equal(l.tentativasEnviadas, 2); assert.equal(l.passoAtual, 2);
  assert.equal(await prisma.sdrFilaEnvio.count({ where: { sdrLeadId: l.id, status: "AGENDADO" } }), 1, "só um retorno agendado por vez");
  // de novo: o retorno cairia num domingo (sem envio), então só segue na segunda; terceiro contato, sem limite
  horas(72);
  for (let i = 0; i < 6; i++) { agora = new Date(agora.getTime() + 130_000); await motor.passoConta(EMP); }
  assert.ok((await leadDe(1)).tentativasEnviadas >= 3, "o ciclo continua sem limite de tentativas");
});

test("cliente responde: cancela o retorno antigo, a IA responde e o ciclo de 48 h recomeça", async () => {
  await motor.passoConta(EMP);
  horas(10);
  await motor.aoReceber(EMP, tel(1), "oi, tenho interesse sim");
  const l = await leadDe(1);
  assert.equal(l.ultimaRespostaCliente, "oi, tenho interesse sim");
  assert.equal(await prisma.sdrConversa.count({ where: { sdrLeadId: l.id, remetente: "CLIENTE" } }), 1);
  assert.equal(enviados.length, 2, "1º contato + resposta da IA");
  assert.equal(l.passoAtual, 2);
  const ag = await prisma.sdrFilaEnvio.findMany({ where: { sdrLeadId: l.id, status: "AGENDADO" } });
  assert.equal(ag.length, 1);
  assert.equal(ag[0]!.agendadoPara.getTime(), agora.getTime() + 48 * 3_600_000, "48 h a contar da última mensagem da IA");
  assert.equal(await prisma.sdrFilaEnvio.count({ where: { sdrLeadId: l.id, status: "CANCELADO" } }), 1);
  assert.equal(l.tentativasEnviadas, 1, "resposta ao cliente não conta como tentativa proativa");
  // Decisão #275: a resposta dentro da conversa NÃO leva a frase de saída
  const ultima = await prisma.sdrConversa.findFirstOrThrow({ where: { sdrLeadId: l.id, remetente: "IA" }, orderBy: { enviadoEm: "desc" } });
  assert.doesNotMatch(ultima.mensagem, /\*SAIR\*/);
});

test("pediu para sair: vira SEM_INTERESSE, sem resposta e sem novos contatos", async () => {
  await motor.passoConta(EMP);
  await motor.aoReceber(EMP, tel(1), "SAIR");
  const l = await leadDe(1);
  assert.equal(l.status, "SEM_INTERESSE"); assert.equal(l.conversaAtiva, false);
  assert.equal(enviados.length, 1, "nada foi enviado depois do pedido");
  assert.equal(await prisma.sdrFilaEnvio.count({ where: { sdrLeadId: l.id, status: "AGENDADO" } }), 0);
  horas(100);
  const antes = enviados.length;
  for (let i = 0; i < 4; i++) { agora = new Date(agora.getTime() + 130_000); await motor.passoConta(EMP); }
  assert.ok(!enviados.slice(antes).some((e) => e.para === tel(1)), "o lead que saiu não recebe mais nada");
});

test("INTERESSADO: o lead sai do SDR (TRANSFERIDO), entra na Roleta do FilaPro e recebe o aviso do consultor", async () => {
  await motor.passoConta(EMP);
  statusIA = "INTERESSADO";
  await motor.aoReceber(EMP, tel(1), "quero ver o apartamento");
  const l = await leadDe(1);
  assert.equal(l.status, "TRANSFERIDO"); assert.equal(l.conversaAtiva, false); assert.equal(l.aguardandoRoleta, false); assert.ok(l.transferidoEm);
  assert.equal(await prisma.sdrFilaEnvio.count({ where: { sdrLeadId: l.id, status: "AGENDADO" } }), 0);
  // Entrada do FilaPro aguardando a Roleta (conta Business)
  const e = await prisma.leadAnuncio.findFirstOrThrow({ where: { sdrLeadId: l.id } });
  assert.equal(e.origem, "sdr"); assert.equal(e.status, "AGUARDANDO_ROLETA"); assert.equal(e.telefone, tel(1));
  // Aviso padrão ao lead: consultor especialista vai chamar de outro número
  const aviso = enviados.at(-1)!;
  assert.equal(aviso.para, tel(1)); assert.match(aviso.texto, /consultor especialista no Apto/); assert.match(aviso.texto, /Lead 1|Perfeito/);
  // Depois de transferido, a IA do SDR não responde mais
  const n = chamadasIA;
  await motor.aoReceber(EMP, tel(1), "e o valor?");
  assert.equal(chamadasIA, n, "a IA do SDR não responde ao lead transferido; a mensagem só é guardada");
  assert.equal(await prisma.sdrConversa.count({ where: { sdrLeadId: l.id, remetente: "CLIENTE" } }), 2);
});

test("transferência usa a mensagem do consultor editada na Ação e não transfere duas vezes", async () => {
  await prisma.sdrAcao.update({ where: { id: acaoId }, data: { mensagemConsultor: "Oi {nome}, o especialista em {produto} te chama já já." } });
  await motor.passoConta(EMP);
  statusIA = "INTERESSADO";
  await motor.aoReceber(EMP, tel(1), "tenho interesse");
  const l = await leadDe(1);
  assert.equal(enviados.at(-1)!.texto, "Oi Lead, o especialista em Apto te chama já já.");
  assert.equal(await motor.transferirAoFilapro(l.id), false, "segunda chamada não faz nada");
  assert.equal(await prisma.leadAnuncio.count({ where: { sdrLeadId: l.id } }), 1);
});

test("conta Individual: a entrada vai direto ao dono e o atendimento é iniciado", async () => {
  await prisma.empresa.update({ where: { id: EMP }, data: { modulo: Modulo.INDIVIDUAL } });
  const atendidos: string[] = [];
  motor = new MotorSdr(remetente, log, { agora: () => agora, sorteio: () => 0, digitandoMs: () => 0, responder: responder as never, pastaArquivos: "/tmp", atender: async (id) => { atendidos.push(id); } });
  await motor.passoConta(EMP);
  statusIA = "INTERESSADO";
  await motor.aoReceber(EMP, tel(1), "quero");
  const l = await leadDe(1);
  const e = await prisma.leadAnuncio.findFirstOrThrow({ where: { sdrLeadId: l.id } });
  assert.equal(e.status, "RECEBIDO"); assert.deepEqual(atendidos, [e.id]);
  await prisma.empresa.update({ where: { id: EMP }, data: { modulo: Modulo.EMPRESARIAL } });
});

test("sem produto treinado e sem opções antigas o SDR não contata; com produto treinado contata e a IA recebe o produto", async () => {
  await prisma.sdrOpcao.deleteMany({ where: { sdrAcaoId: acaoId } });
  assert.equal(await motor.passoConta(EMP), "nada");
  assert.equal(enviados.length, 0);
  // Treina 2 produtos no painel do SDR (um com material lido, outro só lendo: esse não vale ainda)
  const ficha = await prisma.fichaEmpresa.create({ data: { sdrEmpresaId: EMP, nome: "SDR" } });
  const p1 = await prisma.produto.create({ data: { fichaId: ficha.id, nome: "Apto Centro" } });
  const p2 = await prisma.produto.create({ data: { fichaId: ficha.id, nome: "Casa Jardins" } });
  await prisma.materialIA.create({ data: { fichaId: ficha.id, produtoId: p1.id, tipo: "TEXTO", origem: "texto", status: "PRONTO", conteudo: "Studio de 25m² no centro", resumo: "Studio compacto no centro" } });
  await prisma.materialIA.create({ data: { fichaId: ficha.id, produtoId: p2.id, tipo: "TEXTO", origem: "texto", status: "LENDO" } });
  let vistas: { nomeEmpreendimento: string; conhecimento?: string }[] = [];
  const m2 = new MotorSdr(remetente, log, { agora: () => agora, sorteio: () => 0, digitandoMs: () => 0, pastaArquivos: "/tmp", responder: (async (d: Parameters<typeof responder>[0]) => { vistas = d.opcoes as typeof vistas; return responder(d); }) as never });
  assert.equal(await m2.passoConta(EMP), "enviou");
  assert.deepEqual(vistas.map((o) => o.nomeEmpreendimento), ["Apto Centro"], "só entra produto com material já lido");
  assert.match(vistas[0]!.conhecimento!, /Studio compacto no centro/);
  await prisma.fichaEmpresa.delete({ where: { id: ficha.id } });
});

test("número sem WhatsApp vira NUMERO_INVALIDO e o ciclo segue para o próximo", async () => {
  semWhatsapp.add(tel(1));
  assert.equal(await motor.passoConta(EMP), "nada");
  assert.equal((await leadDe(1)).status, "NUMERO_INVALIDO");
  assert.equal(await motor.passoConta(EMP), "enviou");
  assert.equal(enviados[0]!.para, tel(2));
});

test("aquecimento: número conectado há poucos dias respeita o limite diário (20)", async () => {
  await prisma.whatsappSessao.update({ where: { id: sessaoDoSdr(EMP) }, data: { primeiraConexaoEm: new Date(agora.getTime() - 86_400_000) } });
  const a = await prisma.sdrAcao.findUniqueOrThrow({ where: { id: acaoId } });
  for (let i = 0; i < 20; i++) await prisma.sdrFilaEnvio.create({ data: { sdrLeadId: (await leadDe(1)).id, sdrAcaoId: a.id, tipo: "TENTATIVA_1", agendadoPara: agora, enviadoEm: agora, status: "ENVIADO" } });
  assert.equal(await motor.passoConta(EMP), "aguardar");
  assert.equal(enviados.length, 0);
});

test("memória do número (#417): chip já aquecido em espaço novo do SDR NÃO volta ao limite de 20", async () => {
  const numero = "5511940000001"; // número da sessão de teste do SDR
  await prisma.whatsappSessao.update({ where: { id: sessaoDoSdr(EMP) }, data: { primeiraConexaoEm: new Date(agora.getTime() - 86_400_000) } });
  await prisma.memoriaNumero.upsert({ where: { telefone: numero }, create: { telefone: numero, primeiraConexaoEm: new Date(agora.getTime() - 90 * 86_400_000) }, update: { primeiraConexaoEm: new Date(agora.getTime() - 90 * 86_400_000) } });
  try {
    const a = await prisma.sdrAcao.findUniqueOrThrow({ where: { id: acaoId } });
    for (let i = 0; i < 20; i++) await prisma.sdrFilaEnvio.create({ data: { sdrLeadId: (await leadDe(1)).id, sdrAcaoId: a.id, tipo: "TENTATIVA_1", agendadoPara: agora, enviadoEm: agora, status: "ENVIADO" } });
    assert.notEqual(await motor.passoConta(EMP), "aguardar", "com 20 envios hoje o chip antigo ainda tem limite");
  } finally { await prisma.memoriaNumero.deleteMany({ where: { telefone: numero } }); }
});

test("mensagem de áudio: pede para escrever e não chama a IA", async () => {
  await motor.passoConta(EMP);
  const n = chamadasIA;
  await motor.aoReceber(EMP, tel(1), "", "audio");
  assert.equal(chamadasIA, n);
  assert.match(enviados.at(-1)!.texto, /só consigo ler texto/);
});

test("pediuParaSair: palavras soltas e frases", () => {
  for (const t of ["SAIR", "parar", "Stop!", "não quero mais", "me tire da lista", "pare de me mandar mensagem", "não tenho interesse"]) assert.ok(pediuParaSair(t), t);
  for (const t of ["quero saber mais", "qual o valor?", "sim, pode mandar", "não sei ainda"]) assert.ok(!pediuParaSair(t), t);
});

test("Ação PAUSADA: não envia 1º contato nem retorno; ao retomar o envio volta", async () => {
  assert.equal(await motor.passoConta(EMP), "enviou"); // lead 1 contatado, retorno agendado
  enviados = [];
  await prisma.sdrAcao.update({ where: { id: acaoId }, data: { status: "PAUSADA" } });
  agora = new Date(agora.getTime() + 72 * 3_600_000); // o retorno de 48 h já venceu
  assert.equal(await motor.passoConta(EMP), "nada");
  assert.equal(enviados.length, 0, "pausada: nenhum envio");
  await prisma.sdrAcao.update({ where: { id: acaoId }, data: { status: "ATIVA" } });
  assert.notEqual(await motor.passoConta(EMP), "nada");
  assert.ok(enviados.length >= 1, "retomada: o envio volta");
});

// ===== Áudio do cliente (v1.125.1) =====
test("cliente manda áudio: o arquivo fica guardado e a IA pede para escrever", async () => {
  const { execFileSync } = await import("node:child_process");
  const { existsSync, rmSync } = await import("node:fs");
  let ffmpeg = true;
  try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { ffmpeg = false; }
  await motor.passoConta(EMP);
  horas(10);
  const bytes = ffmpeg ? execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-c:a", "libopus", "-f", "ogg", "pipe:1"], { maxBuffer: 1 << 20 }) : Buffer.from("x");
  await motor.aoReceber(EMP, tel(1), "", "audio", { voz: true, segundos: 5, tamanho: bytes.length, baixar: async () => bytes });
  const l = await leadDe(1);
  const c = await prisma.sdrConversa.findFirstOrThrow({ where: { sdrLeadId: l.id, remetente: "CLIENTE" } });
  assert.equal(c.tipo, "audio");
  assert.equal(c.voz, true);
  assert.equal(c.audioSeg, 5);
  assert.equal(c.ouvidoEm, null, "bolinha verde");
  assert.ok(c.arquivoId, "arquivo guardado");
  const a = await prisma.arquivo.findUniqueOrThrow({ where: { id: c.arquivoId! } });
  assert.equal(a.efemero, true);
  assert.equal(a.usuarioId, l.usuarioId, "o dono da ação pode ouvir");
  assert.ok(existsSync(`/tmp/${a.id}`));
  assert.equal(c.mensagem, "(áudio)");
  rmSync(`/tmp/${a.id}`, { force: true });
  await prisma.sdrConversa.deleteMany({ where: { sdrLeadId: l.id } });
  await prisma.arquivo.delete({ where: { id: a.id } });
});

test("cliente manda áudio que não baixa: registra sem arquivo", async () => {
  await motor.passoConta(EMP);
  horas(10);
  await motor.aoReceber(EMP, tel(1), "", "audio", { voz: false, segundos: 0, tamanho: 10, baixar: async () => null });
  const c = await prisma.sdrConversa.findFirstOrThrow({ where: { sdrLeadId: (await leadDe(1)).id, remetente: "CLIENTE" } });
  assert.equal(c.tipo, "audio");
  assert.equal(c.arquivoId, null);
});

// ===== Limite de respostas da IA por lead por dia (decisão #360) =====
async function encherDia(leadId: string, n: number) {
  for (let i = 0; i < n; i++) await prisma.sdrConversa.create({ data: { sdrLeadId: leadId, remetente: "IA", mensagem: `msg ${i}`, enviadoEm: agora } });
}

test("limite do SDR: vem da ficha do SDR; no limite não responde, avisa o usuário UMA vez e anota na conversa", async () => {
  await prisma.fichaEmpresa.create({ data: { sdrEmpresaId: EMP, nome: "SDR", limiteIaDia: 10 } });
  const avisos: string[] = [];
  motor = new MotorSdr(remetente, log, { agora: () => agora, sorteio: () => 0, digitandoMs: () => 0, responder: responder as never, pastaArquivos: "/tmp", avisarUsuario: async (_u, t) => { avisos.push(t); } });
  await motor.passoConta(EMP);
  const l = await leadDe(1);
  await encherDia(l.id, 9); // com o 1º contato já são 10 mensagens da IA hoje
  horas(1);
  const antes = enviados.length;
  await motor.aoReceber(EMP, tel(1), "quero investir");
  assert.equal(enviados.length, antes, "no limite a IA não responde");
  await motor.aoReceber(EMP, tel(1), "alguém aí?");
  assert.equal(enviados.length, antes);
  assert.equal(avisos.length, 1, "avisa só uma vez por dia");
  assert.match(avisos[0]!, /limite de 10 respostas/);
  assert.equal(await prisma.sdrConversa.count({ where: { sdrLeadId: l.id, remetente: "SISTEMA" } }), 1);
});

test("limite do SDR: sem ficha o padrão é 50 (e valor fora de 10 a 200 volta ao padrão)", async () => {
  const { limiteSdrDaFicha, LIMITE_SDR_PADRAO } = await import("../src/sdr-motor.js");
  assert.equal(LIMITE_SDR_PADRAO, 50);
  assert.equal(limiteSdrDaFicha(undefined), 50);
  assert.equal(limiteSdrDaFicha(5), 50);
  assert.equal(limiteSdrDaFicha(300), 50);
  assert.equal(limiteSdrDaFicha(80), 80);
  await motor.passoConta(EMP);
  const l = await leadDe(1);
  await encherDia(l.id, 48); // + o 1º contato = 49: ainda dentro do padrão de 50
  horas(1);
  const antes = enviados.length;
  await motor.aoReceber(EMP, tel(1), "oi");
  assert.equal(enviados.length, antes + 1, "49 respostas hoje: ainda responde");
  await motor.aoReceber(EMP, tel(1), "e então?");
  assert.equal(enviados.length, antes + 1, "50 respostas hoje: para");
});

test("limite do SDR: no dia seguinte a IA responde o lead que ficou esperando, uma vez só", async () => {
  await prisma.fichaEmpresa.create({ data: { sdrEmpresaId: EMP, nome: "SDR", limiteIaDia: 10 } });
  await motor.passoConta(EMP);
  const l = await leadDe(1);
  await encherDia(l.id, 9);
  horas(1);
  await motor.aoReceber(EMP, tel(1), "quero investir");
  const antes = enviados.length;
  horas(24); // dia seguinte
  assert.equal(await motor.retomarPeloLimite(), 1);
  assert.equal(enviados.length, antes + 1, "respondeu quem ficou esperando");
  horas(0.02); // passa o intervalo de 1 minuto da varredura
  assert.equal(await motor.retomarPeloLimite(), 0, "não repete: a última mensagem agora é da IA");
  assert.equal(enviados.length, antes + 1);
});

test("IA pausada no lead (Assumir conversa): guarda a resposta do cliente, não responde e não faz retorno; ao devolver, volta a responder", async () => {
  await motor.passoConta(EMP);
  const l = await leadDe(1);
  horas(1);
  await prisma.sdrLead.update({ where: { id: l.id }, data: { iaPausada: true, iaPausaMotivo: "Conversa assumida pelo usuário." } });
  const antes = enviados.length, ia = chamadasIA;
  await motor.aoReceber(EMP, tel(1), "quero investir");
  assert.equal(enviados.length, antes, "pausada: nenhuma resposta sai");
  assert.equal(chamadasIA, ia, "pausada: a IA nem é chamada");
  assert.equal(await prisma.sdrConversa.count({ where: { sdrLeadId: l.id, remetente: "CLIENTE", mensagem: "quero investir" } }), 1, "a mensagem do cliente fica guardada");
  // Devolvida: a próxima mensagem do cliente volta a ser respondida
  await prisma.sdrLead.update({ where: { id: l.id }, data: { iaPausada: false, iaPausaMotivo: null } });
  await motor.aoReceber(EMP, tel(1), "e o valor?");
  assert.equal(enviados.length, antes + 1, "devolvida: a IA responde");
});
