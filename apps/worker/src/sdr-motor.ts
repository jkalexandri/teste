// Motor do SDR (decisão #264 — Etapa 4B): envia o 1º contato das Ações ativas, responde os clientes com a IA seguindo o script
// e repete o contato a cada 48 h sem resposta, até o cliente responder, pedir para sair ou virar INTERESSADO.
// Se ele responder e calar de novo por 48 h, o ciclo recomeça (cada resposta do cliente cancela o agendamento antigo).
// Segurança do chip: mesma janela (dias úteis, feriados, faixa global), aquecimento e limites do FilaPro (modo Equilibrado).
import { limiteDiarioDoNumero } from "./memoria-numero.js";
import type { Logger } from "pino";
import { extractMessageContent, isLidUser, type WAMessage } from "@whiskeysockets/baileys";
import { prisma, StatusWhatsapp, type SdrAcao, type SdrLead } from "@filapro/db";
import { enviarLeadsAoSdr, filtroFrio, textoDoHistorico } from "@filapro/db/src/sdr-frio.ts";
import { FRASES_DESCADASTRO, MODOS, PALAVRAS_SAIR, agoraSP, dentroDaJanela, horaParaMin, limiteAquecimento } from "@filapro/db/src/envio.ts";
import { ESTADO_SDR_INICIAL, MENSAGENS_SDR, responderSdr, type EstadoSdr, type MensagemSdr, type OpcaoSdr } from "@filapro/ia/src/sdr.ts";
import type { Remetente } from "./disparos.js";
import { tempoDigitando } from "./digitacao.js";
import { numeroDoJid, paraJid, variantesTelefone } from "./numero.js";
import { PREFIXO_SDR, PREFIXO_SDR2, empresaDaSessaoSdr, type AudioRecebido } from "./sessoes.js";
import { guardarAudioRecebido } from "./audio.js";
import { produtosTreinadosSdr, temTreinamentoSdr } from "./sdr-treinamento.js";

const HORAS_RETORNO = 48;
const INTERVALO_CICLO_MS = 15_000;
/** Máximo de respostas da IA por lead por dia (decisão #360): valor da ficha do SDR (10 a 200), padrão 50. */
export const LIMITE_SDR_PADRAO = 50;
export const limiteSdrDaFicha = (v: unknown) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n >= 10 && n <= 200 ? n : LIMITE_SDR_PADRAO; };
/** Início do texto da anotação do sistema que marca "limite do dia atingido" (uma por lead por dia) */
export const PREFIXO_LIMITE_SDR = "Limite diário de respostas da IA atingido";
const ESPERA_RETOMADA_MS = 30 * 60_000; // se a retomada do dia seguinte falhar, tenta de novo no máximo a cada 30 min
const FALHAS_PARA_PAUSAR = 5;
export const TEXTO_MIDIA_SDR = "Oi! Por aqui eu só consigo ler texto. Pode me escrever, por favor? 🙂";
/** Pedidos de saída além das palavras soltas (SAIR, PARAR…) */
const FRASE_SAIR = /(n[aã]o\s+(quero|tenho\s+interesse|me\s+(envie|mande|chame|procure))|me\s+(tire|remova|exclua|esque[cç]a)|pare\s+de|para\s+de\s+(me\s+)?(mandar|enviar|chamar)|sair\s+da\s+lista|descadastr|n[aã]o\s+quero\s+mais)/i;

type Responder = typeof responderSdr;
export type OpcoesMotorSdr = {
  agora?: () => Date;
  sorteio?: () => number;
  /** Espera "digitando" antes de enviar (ms); nos testes, 0 */
  digitandoMs?: () => number;
  responder?: Responder;
  /** Pasta dos arquivos na VPS (áudios do cliente) */
  pastaArquivos?: string;
  /** Começa o atendimento da IA (Conversas IA) no lead transferido — só usado quando não há Roleta (conta Individual) */
  atender?: (anuncioId: string) => Promise<unknown>;
  /** Aviso ao usuário (WhatsApp de avisos) — mensagem do lead que chegou no número do SDR depois da transferência.
   *  `tipoId` = tipo do painel de Avisos (decisão #439): "sdr-repasse" ou "sdr-limite" (4º argumento do avisarSempre). */
  avisarUsuario?: (usuarioId: string, texto: string, chave?: string, tipoId?: string) => Promise<unknown>;
};
type LeadCompleto = SdrLead & { sdrAcao: SdrAcao & { sdrScript: { conteudoScript: string }; opcoes: { ordem: number; nomeEmpreendimento: string; valor: string; regiao: string; metragem: string | null; tipologia: string | null; finalidade: string | null; diferencial: string; link: string | null }[]; usuario: { nome: string } } };

/** Mensagem que o SDR manda ao lead interessado: um consultor especialista vai chamar de outro número (decisão #306). */
export const MENSAGEM_CONSULTOR_PADRAO = "Perfeito, {nome}! Vou passar o seu contato para um consultor especialista no {produto}. Ele vai falar com você por um novo número, tudo bem? 😊";
export function montarMensagemConsultor(modelo: string, d: { nome: string; produto: string }) {
  const primeiro = d.nome.trim().split(/\s+/)[0] ?? "";
  let t = (modelo.trim() || MENSAGEM_CONSULTOR_PADRAO);
  // Sem nome ou sem produto, a frase não fica com buraco ("Perfeito, !" / "especialista no ")
  t = primeiro ? t.replaceAll("{nome}", primeiro) : t.replace(/,?\s*\{nome\}/g, "").replaceAll("{nome}", "");
  t = d.produto.trim() ? t.replaceAll("{produto}", d.produto.trim()) : t.replace(/\s+(no|na|do|da|em|sobre)\s+\{produto\}/gi, "").replaceAll("{produto}", "assunto");
  return t.replace(/\s+([!?.,])/g, "$1").trim();
}

/** Sessão do WhatsApp do SDR da conta: 1 = principal, 2 = segundo número (decisão #318). */
export const sessaoDoSdr = (empresaId: string, numero: 1 | 2 = 1) => `${numero === 2 ? PREFIXO_SDR2 : PREFIXO_SDR}${empresaId}`;
/** O lead conversa SEMPRE pelo número que fez o 1º contato; leads antigos (sem número gravado) ficam no principal. */
const sessaoDoLead = (lead: { empresaId: string; sessaoId?: string | null }) => lead.sessaoId || sessaoDoSdr(lead.empresaId);
const inicioDoDiaSP = (d: Date) => new Date(`${agoraSP(d).data}T00:00:00-03:00`);
const diasEntre = (a: Date, b: Date) => Math.round((Date.UTC(+agoraSP(b).data.slice(0, 4), +agoraSP(b).data.slice(5, 7) - 1, +agoraSP(b).data.slice(8, 10)) - Date.UTC(+agoraSP(a).data.slice(0, 4), +agoraSP(a).data.slice(5, 7) - 1, +agoraSP(a).data.slice(8, 10))) / 86_400_000);

/** O cliente pediu para sair? (palavra solta ou frase) */
export function pediuParaSair(texto: string) {
  const palavra = texto.trim().toUpperCase().replace(/[^A-ZÇÃÕÁÉÍÓÚ]/g, "");
  return PALAVRAS_SAIR.includes(palavra) || FRASE_SAIR.test(texto);
}

/**
 * Frase de saída nas mensagens que o SDR manda por iniciativa própria (1º contato e retorno de 48 h — decisão #275): o lead que não quer
 * receber tem como pedir ("responda SAIR"), o que reduz denúncias. As respostas dentro da conversa não levam a frase. Uma das 3 frases
 * padrão das campanhas (sorteio 0 a 1). Se a própria mensagem já pede SAIR, não repete.
 */
export function comFraseDeSaida(texto: string, sorteio: number) {
  if (/\bsair\b/i.test(texto)) return texto;
  const i = Math.min(FRASES_DESCADASTRO.length - 1, Math.max(0, Math.floor(sorteio * FRASES_DESCADASTRO.length)));
  return `${texto.trimEnd()}\n\n_${FRASES_DESCADASTRO[i]!.replace(/^_|_$/g, "")}_`;
}

export class MotorSdr {
  private laco: ReturnType<typeof setInterval> | null = null;
  private rodando = false;
  private proximaRetomada = 0;
  private tentouRetomar = new Map<string, number>();
  /** Quando cada conta pode enviar o próximo contato (ritmo da Ação) */
  private proximoEm = new Map<string, number>();
  private falhas = new Map<string, number>();
  /** Fila por lead: respostas e contatos do mesmo lead acontecem um de cada vez */
  private filas = new Map<string, Promise<unknown>>();

  constructor(private remetente: Remetente, private log: Logger, private opcoes: OpcoesMotorSdr = {}) {}

  private agora() { return this.opcoes.agora?.() ?? new Date(); }
  private sorteio() { return this.opcoes.sorteio?.() ?? Math.random(); }
  private responder: Responder = (d, q) => (this.opcoes.responder ?? responderSdr)(d, q);

  iniciar() { this.laco = setInterval(() => void this.ciclo().catch((e) => this.log.error({ e }, "falha no ciclo do SDR")), INTERVALO_CICLO_MS); }
  parar() { if (this.laco) clearInterval(this.laco); this.laco = null; }

  private emFila<T>(leadId: string, f: () => Promise<T>): Promise<T> {
    const anterior = this.filas.get(leadId) ?? Promise.resolve();
    const p = anterior.catch(() => undefined).then(f);
    this.filas.set(leadId, p);
    void p.finally(() => { if (this.filas.get(leadId) === p) this.filas.delete(leadId); }).catch(() => undefined);
    return p;
  }

  // ===== Envio proativo =====

  /** Um ciclo: no máximo um contato por conta (o ritmo entre contatos vem da Ação). */
  async ciclo() {
    if (this.rodando) return;
    this.rodando = true;
    try {
      const agora = this.agora();
      await this.varrerTransferencias().catch((e) => this.log.error({ e }, "SDR: falha na varredura de transferências"));
      await this.varrerFrios().catch((e) => this.log.error({ e }, "SDR: falha ao enviar leads frios do FilaPro"));
      await this.retomarPeloLimite().catch((e) => this.log.error({ e }, "SDR: falha ao retomar leads parados pelo limite do dia"));
      const contas = await prisma.sdrAcao.findMany({ where: { status: "ATIVA", empresa: { sdrAte: { gt: agora } } }, select: { empresaId: true }, distinct: ["empresaId"] });
      for (const c of contas) await this.passoConta(c.empresaId).catch((e) => this.log.error({ e, empresaId: c.empresaId }, "falha no passo do SDR"));
    } finally { this.rodando = false; }
  }

  /**
   * Dá UM passo por WhatsApp da conta (até 2 números, decisão #318). Devolve o que fez (para os testes).
   * Os números conectados se alternam: o 1º contato sai pelo número que menos enviou hoje (empate: o principal); retornos de 48 h
   * saem sempre pelo número do próprio lead. Cada número tem o próprio ritmo, limite diário/por hora e aquecimento.
   * Número caído: os 1ºs contatos novos saem pelo outro; os leads do número caído esperam ele voltar.
   */
  async passoConta(empresaId: string): Promise<"enviou" | "nada" | "aguardar"> {
    const agora = this.agora();
    const principal = sessaoDoSdr(empresaId, 1), segundo = sessaoDoSdr(empresaId, 2);
    const conectadas = [principal, segundo].filter((id) => this.remetente.conectado(id));
    if (!conectadas.length) return "aguardar";
    const acoes = await prisma.sdrAcao.findMany({ where: { empresaId, status: "ATIVA" }, orderBy: { criadoEm: "asc" } });
    const global = (await prisma.configEnvio.findUnique({ where: { id: "config" } })) ?? { horaMinima: 420, horaMaxima: 1260, feriados: [] as string[] };
    const m = MODOS.EQUILIBRADO;
    // Cada número conectado e liberado agora (status, ritmo, limites), com o total enviado hoje para alternar
    const livres: { id: string; hoje: number; limiteDia: number }[] = [];
    for (const id of conectadas) {
      if ((this.proximoEm.get(id) ?? 0) > agora.getTime()) continue;
      const sessao = await prisma.whatsappSessao.findUnique({ where: { id }, select: { primeiraConexaoEm: true, status: true, numero: true } });
      if (!sessao || sessao.status !== StatusWhatsapp.CONECTADO) continue;
      // Limite do dia pela memória do número (decisão #417): idade e saúde do TELEFONE, em qualquer usuário
      const { limite: limiteDia } = await limiteDiarioDoNumero(sessao.numero, sessao.primeiraConexaoEm, m.porDia, limiteAquecimento, agora);
      // Lead sem número gravado (antigo) conta no principal
      const doNumero = id === principal ? { OR: [{ sessaoId: null }, { sessaoId: id }] } : { sessaoId: id };
      const [hoje, ultimaHora] = await Promise.all([
        prisma.sdrFilaEnvio.count({ where: { sdrAcao: { empresaId }, sdrLead: doNumero, status: "ENVIADO", enviadoEm: { gte: inicioDoDiaSP(agora) } } }),
        prisma.sdrFilaEnvio.count({ where: { sdrAcao: { empresaId }, sdrLead: doNumero, status: "ENVIADO", enviadoEm: { gte: new Date(agora.getTime() - 3_600_000) } } }),
      ]);
      if (hoje >= limiteDia || ultimaHora >= m.porHora) continue;
      livres.push({ id, hoje, limiteDia });
    }
    if (!livres.length) return "aguardar";
    livres.sort((x, y) => x.hoje - y.hoje || (x.id === principal ? -1 : 1));

    let resultado: "enviou" | "nada" | "aguardar" = "nada";
    for (const num of livres) {
      const r = await this.passoNumero(empresaId, num.id, num.id === principal, acoes, global, agora);
      if (r === "enviou") resultado = "enviou";
      else if (r === "aguardar" && resultado === "nada") resultado = "aguardar";
    }
    return resultado;
  }

  /** Um passo de UM número: 1º os retornos de 48 h dos leads dele; depois um lead que ainda não recebeu o 1º contato. */
  private async passoNumero(empresaId: string, sessaoId: string, ehPrincipal: boolean, acoes: { id: string; horarioInicio: string; horarioFim: string; intervaloMinSeg: number; intervaloMaxSeg: number }[], global: { horaMinima: number; horaMaxima: number; feriados: string[] }, agora: Date): Promise<"enviou" | "nada" | "aguardar"> {
    const doNumero = ehPrincipal ? { OR: [{ sessaoId: null }, { sessaoId }] } : { sessaoId };
    for (const acao of acoes) {
      const j = dentroDaJanela({ inicio: horaParaMin(acao.horarioInicio), fim: horaParaMin(acao.horarioFim) }, global, agora);
      if (!j.pode) continue;
      const retorno = await prisma.sdrFilaEnvio.findFirst({
        where: { sdrAcaoId: acao.id, status: "AGENDADO", agendadoPara: { lte: agora }, sdrLead: { status: "EM_CONVERSA", conversaAtiva: true, iaPausada: false, ...doNumero } },
        orderBy: { agendadoPara: "asc" }, select: { id: true, sdrLeadId: true },
      });
      const novo = retorno ? null : await prisma.sdrLead.findFirst({ where: { sdrAcaoId: acao.id, status: "AGUARDANDO", conversaAtiva: false, iaPausada: false, conversas: { none: {} } }, orderBy: { criadoEm: "asc" }, select: { id: true } });
      const leadId = retorno?.sdrLeadId ?? novo?.id;
      if (!leadId) continue;
      // Sem produto treinado (nem opções antigas) a IA não tem o que oferecer: não contata (decisão #312); a tela avisa o dono
      if (!retorno && !(await temTreinamentoSdr(empresaId, acao.id))) continue;
      const r = await this.emFila(leadId, () => this.contatar(leadId, retorno ? "retorno" : "primeiro", retorno?.id, sessaoId));
      const espera = acao.intervaloMinSeg + this.sorteio() * Math.max(0, acao.intervaloMaxSeg - acao.intervaloMinSeg);
      if (r === "enviou") { this.falhas.delete(sessaoId); this.proximoEm.set(sessaoId, agora.getTime() + espera * 1000); return "enviou"; }
      if (r === "falhou") {
        const n = (this.falhas.get(sessaoId) ?? 0) + 1;
        this.falhas.set(sessaoId, n);
        this.proximoEm.set(sessaoId, agora.getTime() + (n >= FALHAS_PARA_PAUSAR ? 10 * 60_000 : 60_000));
        return "aguardar";
      }
      return "nada"; // lead pulado (ex.: número sem WhatsApp): o próximo ciclo segue
    }
    return "nada";
  }

  private async carregar(leadId: string): Promise<LeadCompleto | null> {
    return prisma.sdrLead.findUnique({ where: { id: leadId }, include: { sdrAcao: { include: { sdrScript: { select: { conteudoScript: true } }, opcoes: { where: { sdrLeadId: null }, orderBy: { ordem: "asc" } }, usuario: { select: { nome: true } } } } } }) as Promise<LeadCompleto | null>;
  }

  /** Monta o que a IA precisa a partir do banco. */
  private async contexto(lead: LeadCompleto, agora: Date) {
    const ult = await prisma.sdrConversa.findMany({ where: { sdrLeadId: lead.id }, orderBy: { enviadoEm: "desc" }, take: MENSAGENS_SDR });
    const primeira = await prisma.sdrConversa.findFirst({ where: { sdrLeadId: lead.id }, orderBy: { enviadoEm: "asc" }, select: { enviadoEm: true } });
    const inicio = primeira?.enviadoEm ?? agora;
    const mensagens: MensagemSdr[] = ult.reverse().filter((c) => c.remetente !== "SISTEMA").map((c) => ({ autor: c.remetente === "IA" ? "IA" : "CLIENTE", texto: c.mensagem, dia: Math.max(0, diasEntre(inicio, c.enviadoEm)) }));
    const estado: EstadoSdr = primeira
      ? { passoAtual: lead.passoAtual, totalPassos: 0, opcaoAtual: lead.opcaoAtual, ultimaPergunta: lead.ultimaPergunta ?? "", ultimaRespostaCliente: lead.ultimaRespostaCliente ?? "", status: "EM_CONVERSA" }
      : { ...ESTADO_SDR_INICIAL };
    const opcoesFixas: OpcaoSdr[] = lead.sdrAcao.opcoes.map((o) => ({ nomeEmpreendimento: o.nomeEmpreendimento, valor: o.valor, regiao: o.regiao, metragem: o.metragem ?? undefined, tipologia: o.tipologia ?? undefined, finalidade: o.finalidade ?? undefined, diferencial: o.diferencial, link: o.link ?? undefined }));
    // Produtos treinados no painel do SDR (decisão #312) têm prioridade; sem eles, valem as opções cadastradas nas Ações antigas
    const treinados = await produtosTreinadosSdr(lead.empresaId, lead.produtoOrigem);
    const opcoes = treinados.length ? treinados : opcoesFixas;
    return { mensagens, estado, opcoes, diaAtual: Math.max(0, diasEntre(inicio, agora)) };
  }

  /** Gera e envia uma mensagem; grava conversa, estado do lead e o próximo retorno de 48 h. */
  private async falar(lead: LeadCompleto, jid: string, tipo: "primeiro" | "retorno" | "resposta", sessaoId: string): Promise<boolean> {
    const agora = this.agora();
    const ctx = await this.contexto(lead, agora);
    const a = lead.sdrAcao;
    const r = await this.responder(
      { script: a.sdrScript.conteudoScript, lead: { nome: lead.nome, produtoOrigem: lead.produtoOrigem, dataEntrada: lead.dataEntrada?.toISOString().slice(0, 10), motivoNaoFechamento: lead.motivoNaoFechamento ?? undefined, historico: textoDoHistorico(lead.historicoFilapro) || undefined }, opcoes: ctx.opcoes, nomeAtendente: a.nomeAtendenteIA || a.usuario.nome, estado: ctx.estado, mensagens: ctx.mensagens, diaAtual: ctx.diaAtual },
      { empresaId: lead.empresaId, usuarioId: lead.usuarioId },
    );
    // Só o que o SDR manda por iniciativa própria leva a frase de saída (decisão #275)
    const textoEnviado = tipo === "resposta" ? r.resposta : comFraseDeSaida(r.resposta, this.sorteio());
    // "Digitando…" proporcional ao texto, com variação (decisão #362)
    await this.remetente.digitando(sessaoId, jid, this.opcoes.digitandoMs?.() ?? tempoDigitando(textoEnviado, this.sorteio()));
    const waId = (await this.remetente.enviar(sessaoId, jid, { texto: textoEnviado })) || undefined; // código no WhatsApp: liga o "entregue/lido" a esta linha
    const status = r.estado.status;
    const segue = status === "EM_CONVERSA";
    await prisma.$transaction(async (tx) => {
      await tx.sdrConversa.create({ data: { sdrLeadId: lead.id, remetente: "IA", mensagem: textoEnviado, passoNoMomento: r.estado.passoAtual, opcaoNoMomento: r.estado.opcaoAtual || null, ...(waId ? { waId, entrega: 1 } : {}) } });
      await tx.sdrFilaEnvio.updateMany({ where: { sdrLeadId: lead.id, status: "AGENDADO" }, data: { status: "CANCELADO" } });
      const proativo = tipo !== "resposta";
      const n = lead.tentativasEnviadas + (proativo ? 1 : 0);
      if (proativo) await tx.sdrFilaEnvio.create({ data: { sdrLeadId: lead.id, sdrAcaoId: a.id, tipo: n <= 1 ? "TENTATIVA_1" : n === 2 ? "TENTATIVA_2" : "TENTATIVA_3", agendadoPara: agora, enviadoEm: agora, status: "ENVIADO" } });
      // Próximo retorno: 48 h depois desta mensagem (só enquanto o lead estiver em conversa)
      if (segue) await tx.sdrFilaEnvio.create({ data: { sdrLeadId: lead.id, sdrAcaoId: a.id, tipo: n + 1 <= 1 ? "TENTATIVA_1" : n + 1 === 2 ? "TENTATIVA_2" : "TENTATIVA_3", agendadoPara: new Date(agora.getTime() + HORAS_RETORNO * 3_600_000), status: "AGENDADO" } });
      await tx.sdrLead.update({ where: { id: lead.id }, data: { passoAtual: r.estado.passoAtual || lead.passoAtual, opcaoAtual: r.estado.opcaoAtual, ultimaPergunta: r.estado.ultimaPergunta || null, status, conversaAtiva: segue, tentativasEnviadas: n, ...(proativo ? { ultimaTentativaEm: agora } : {}),
        // Virou INTERESSADO: vai para o FilaPro (Roleta + Conversas IA) logo abaixo (decisão #306)
        ...(status === "INTERESSADO" ? { interessadoEm: agora } : {}) } });
    });
    if (status === "INTERESSADO") await this.transferirAoFilapro(lead.id).catch((e) => this.log.error({ e, leadId: lead.id }, "SDR: falha ao transferir o lead ao FilaPro (nova tentativa no próximo ciclo)"));
    if (r.avisos.length) this.log.info({ leadId: lead.id, avisos: r.avisos }, "SDR: resposta fora do combinado (só aviso)");
    return true;
  }

  /** Contato proativo (1º contato ou retorno de 48 h). */
  private async contatar(leadId: string, tipo: "primeiro" | "retorno", filaId?: string, sessaoEscolhida?: string): Promise<"enviou" | "falhou" | "pulou"> {
    const lead = await this.carregar(leadId);
    if (!lead || lead.sdrAcao.status !== "ATIVA") return "pulou";
    if (tipo === "primeiro" && (lead.status !== "AGUARDANDO" || lead.conversaAtiva)) return "pulou";
    if (tipo === "retorno" && lead.status !== "EM_CONVERSA") { if (filaId) await prisma.sdrFilaEnvio.update({ where: { id: filaId }, data: { status: "CANCELADO" } }); return "pulou"; }
    // 1º contato: sai pelo número escolhido e o lead FICA nele; retorno: sempre pelo número do lead
    const sessaoId = tipo === "primeiro" ? (sessaoEscolhida ?? sessaoDoSdr(lead.empresaId)) : sessaoDoLead(lead);
    try {
      if (tipo === "primeiro" && lead.sessaoId !== sessaoId) await prisma.sdrLead.update({ where: { id: lead.id }, data: { sessaoId } });
      const jid = await this.remetente.verificarNumero(sessaoId, lead.telefone);
      if (!jid) {
        await prisma.sdrLead.update({ where: { id: lead.id }, data: { status: "NUMERO_INVALIDO", conversaAtiva: false } });
        await prisma.sdrFilaEnvio.updateMany({ where: { sdrLeadId: lead.id, status: "AGENDADO" }, data: { status: "CANCELADO", motivoFalha: "Número sem WhatsApp" } });
        return "pulou";
      }
      await this.falar(lead, jid, tipo, sessaoId);
      return "enviou";
    } catch (e) {
      this.log.error({ e, leadId }, "SDR: falha ao enviar contato");
      if (filaId) await prisma.sdrFilaEnvio.update({ where: { id: filaId }, data: { motivoFalha: String((e as Error)?.message ?? e).slice(0, 200) } }).catch(() => undefined);
      return "falhou";
    }
  }

  // ===== Leads frios do FilaPro → SDR (decisão #307) =====

  private ultimaVarreduraFrios = 0;

  /** Envio automático: a cada 10 min, move ao SDR os leads sem retorno há `sdrFrioHoras` (padrão 120) das contas que não desligaram e têm Ação padrão ativa. */
  async varrerFrios() {
    const t = this.agora().getTime();
    if (t - this.ultimaVarreduraFrios < 600_000) return;
    this.ultimaVarreduraFrios = t;
    const contas = await prisma.empresa.findMany({ where: { sdrAte: { gt: this.agora() }, sdrFrioAuto: true, sdrAcaoPadraoId: { not: null } }, select: { id: true, sdrFrioHoras: true } });
    for (const c of contas) {
      const leads = await prisma.lead.findMany({ where: filtroFrio(c.id, Math.max(1, c.sdrFrioHoras)), orderBy: { criadoEm: "asc" }, take: 100, select: { id: true } });
      if (!leads.length) continue;
      const r = await enviarLeadsAoSdr(c.id, leads.map((l) => l.id));
      this.log.info({ empresaId: c.id, enviados: r.enviados, ok: r.ok }, "SDR: leads frios do FilaPro enviados");
    }
  }

  // ===== Transferência ao FilaPro (decisão #306) =====

  /** Leads INTERESSADOS que ainda não foram transferidos (falha anterior, ou fila da antiga Roleta SDR): tenta de novo. */
  async varrerTransferencias() {
    const pendentes = await prisma.sdrLead.findMany({
      where: { status: "INTERESSADO", transferidoEm: null, distribuidoEm: null, OR: [{ aguardandoRoleta: true }, { interessadoEm: { not: null } }] },
      orderBy: { interessadoEm: "asc" }, take: 20, select: { id: true },
    });
    for (const l of pendentes) await this.emFila(l.id, () => this.transferirAoFilapro(l.id)).catch((e) => this.log.error({ e, leadId: l.id }, "SDR: falha ao transferir"));
  }

  /**
   * O lead interessado sai do SDR: vira uma "entrada" do FilaPro (origem sdr). Conta Business: espera a Roleta do FilaPro, que entrega a um
   * participante, e a IA da Conversas IA começa o atendimento pelo WhatsApp dele. Conta Individual: vai direto ao dono.
   * O SDR avisa o lead de que um consultor vai chamar de outro número e não conversa mais com ele.
   */
  async transferirAoFilapro(leadId: string): Promise<boolean> {
    const lead = await this.carregar(leadId);
    if (!lead || lead.status !== "INTERESSADO" || lead.transferidoEm) return false;
    const agora = this.agora();
    // Reserva o lead (duas chamadas ao mesmo tempo não transferem duas vezes)
    const reservou = await prisma.sdrLead.updateMany({ where: { id: lead.id, status: "INTERESSADO", transferidoEm: null }, data: { status: "TRANSFERIDO", transferidoEm: agora, conversaAtiva: false, aguardandoRoleta: false } });
    if (!reservou.count) return false;
    await prisma.sdrFilaEnvio.updateMany({ where: { sdrLeadId: lead.id, status: "AGENDADO" }, data: { status: "CANCELADO" } });
    const empresa = await prisma.empresa.findUnique({ where: { id: lead.empresaId }, select: { modulo: true } });
    const business = empresa?.modulo === "EMPRESARIAL";
    const telefone = numeroDoJid(paraJid(lead.telefone) ?? "") || lead.telefone;
    const resumo = [
      `Lead reativado pelo SDR (Ação “${lead.sdrAcao.nome}”) que demonstrou interesse.`,
      lead.produtoOrigem ? `Produto de origem: ${lead.produtoOrigem}.` : "",
      lead.motivoNaoFechamento ? `Motivo de não ter fechado antes: ${lead.motivoNaoFechamento}.` : "",
      lead.ultimaRespostaCliente ? `Última resposta do lead: “${lead.ultimaRespostaCliente}”.` : "",
    ].filter(Boolean).join("\n");
    const entrada = await prisma.leadAnuncio.create({
      data: { usuarioId: lead.usuarioId, origem: "sdr", nome: lead.nome, telefone, assunto: resumo, produto: lead.produtoOrigem, sdrLeadId: lead.id, status: business ? "AGUARDANDO_ROLETA" : "RECEBIDO" },
    });
    this.log.info({ leadId: lead.id, entrada: entrada.id, business }, "SDR: lead interessado transferido ao FilaPro");
    // Aviso ao lead (melhor esforço: se o número do SDR estiver fora, a transferência segue mesmo assim)
    const sessaoId = sessaoDoLead(lead);
    const jid = paraJid(lead.telefone);
    if (jid && this.remetente.conectado(sessaoId)) {
      try {
        const texto = montarMensagemConsultor(lead.sdrAcao.mensagemConsultor ?? "", { nome: lead.nome, produto: lead.produtoOrigem });
        await this.remetente.digitando(sessaoId, jid, this.opcoes.digitandoMs?.() ?? tempoDigitando(texto, this.sorteio()));
        const waId = (await this.remetente.enviar(sessaoId, jid, { texto })) || undefined;
        await prisma.sdrConversa.create({ data: { sdrLeadId: lead.id, remetente: "IA", mensagem: texto, passoNoMomento: lead.passoAtual, ...(waId ? { waId, entrega: 1 } : {}) } });
      } catch (e) { this.log.warn({ e, leadId: lead.id }, "SDR: aviso do consultor não enviado ao lead"); }
    }
    // Conta Individual (sem Roleta): o dono já é quem atende
    if (!business) void this.opcoes.atender?.(entrada.id)?.catch?.((e: unknown) => this.log.error({ e }, "SDR: falha ao iniciar o atendimento do lead transferido"));
    return true;
  }

  /** Mensagem do lead no número do SDR depois da transferência: o SDR não responde; quem atende no FilaPro recebe o aviso e a mensagem na conversa. */
  private async repassarAoResponsavel(lead: { id: string; leadFilaproId: string | null; nome: string }, texto: string) {
    if (!lead.leadFilaproId) return; // ainda na fila da Roleta: o histórico é copiado quando o lead for entregue
    const l = await prisma.lead.findUnique({ where: { id: lead.leadFilaproId }, select: { id: true, usuarioId: true, nome: true } });
    if (!l) return;
    const msgRepassada = await prisma.mensagem.create({ data: { leadId: l.id, autor: "LEAD", texto: `${texto}\n\n(recebida pelo número do SDR)`, tipo: "texto" } });
    await prisma.lead.update({ where: { id: l.id }, data: { ultimaMensagemEm: this.agora(), naoLidas: { increment: 1 } } });
    void this.opcoes.avisarUsuario?.(l.usuarioId, `💬 FilaPro Leads: ${l.nome || lead.nome || "o lead"} escreveu no número do SDR: “${texto.slice(0, 300)}”. Responda pela tela Conversas IA.`, `sdr-repasse|${msgRepassada.id}`, "sdr-repasse")?.catch?.((e: unknown) => this.log.warn({ e }, "SDR: aviso do repasse não enviado"));
  }

  // ===== Respostas dos clientes =====

  /** Mensagens brutas do número do SDR (ligado em sessoes.aoReceberSdr). */
  async receber(sessaoId: string, mensagens: WAMessage[], baixar?: (msg: WAMessage) => Promise<Buffer>) {
    const empresaId = empresaDaSessaoSdr(sessaoId);
    if (!empresaId) return;
    for (const msg of mensagens) {
      const k = msg.key;
      if (k.fromMe || !k.remoteJid || k.remoteJid.endsWith("@g.us") || k.remoteJid === "status@broadcast") continue;
      const jid = isLidUser(k.remoteJid) ? k.remoteJidAlt ?? "" : k.remoteJid;
      const telefone = numeroDoJid(jid);
      if (!telefone || !/^\d{8,15}$/.test(telefone)) { this.log.warn({ sessaoId, lid: isLidUser(k.remoteJid), temAlt: !!k.remoteJidAlt }, "SDR: mensagem descartada — sem número de telefone (contato LID sem o número real)"); continue; }
      const m = extractMessageContent(msg.message);
      const texto = m?.conversation ?? m?.extendedTextMessage?.text ?? m?.imageMessage?.caption ?? m?.videoMessage?.caption ?? m?.buttonsResponseMessage?.selectedDisplayText ?? "";
      const tipo = m?.conversation || m?.extendedTextMessage || m?.buttonsResponseMessage ? "texto" : m?.audioMessage ? "audio" : m?.imageMessage ? "imagem" : "outro";
      // Áudio (v1.125.1): o histórico guarda o arquivo para o usuário ouvir; limite de 16 MB
      const audio: AudioRecebido | undefined = tipo === "audio" && m?.audioMessage && baixar
        ? { voz: !!m.audioMessage.ptt, segundos: Number(m.audioMessage.seconds ?? 0), tamanho: Number(m.audioMessage.fileLength ?? 0), baixar: async () => (Number(m.audioMessage?.fileLength ?? 0) > 16 * 1024 * 1024 ? null : baixar(msg)) }
        : undefined;
      await this.aoReceber(empresaId, telefone, texto, tipo, audio).catch((e) => this.log.error({ e, empresaId }, "SDR: falha ao tratar resposta"));
    }
  }

  /** Limite de respostas da IA por lead por dia desta conta (ficha do SDR; sem ficha, o padrão). */
  private async limiteDoSdr(empresaId: string) {
    const f = await prisma.fichaEmpresa.findUnique({ where: { sdrEmpresaId: empresaId }, select: { limiteIaDia: true } });
    return limiteSdrDaFicha(f?.limiteIaDia);
  }

  /** Bateu o limite do dia: anota na conversa e avisa o usuário UMA vez por dia (o lead não recebe nada). */
  private async avisarLimite(lead: { id: string; nome: string; usuarioId: string; passoAtual: number }, limite: number, agora: Date) {
    const jaAvisou = await prisma.sdrConversa.findFirst({ where: { sdrLeadId: lead.id, remetente: "SISTEMA", mensagem: { startsWith: PREFIXO_LIMITE_SDR }, enviadoEm: { gte: inicioDoDiaSP(agora) } }, select: { id: true } });
    if (jaAvisou) return;
    await prisma.sdrConversa.create({ data: { sdrLeadId: lead.id, remetente: "SISTEMA", mensagem: `${PREFIXO_LIMITE_SDR} (${limite} hoje). A IA volta a responder amanhã.`, passoNoMomento: lead.passoAtual, enviadoEm: agora } });
    void this.opcoes.avisarUsuario?.(lead.usuarioId, `⏸️ FilaPro Leads (SDR): a IA parou de responder ${lead.nome || "o lead"} hoje (limite de ${limite} respostas). Ela volta sozinha amanhã e responde quem ficou esperando; para mudar o limite, abra SDR → Treinamento da IA.`, `sdr-limite|${lead.id}|${inicioDoDiaSP(agora).getTime()}`, "sdr-limite")?.catch?.((e: unknown) => this.log.warn({ e }, "SDR: aviso de limite não enviado"));
  }

  /** Dia seguinte: o lead que parou no limite e ficou com a última mensagem sem resposta (até 48 h) é respondido. */
  async retomarPeloLimite(): Promise<number> {
    const agora = this.agora();
    if ((this.proximaRetomada ?? 0) > agora.getTime()) return 0;
    this.proximaRetomada = agora.getTime() + 60_000; // olha a cada minuto, não a cada ciclo
    const marcas = await prisma.sdrConversa.findMany({
      where: { remetente: "SISTEMA", mensagem: { startsWith: PREFIXO_LIMITE_SDR }, enviadoEm: { gte: new Date(agora.getTime() - 48 * 3600_000), lt: inicioDoDiaSP(agora) } },
      select: { sdrLeadId: true }, distinct: ["sdrLeadId"],
    });
    let n = 0;
    for (const m of marcas) if (await this.emFila(m.sdrLeadId, () => this.retomarLead(m.sdrLeadId)).catch((e) => { this.log.error({ e, leadId: m.sdrLeadId }, "SDR: falha ao retomar lead do limite"); return false; })) n++;
    return n;
  }

  private async retomarLead(leadId: string): Promise<boolean> {
    const agora = this.agora();
    if ((this.tentouRetomar.get(leadId) ?? 0) > agora.getTime()) return false;
    const lead = await this.carregar(leadId);
    if (!lead || lead.iaPausada || lead.sdrAcao.status !== "ATIVA" || !["AGUARDANDO", "EM_CONVERSA"].includes(lead.status)) return false;
    // Só responde se a última coisa dita (fora as anotações do sistema) foi do cliente
    const ultima = await prisma.sdrConversa.findFirst({ where: { sdrLeadId: leadId, remetente: { not: "SISTEMA" } }, orderBy: { enviadoEm: "desc" }, select: { remetente: true } });
    if (ultima?.remetente !== "CLIENTE") return false;
    const sessaoId = sessaoDoLead(lead);
    const jid = paraJid(lead.telefone);
    if (!this.remetente.conectado(sessaoId) || !jid) return false;
    const hoje = await prisma.sdrConversa.count({ where: { sdrLeadId: leadId, remetente: "IA", enviadoEm: { gte: inicioDoDiaSP(agora) } } });
    if (hoje >= (await this.limiteDoSdr(lead.empresaId))) return false;
    this.tentouRetomar.set(leadId, agora.getTime() + ESPERA_RETOMADA_MS);
    this.log.info({ leadId }, "SDR: respondendo o lead que ficou esperando pelo limite do dia anterior");
    return this.falar(lead, jid, "resposta", sessaoId);
  }

  /** Trata uma resposta de cliente (também usada direto nos testes). */
  async aoReceber(empresaId: string, telefone: string, texto: string, tipo = "texto", audio?: AudioRecebido) {
    const lead = await prisma.sdrLead.findFirst({ where: { empresaId, telefone: { in: variantesTelefone(telefone) }, OR: [{ sdrAcao: { status: { in: ["ATIVA", "PAUSADA"] } } }, { status: "TRANSFERIDO" }] }, orderBy: { atualizadoEm: "desc" }, select: { id: true, usuarioId: true, sdrAcao: { select: { status: true } } } });
    if (!lead) { this.log.info({ empresaId }, "SDR: mensagem de contato que não está em nenhuma Ação — ignorada"); return; } // contato que não está em nenhuma Ação do SDR
    return this.emFila(lead.id, () => this.tratarResposta(lead.id, texto.trim(), tipo, audio, lead.usuarioId));
  }

  private async tratarResposta(leadId: string, texto: string, tipo: string, audio?: AudioRecebido, usuarioId?: string) {
    const agora = this.agora();
    const lead = await this.carregar(leadId);
    if (!lead) return;
    const registro = texto || (tipo === "audio" ? "(áudio)" : tipo === "imagem" ? "(imagem)" : "(mensagem sem texto)");
    const sairam = pediuParaSair(texto);
    const guardado = tipo === "audio" && audio && usuarioId ? await guardarAudioRecebido(usuarioId, audio, this.opcoes.pastaArquivos ?? "./arquivos", this.log) : null;
    // Grava a resposta e cancela os retornos pendentes (o ciclo de 48 h recomeça depois da próxima mensagem da IA)
    await prisma.$transaction([
      prisma.sdrConversa.create({ data: { sdrLeadId: lead.id, remetente: "CLIENTE", mensagem: registro, passoNoMomento: lead.passoAtual, opcaoNoMomento: lead.opcaoAtual || null, ...(tipo === "audio" ? { tipo: "audio", voz: !!audio?.voz, audioSeg: audio?.segundos || null, arquivoId: guardado?.arquivoId ?? null } : {}) } }),
      prisma.sdrFilaEnvio.updateMany({ where: { sdrLeadId: lead.id, status: "AGENDADO" }, data: { status: "CANCELADO" } }),
      prisma.sdrLead.update({ where: { id: lead.id }, data: { ultimaRespostaCliente: registro.slice(0, 500), ...(sairam && lead.status !== "TRANSFERIDO" ? { status: "SEM_INTERESSE", conversaAtiva: false } : {}) } }),
    ]);
    // Já transferido ao FilaPro (decisão #306): o SDR não responde; a mensagem vai para quem atende
    if (lead.status === "TRANSFERIDO") { await this.repassarAoResponsavel({ id: lead.id, leadFilaproId: lead.leadFilaproId, nome: lead.nome }, registro); return; }
    if (sairam) { this.log.info({ leadId }, "SDR: cliente pediu para sair — sem novos contatos"); return; }
    // Só a IA responde quando o lead está em conversa (ou ainda aguardando o 1º contato) e a Ação está ativa
    if (lead.sdrAcao.status !== "ATIVA" || !["AGUARDANDO", "EM_CONVERSA"].includes(lead.status)) { this.log.info({ leadId, acao: lead.sdrAcao.status, status: lead.status }, "SDR: sem resposta automática — Ação não está ativa ou o lead não está em conversa"); return; }
    // IA parada pelo usuário neste lead (decisão #361): a mensagem fica guardada e ninguém responde sozinho
    if (lead.iaPausada) { this.log.info({ leadId }, "SDR: IA pausada neste lead — sem resposta automática"); return; }
    // A resposta sai pelo número do lead (o que fez o 1º contato)
    const sessaoId = sessaoDoLead(lead);
    const jid = paraJid(lead.telefone);
    if (!this.remetente.conectado(sessaoId) || !jid) { this.log.warn({ leadId, sessaoId }, "SDR: sem resposta — número do SDR desconectado"); return; } // sem número conectado, a resposta fica sem retorno agora; o retorno de 48 h cobre
    const hoje = await prisma.sdrConversa.count({ where: { sdrLeadId: lead.id, remetente: "IA", enviadoEm: { gte: inicioDoDiaSP(agora) } } });
    const limite = await this.limiteDoSdr(lead.empresaId);
    if (hoje >= limite) { await this.avisarLimite(lead, limite, agora); return; }
    try {
      if (tipo === "audio" || tipo === "imagem" || (!texto && tipo !== "texto")) {
        const waIdMidia = (await this.remetente.enviar(sessaoId, jid, { texto: TEXTO_MIDIA_SDR })) || undefined;
        await prisma.sdrConversa.create({ data: { sdrLeadId: lead.id, remetente: "IA", mensagem: TEXTO_MIDIA_SDR, passoNoMomento: lead.passoAtual, ...(waIdMidia ? { waId: waIdMidia, entrega: 1 } : {}) } });
        return;
      }
      // Espera de gente de verdade antes de responder (8 a 15 s), como nas Conversas do FilaPro
      if (!this.opcoes.digitandoMs) await new Promise((r) => setTimeout(r, 8000 + this.sorteio() * 7000));
      const c = await this.carregar(leadId); // o estado pode ter mudado durante a espera
      if (!c || !["AGUARDANDO", "EM_CONVERSA"].includes(c.status) || c.iaPausada) return; // o usuário pode ter pausado a IA durante a espera
      await this.falar(c, jid, "resposta", sessaoId);
    } catch (e) {
      this.log.error({ e, leadId }, "SDR: falha ao responder o cliente");
    }
  }
}
