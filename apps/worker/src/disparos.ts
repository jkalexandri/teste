// Motor de disparos (etapa 8b — prompt seção 9, decisões #57, #64–#69).
// Fila guardada no PostgreSQL: cada campanha EM_ANDAMENTO tem envios PENDENTES. Um "corredor" por
// remetente (o WhatsApp de cada usuário) envia um de cada vez, respeitando o Antibloqueio.
// Tudo é relido do banco a cada envio: pausar/cancelar na tela vale na hora, e se o serviço
// reiniciar a campanha continua de onde parou, sem repetir quem já recebeu.
import { variantesTelefone } from "./numero.js";
import { join } from "node:path";
import type { Logger } from "pino";
import { prisma, Cargo, StatusCampanha, StatusEnvio, StatusLead } from "@filapro/db";
// Regras puras compartilhadas com o site (import direto do arquivo: funciona igual em ESM e CJS)
import { numeroDeAvisos } from "./avisos.js";
import { enviarPush } from "./push.js";
import { reservarAviso } from "./aviso-unico.js";
import { canaisDoAviso } from "@filapro/db/src/avisos-tipos.ts";
import { emManutencao } from "./manutencao.js";
import { MOTIVO_CONTA, motivoContaSemAcesso } from "./conta-acesso.js";
import { MOTIVO_SEM_SALDO, saldoDisparos } from "@filapro/db/src/saldo.ts";
import { ESPERA_ENTRE_PARTES_MS, candidatos, dividirEmDuas, escolherComEstrutura, escolherSemRepetir, lerVersoes } from "@filapro/db/src/versoes.ts";
import { aplicarLink, candidatosMidia, escolherLink, escolherMidia } from "@filapro/db/src/midia.ts";
import { limiteDiarioDoNumero } from "./memoria-numero.js";
import { MODOS, MAX_SEM_RESPOSTA_30D, ehPedidoDeSair, agoraSP, dentroDaJanela, limiteAquecimento, PAUSA_LONGA, proximoIntervaloMs, montarMensagem, rotuloOrigem, saudacao } from "@filapro/db/src/envio.ts";

export type Conteudo = { texto: string; anexo?: { caminho: string; tipo: string; nome: string; /** Áudio OGG/Opus enviado como mensagem de voz (v1.125.0) */ mensagemDeVoz?: boolean; /** Mensagem de voz marcada "Encaminhada" (áudio anexado, não gravado) */ encaminhada?: boolean } };

/** O que o motor precisa do WhatsApp (o real é o GerenciadorSessoes; nos testes, um falso). */
export interface Remetente {
  conectado(sessaoId: string): boolean;
  /** Devolve o JID se o número tem WhatsApp, ou null. */
  verificarNumero(sessaoId: string, telefone: string): Promise<string | null>;
  digitando(sessaoId: string, jid: string, ms: number): Promise<void>;
  /** Devolve o código da mensagem no WhatsApp, quando o remetente sabe (estado de entrega — v1.123.0) */
  enviar(sessaoId: string, jid: string, conteudo: Conteudo): Promise<string | void>;
}

export type ResultadoPasso = { acao: "enviou" | "pulou" | "falhou" | "aguardar" | "nada"; esperaMs: number; motivo?: string };

export const MOTIVO_DESCONECTADO = "Pausada automaticamente: WhatsApp desconectado. Volta sozinha quando reconectar.";
export const MOTIVO_JANELA = "Aguardando janela de envio";
export const MOTIVO_ESPERA_CAMPANHA = "Na fila: aguarda a campanha anterior terminar";
/** Marca o envio que está saindo agora: se o serviço cair no meio, ao voltar o sistema NÃO reenvia (Módulo 6, B4) */
export const MOTIVO_ENVIANDO = "Enviando…";
export const MOTIVO_INTERROMPIDO = "Interrompido durante o envio: não foi reenviado para não duplicar a mensagem";
export const MOTIVO_PAUSA_30 = "Aguardando 30 min desde a última campanha neste número";
/** Intervalo mínimo entre campanhas diferentes no mesmo número (antibloqueio — decisão #227) */
const PAUSA_ENTRE_CAMPANHAS_MIN = 30;
const MOTIVO_LIMITE_DIA = "Limite diário do número atingido — continua no próximo dia de envio";
const MAX_FALHAS_SEGUIDAS = 5;
/**
 * Tipo do painel de Avisos (decisão #439) de cada aviso de campanha.
 * WhatsApp desconectou (todos os números) e pausa automática = "Campanha pausada".
 */
const TIPO_DO_AVISO: Record<string, string> = {
  desconectado: "campanha-pausada",
  pausa: "campanha-pausada",
  "numero-caiu": "campanha-numero-caiu",
  "limite-dia": "campanha-limite-dia",
  "numero-falhas": "campanha-falhas",
};
const MIN_AMOSTRA_SEM_WHATSAPP = 20;
const MAX_SEM_WHATSAPP = 0.3;
const DIA = 86_400_000;

/** Ritmo de cada número (decisão #79: cada número tem os próprios limites). */
type Estado = { falhasSeguidas: number; noBloco: number; alvoBloco: number | null; descansaAte: number; ultimoIntervalo: number | null; noCiclo: number };

export class MotorDisparos {
  private correndo = new Set<string>();
  private estados = new Map<string, Estado>();
  /** Último número usado em cada campanha (rodízio — decisão #79) */
  private ultimoNumero = new Map<string, string>();
  private relogio: ReturnType<typeof setInterval> | null = null;

  constructor(
    private remetente: Remetente,
    private log: Logger,
    private opcoes: {
      pastaArquivos: string;
      dormir?: (ms: number) => Promise<void>;
      agora?: () => Date;
      sorteio?: () => number;
      /** Só no script de teste real (fora do horário comercial): ignora a janela de envio. */
      ignorarJanela?: boolean;
      /** Envia um aviso pelo WhatsApp da plataforma (decisão #70). */
      notificar?: (para: string, texto: string) => Promise<unknown>;
      /** Mensagem de campanha enviada: guarda no histórico da conversa (etapa 10). */
      /** Avisos de início e de fim da campanha (decisão #197): quem recebe e quais tipos estão ligados é decidido por quem recebe. */
      avisoCampanha?: (tipo: "INICIO" | "FIM", donoId: string, texto: string, chave?: string) => Promise<unknown>;
      aoEnviar?: (leadId: string | null, conteudo: Conteudo, arquivoId: string | null, sessaoId?: string, waId?: string) => Promise<unknown>;
    },
  ) {}

  private agora() { return this.opcoes.agora?.() ?? new Date(); }
  private sorteio() { return this.opcoes.sorteio?.() ?? Math.random(); }
  private dormir(ms: number) { return this.opcoes.dormir ? this.opcoes.dormir(ms) : new Promise<void>((r) => setTimeout(r, ms)); }
  private estado(u: string) {
    let e = this.estados.get(u);
    if (!e) this.estados.set(u, (e = { falhasSeguidas: 0, noBloco: 0, alvoBloco: null, descansaAte: 0, ultimoIntervalo: null, noCiclo: 0 }));
    return e;
  }

  /** Carrega do banco o ritmo guardado dos números que o motor ainda não conhece (depois de um reinício do serviço — Módulo 6, M2) */
  private hidratar(numeros: { id: string; ritmo?: unknown }[]) {
    for (const n of numeros) {
      if (this.estados.has(n.id) || !n.ritmo || typeof n.ritmo !== "object") continue;
      const r = n.ritmo as Partial<Estado>;
      const num = (v: unknown, pad: number) => (typeof v === "number" && Number.isFinite(v) ? v : pad);
      this.estados.set(n.id, {
        falhasSeguidas: num(r.falhasSeguidas, 0), noBloco: num(r.noBloco, 0), alvoBloco: r.alvoBloco == null ? null : num(r.alvoBloco, 0) || null,
        descansaAte: num(r.descansaAte, 0), ultimoIntervalo: r.ultimoIntervalo == null ? null : num(r.ultimoIntervalo, 0) || null, noCiclo: num(r.noCiclo, 0),
      });
    }
  }
  /** Guarda o ritmo do número no banco (uma gravação por envio; falha ao gravar não derruba o envio) */
  private async salvarRitmo(numero: string) {
    const e = this.estados.get(numero);
    if (!e) return;
    await prisma.whatsappSessao.update({ where: { id: numero }, data: { ritmo: { ...e } } }).catch((err) => this.log.warn({ err }, "ritmo do número não gravado"));
  }

  /** Liga o motor: confere a fila a cada 15 s. */
  iniciar() {
    if (this.relogio) return;
    this.relogio = setInterval(() => void this.ciclo().catch((e) => this.log.error({ e }, "falha no ciclo de disparos")), 15_000);
    void this.ciclo().catch((e) => this.log.error({ e }, "falha no ciclo de disparos"));
  }
  parar() { if (this.relogio) clearInterval(this.relogio); this.relogio = null; }

  /** Um ciclo: ativa agendadas, retoma as pausadas por desconexão e garante um corredor por remetente. */
  async ciclo() {
    // Atualização em andamento (decisão #103): nada sai; as campanhas continuam de onde pararam depois
    if (await emManutencao()) return;
    const agora = this.agora();
    await prisma.campanha.updateMany({
      where: { status: StatusCampanha.AGENDADA, agendadaPara: { lte: agora } },
      data: { status: StatusCampanha.EM_ANDAMENTO, iniciadaEm: agora },
    });
    // Pausadas por queda do WhatsApp voltam sozinhas quando ele reconecta
    const autoPausadas = await prisma.campanha.findMany({ where: { status: StatusCampanha.PAUSADA, motivo: MOTIVO_DESCONECTADO }, select: { id: true, usuarioId: true, sessoes: true } });
    for (const c of autoPausadas) {
      const numeros = c.sessoes.length ? c.sessoes : [c.usuarioId];
      if (numeros.some((n) => this.remetente.conectado(n))) await prisma.campanha.update({ where: { id: c.id }, data: { status: StatusCampanha.EM_ANDAMENTO, motivo: null } });
    }
    // Pausadas por conta sem acesso voltam sozinhas quando o plano é renovado / a empresa ativada / o usuário desbloqueado (decisão #158)
    const pausadasConta = await prisma.campanha.findMany({ where: { status: StatusCampanha.PAUSADA, motivo: MOTIVO_CONTA }, select: { id: true, usuario: { select: { cargo: true, status: true, empresa: { select: { ativa: true, expiraEm: true } } } } } });
    for (const c of pausadasConta) {
      if (!motivoContaSemAcesso(c.usuario, agora)) await prisma.campanha.update({ where: { id: c.id }, data: { status: StatusCampanha.EM_ANDAMENTO, motivo: null } });
    }
    const remetentes = await prisma.campanha.findMany({ where: { status: StatusCampanha.EM_ANDAMENTO }, select: { usuarioId: true }, distinct: ["usuarioId"] });
    for (const { usuarioId } of remetentes) if (!this.correndo.has(usuarioId)) void this.correr(usuarioId);
  }

  /** Corredor de um remetente: envia até acabar a fila (ou até ter que esperar a janela). */
  private async correr(usuarioId: string) {
    this.correndo.add(usuarioId);
    try {
      for (;;) {
        if (await emManutencao()) break;
        const r = await this.passo(usuarioId);
        if (r.acao === "nada") break;
        await this.dormir(r.esperaMs);
      }
    } catch (e) {
      this.log.error({ e, usuarioId }, "corredor de disparos parou com erro");
    } finally {
      this.correndo.delete(usuarioId);
    }
  }

  /** Um passo da fila de um remetente. Público para os testes. */
  async passo(usuarioId: string): Promise<ResultadoPasso> {
    const agora = this.agora();
    const campanhas = await prisma.campanha.findMany({
      where: { usuarioId, status: StatusCampanha.EM_ANDAMENTO },
      orderBy: [{ iniciadaEm: "asc" }, { criadoEm: "asc" }],
      include: { arquivo: true, usuario: { include: { empresa: true } } },
    });
    const c = campanhas[0];
    if (!c) return { acao: "nada", esperaMs: 0 };
    // Troca de WhatsApp em andamento (popup aberto ou 2 min depois de confirmar): nada sai até a espera acabar. Vencida, segue sozinha
    if (c.pausaTrocaAte && c.pausaTrocaAte.getTime() > agora.getTime()) return { acao: "nada", esperaMs: 0, motivo: "troca de WhatsApp" };
    // Conta sem acesso (plano vencido, empresa inativa, usuário bloqueado): pausa tudo, sem avisar (decisão #158)
    const semAcesso = motivoContaSemAcesso(c.usuario, agora);
    if (semAcesso) {
      await prisma.campanha.updateMany({ where: { usuarioId, status: StatusCampanha.EM_ANDAMENTO }, data: { status: StatusCampanha.PAUSADA, motivo: MOTIVO_CONTA } });
      this.log.warn({ usuarioId, semAcesso }, "campanhas pausadas: conta sem acesso");
      return { acao: "nada", esperaMs: 0, motivo: "conta sem acesso" };
    }
    // Plano só de Redes Sociais não dispara (decisão #185): se sobrou campanha de antes da troca de plano, cancela sem enviar
    if (c.usuario.empresa && c.usuario.empresa.permiteDisparos === false) {
      await prisma.campanha.updateMany({ where: { usuarioId, status: StatusCampanha.EM_ANDAMENTO }, data: { status: StatusCampanha.CANCELADA, motivo: "O plano da conta não inclui disparos de campanha." } });
      this.log.warn({ usuarioId }, "campanhas canceladas: o plano não inclui disparos");
      return { acao: "nada", esperaMs: 0, motivo: "plano sem disparos" };
    }
    const ids = campanhas.map((x) => x.id);
    // Aviso de INÍCIO (decisão #197): uma vez só, quando a campanha começa a enviar (também a agendada; retomar não repete)
    if (!c.inicioAvisadoEm) {
      const marcou = await prisma.campanha.updateMany({ where: { id: c.id, inicioAvisadoEm: null }, data: { inicioAvisadoEm: agora } });
      if (marcou.count) await this.opcoes.avisoCampanha?.("INICIO", usuarioId, `▶️ FilaPro Leads: a campanha "${c.assunto}" começou a enviar. Leads na fila: ${c.totalLeads}.`, `campanha-inicio|${c.id}`).catch((e) => this.log.warn({ e, campanha: c.id }, "aviso de início não enviado"));
    }

    // 1) Números da campanha (rodízio — decisão #79). Nenhum conectado: pausa e volta sozinha quando reconectar.
    const escolhidos = c.sessoes.length ? c.sessoes : [usuarioId];
    const numeros = (await prisma.whatsappSessao.findMany({ where: { id: { in: escolhidos }, usuarioId, bloqueada: false } }))
      .sort((a, b) => escolhidos.indexOf(a.id) - escolhidos.indexOf(b.id));
    this.hidratar(numeros);
    let conectados = numeros.filter((n) => this.remetente.conectado(n.id));
    if (!conectados.length) {
      await prisma.campanha.updateMany({ where: { id: { in: ids } }, data: { status: StatusCampanha.PAUSADA, motivo: MOTIVO_DESCONECTADO } });
      await this.avisar(c.id, "desconectado", `⏸️ FilaPro Leads: a campanha "${c.assunto}" foi pausada porque o seu WhatsApp desconectou. Ela volta sozinha quando ele reconectar. Se não voltar, abra o FilaPro Leads → WhatsApp e leia o QR Code.`);
      return { acao: "nada", esperaMs: 0, motivo: "desconectado" };
    }
    // Algum número caiu: a campanha continua pelos outros e avisa (decisão #79)
    if (conectados.length < escolhidos.length) {
      const idsFora = escolhidos.filter((id) => !conectados.some((n) => n.id === id));
      const fora = idsFora.map((id) => rotulo(numeros.find((n) => n.id === id), id === usuarioId));
      await this.avisar(c.id, "numero-caiu", `⚠️ FilaPro Leads: ${fora.join(", ")} ${fora.length > 1 ? "estão desconectados" : "está desconectado"}. A campanha "${c.assunto}" continua pelos outros números. Para reconectar, abra FilaPro Leads → WhatsApp.`, [...idsFora].sort().join(","));
    }

    // Várias campanhas em andamento: uma por vez, pela ordem de início. As outras mostram o motivo na lista (Módulo 6, M8)
    if (campanhas.length > 1) {
      await prisma.campanha.updateMany({ where: { id: { in: campanhas.slice(1).map((x) => x.id) }, OR: [{ motivo: null }, { motivo: { not: MOTIVO_ESPERA_CAMPANHA } }] }, data: { motivo: MOTIVO_ESPERA_CAMPANHA } });
    }
    // Pausa de 30 min entre campanhas diferentes no mesmo número: vale na PRIMEIRA mensagem da campanha, também quando ela foi agendada ou
    // ficou esperando a anterior (o "iniciar" já confere, mas agendar, retomar e a fila não passavam por essa regra — Módulo 6, M8)
    if (!(await prisma.envio.findFirst({ where: { campanhaId: c.id, status: StatusEnvio.ENVIADO }, select: { id: true } }))) {
      const desde = new Date(agora.getTime() - PAUSA_ENTRE_CAMPANHAS_MIN * 60_000);
      let menorEspera = Infinity;
      const livres: typeof conectados = [];
      for (const n of conectados) {
        const ult = await prisma.envio.findFirst({ where: { sessaoId: n.id, status: StatusEnvio.ENVIADO, campanhaId: { not: c.id }, enviadoEm: { gte: desde } }, orderBy: { enviadoEm: "desc" }, select: { enviadoEm: true } });
        if (ult?.enviadoEm) menorEspera = Math.min(menorEspera, ult.enviadoEm.getTime() + PAUSA_ENTRE_CAMPANHAS_MIN * 60_000 - agora.getTime());
        else livres.push(n);
      }
      if (!livres.length) {
        await prisma.campanha.updateMany({ where: { id: c.id, OR: [{ motivo: null }, { motivo: { not: MOTIVO_PAUSA_30 } }] }, data: { motivo: MOTIVO_PAUSA_30 } });
        return { acao: "aguardar", esperaMs: Math.min(60_000, Math.max(1_000, menorEspera)), motivo: "pausa de 30 min entre campanhas" };
      }
      conectados = livres;
    }

    // 2) Janela de envio: segunda a sábado, sem feriados, dentro da faixa global (decisão #65)
    const global = await prisma.configEnvio.upsert({ where: { id: "config" }, update: {}, create: { id: "config" } });
    const u = c.usuario;
    const janela = u.cargo === Cargo.SUPERADMIN || !u.empresa
      ? { inicio: global.janelaInicioSuperAdmin, fim: global.janelaFimSuperAdmin }
      : { inicio: u.empresa.janelaInicio, fim: u.empresa.janelaFim };
    // Camada 9 (decisão #241): o início da janela varia de 0 a 30 min por dia; a pausa de almoço (12h–13h) vale só se a campanha a ligou
    const j = dentroDaJanela(janela, global, agora, { inicioVariavel: true, pausaAlmoco: c.pausaAlmoco });
    if (!j.pode && !this.opcoes.ignorarJanela) {
      await prisma.campanha.updateMany({ where: { id: { in: ids }, OR: [{ motivo: null }, { motivo: { not: MOTIVO_JANELA } }] }, data: { motivo: MOTIVO_JANELA } });
      return { acao: "aguardar", esperaMs: 60_000, motivo: j.motivo };
    }

    // 3) Limites de cada número: por dia (com aquecimento de número novo) e por hora (decisões #64 e #79)
    const m = MODOS[c.modo];
    const inicioDia = inicioDoDiaSP(agora);
    const disponiveis: string[] = [];
    let limiteDia = m.porDia, todosNoLimiteDia = true, menorDescanso = Infinity;
    for (const n of conectados) {
      const est = this.estado(n.id);
      if (est.descansaAte > agora.getTime()) { todosNoLimiteDia = false; menorDescanso = Math.min(menorDescanso, est.descansaAte - agora.getTime()); continue; }
      // Limite do dia pela memória do número (decisão #417): idade e saúde do TELEFONE, em qualquer usuário
      const { limite } = await limiteDiarioDoNumero(n.numero, n.primeiraConexaoEm, m.porDia, limiteAquecimento, agora);
      // Os limites contam MENSAGENS (decisão #235): o "Quebrado em 2" conta 2 no limite do número e 1 no plano
      const [hoje, ultimaHora] = await Promise.all([
        this.mensagensDoNumero(n.id, inicioDia),
        this.mensagensDoNumero(n.id, new Date(agora.getTime() - 3_600_000)),
      ]);
      if (hoje >= limite) { limiteDia = limite; continue; }
      todosNoLimiteDia = false;
      if (ultimaHora < m.porHora) disponiveis.push(n.id);
    }
    if (todosNoLimiteDia) {
      await prisma.campanha.updateMany({ where: { id: { in: ids } }, data: { motivo: `${MOTIVO_LIMITE_DIA} (${limiteDia}/dia)` } });
      // Não pausa (decisão #70): continua sozinha no próximo dia de envio; só avisa.
      await this.avisar(c.id, "limite-dia", `ℹ️ FilaPro Leads: o seu número atingiu o limite de ${limiteDia} envios de hoje (proteção contra bloqueio). A campanha "${c.assunto}" continua sozinha no próximo dia de envio.`);
      return { acao: "aguardar", esperaMs: 10 * 60_000, motivo: "limite diário" };
    }
    if (!disponiveis.length) {
      return menorDescanso < Infinity ? { acao: "aguardar", esperaMs: Math.min(menorDescanso, 60_000), motivo: "pausa entre blocos" } : { acao: "aguardar", esperaMs: 60_000, motivo: "limite por hora" };
    }
    // Rodízio: o próximo número disponível depois do último usado nesta campanha
    const ultimo = this.ultimoNumero.get(c.id);
    const ordem = conectados.map((n) => n.id);
    const inicio = ultimo ? ordem.indexOf(ultimo) + 1 : 0;
    const numero = [...ordem.slice(inicio), ...ordem.slice(0, inicio)].find((id) => disponiveis.includes(id))!;

    // 4) Saldo de disparos: teste grátis (decisão #34) e planos por quantidade de envio (decisão #102)
    const saldo = await saldoDisparos(prisma, u.empresa);
    if (saldo && saldo.restantes <= 0) {
      const plano = u.empresa?.planoId ? await prisma.plano.findUnique({ where: { id: u.empresa.planoId }, select: { gratis: true } }) : null;
      const total = saldo.limite + saldo.extras;
      await this.pausar(c.id, plano?.gratis
        ? `${MOTIVO_SEM_SALDO}: limite de ${total} disparos do teste grátis atingido.`
        : `${MOTIVO_SEM_SALDO}: os ${total} disparos do seu plano neste período foram usados. A campanha volta sozinha ao comprar um pacote extra ou renovar o plano.`);
      return { acao: "aguardar", esperaMs: 0 };
    }

    // 5) Próximo da fila
    const envio = await prisma.envio.findFirst({ where: { campanhaId: c.id, status: StatusEnvio.PENDENTE }, orderBy: { ordem: "asc" }, include: { lead: true } });
    // Envio que estava saindo quando o serviço caiu: pode ter chegado ao lead, então não reenvia (o usuário decide em "Reenviar os que falharam")
    if (envio?.motivo === MOTIVO_ENVIANDO) {
      await prisma.envio.update({ where: { id: envio.id }, data: { status: StatusEnvio.FALHOU, motivo: MOTIVO_INTERROMPIDO } });
      return { acao: "pulou", esperaMs: 0, motivo: "envio interrompido" };
    }
    if (!envio) {
      // Só conclui se ainda está em andamento (o usuário pode ter pausado ou cancelado agora — Módulo 6, M1)
      const concluiu = await prisma.campanha.updateMany({ where: { id: c.id, status: StatusCampanha.EM_ANDAMENTO }, data: { status: StatusCampanha.CONCLUIDA, concluidaEm: agora, motivo: null } });
      if (!concluiu.count) return { acao: "aguardar", esperaMs: 0 };
      this.log.info({ campanha: c.id }, "campanha concluída");
      // Aviso de FIM (decisão #197): uma vez só, com o resultado
      const marcouFim = await prisma.campanha.updateMany({ where: { id: c.id, fimAvisadoEm: null }, data: { fimAvisadoEm: agora } });
      if (marcouFim.count) {
        const por = await prisma.envio.groupBy({ by: ["status"], where: { campanhaId: c.id }, _count: { _all: true } });
        const n = (s: string) => por.find((x) => x.status === s)?._count._all ?? 0;
        await this.opcoes.avisoCampanha?.("FIM", usuarioId, `✅ FilaPro Leads: a campanha "${c.assunto}" terminou. Enviados: ${n("ENVIADO")} • Falhas: ${n("FALHOU")} • Pulados: ${n("PULADO")} (de ${c.totalLeads} leads).`, `campanha-fim|${c.id}`).catch((e) => this.log.warn({ e, campanha: c.id }, "aviso de fim não enviado"));
      }
      return { acao: "aguardar", esperaMs: 0 };
    }
    if (c.motivo === MOTIVO_JANELA || c.motivo === MOTIVO_PAUSA_30 || c.motivo === MOTIVO_ESPERA_CAMPANHA || c.motivo?.startsWith(MOTIVO_LIMITE_DIA)) await prisma.campanha.update({ where: { id: c.id }, data: { motivo: null } });

    // 6) Regras do lead
    const pular = await this.motivoParaPular(usuarioId, envio, c.bloqueio24h, agora);
    if (pular) {
      await prisma.envio.update({ where: { id: envio.id }, data: { status: StatusEnvio.PULADO, motivo: pular } });
      return { acao: "pulou", esperaMs: 0, motivo: pular };
    }

    // 7) O número tem WhatsApp? (decisão #64)
    let jid: string | null;
    try {
      jid = await this.remetente.verificarNumero(numero, envio.telefone);
    } catch (e) {
      return this.falha(numero, c.id, envio.id, e, conectados.length);
    }
    if (!jid) {
      await prisma.envio.update({ where: { id: envio.id }, data: { status: StatusEnvio.PULADO, motivo: "Sem WhatsApp" } });
      await this.conferirSemWhatsapp(c.id);
      return { acao: "pulou", esperaMs: 2_000, motivo: "sem WhatsApp" };
    }

    // 8) Monta o texto. Camada 1 (decisão #232): sorteia entre a principal e as versões, SEM repetir a versão do lead anterior da campanha.
    // Camada 1 desligada: só a principal. Campanhas antigas sem a lista nova usam as "variações" de antes.
    const lista = lerVersoes(c.versoes);
    const versoes = lista.length ? lista : lerVersoes(c.variacoes.map((texto) => ({ texto })));
    const pool = candidatos(c.mensagem, versoes, c.variarVersoes);
    // O que o último envio da campanha usou: para não repetir a mesma versão (Camada 1) nem a mesma estrutura (Camada 2) em 2 leads seguidos
    // Camada 6 (decisão #236): imagens que podem alternar = anexo principal (se for imagem) + extras
    const extras = c.midiasExtras.length ? await prisma.arquivo.findMany({ where: { id: { in: c.midiasExtras }, usuarioId } }) : [];
    const ordemExtras = new Map(c.midiasExtras.map((id, i) => [id, i]));
    extras.sort((a, b) => (ordemExtras.get(a.id) ?? 0) - (ordemExtras.get(b.id) ?? 0));
    const poolMidia = candidatosMidia(c.arquivo, extras, c.variarMidia);
    const anterior = pool.length > 1 || c.variarEstrutura || poolMidia.length > 1 || c.links.length > 1
      ? await prisma.envio.findFirst({ where: { campanhaId: c.id, status: StatusEnvio.ENVIADO, versao: { not: null } }, orderBy: [{ enviadoEm: "desc" }, { ordem: "desc" }], select: { versao: true, estrutura: true, midiaId: true, linkIdx: true } })
      : null;
    let estrutura: string | null = null;
    let escolhida = null as ReturnType<typeof escolherSemRepetir>;
    if (c.variarEstrutura) {
      // Camada 2 (decisão #235): sorteia a estrutura (Direto, Pergunta, Prova social ou Quebrado em 2) e depois a versão dela
      const r = escolherComEstrutura(pool, { indice: anterior?.versao ?? null, estrutura: anterior?.estrutura ?? null }, this.sorteio(), this.sorteio());
      if (r) { escolhida = r.candidato; estrutura = r.estrutura; }
    } else {
      escolhida = escolherSemRepetir(pool, anterior?.versao ?? null, this.sorteio());
    }
    if (!escolhida) {
      await prisma.envio.update({ where: { id: envio.id }, data: { status: StatusEnvio.PULADO, motivo: "Campanha sem mensagem" } });
      return { acao: "pulou", esperaMs: 2_000, motivo: "sem mensagem" };
    }
    // Montagem. No "Quebrado em 2" a mensagem vai em 2 partes: a 1ª só com o texto (e o anexo); o carimbo (camada 13) e o cancelamento
    // (camada 14) vão na 2ª, que é a que fecha a conversa.
    const sauda = saudacao(this.sorteio() * 3, agoraSP(agora).minutos);
    // Camada 7 (decisão #239): {origem} vira "Facebook" ou "Google" só para lead que veio de anúncio; só consulta se o texto usa o marcador
    const origem = /\{origem\}/i.test(escolhida.texto) && envio.leadId
      ? rotuloOrigem((await prisma.leadAnuncio.findFirst({ where: { leadId: envio.leadId }, orderBy: { recebidoEm: "desc" }, select: { origem: true } }))?.origem)
      : "";
    const comum = { nome: envio.nome, origem, saudacao: sauda, quando: agora };
    const fim = { descadastro: c.descadastro, textoDescadastro: c.textoDescadastro, incluirDataHora: c.incluirDataHora,
      // Camadas 13 e 14 (#229): modelo do carimbo e frase de cancelamento sorteados a cada mensagem
      sorteioCarimbo: this.sorteio(), sorteioDescadastro: this.sorteio() };
    const corte = estrutura === "QUEBRADO" ? dividirEmDuas(escolhida.texto) : null;
    const partes: string[] = corte
      ? [montarMensagem(corte[0], { ...comum, descadastro: false, textoDescadastro: "", incluirDataHora: false }), montarMensagem(corte[1], { ...comum, ...fim })]
      : [montarMensagem(escolhida.texto, { ...comum, ...fim })];
    // Camada 6 (decisão #237): o marcador {link} vira o link sorteado do lead (sem repetir o do lead anterior). A troca vem DEPOIS de dividir
    // o texto, para o "." do endereço nunca ser tomado como fim de frase. Com a camada desligada vale sempre o 1º link.
    const linkIdx = c.links.length ? (c.variarMidia ? escolherLink(c.links.length, anterior?.linkIdx ?? null, this.sorteio()) : 0) : -1;
    const link = linkIdx >= 0 ? c.links[linkIdx]! : null;
    const usouLink = partes.some((t) => /\{link\}/i.test(t));
    for (let i = 0; i < partes.length; i++) partes[i] = aplicarLink(partes[i]!, link);
    if (estrutura === "QUEBRADO" && !corte) estrutura = "DIRETO"; // (não deve acontecer: o sorteio só escolhe texto que pode ser quebrado)
    // Imagem deste lead: sorteada sem repetir a do lead anterior (só quando há mais de uma). Sem rodízio, vale o anexo da campanha.
    const midia = escolherMidia(poolMidia, anterior?.midiaId ?? null, this.sorteio());
    const arquivoEnvio = midia ?? c.arquivo;
    const anexo = arquivoEnvio ? { caminho: join(this.opcoes.pastaArquivos, arquivoEnvio.id), tipo: arquivoEnvio.tipo, nome: arquivoEnvio.nome } : undefined;

    // 9) "Digitando…" proporcional ao texto, e envia (no "Quebrado em 2": 1ª parte, espera de 4 a 8 s com "digitando…" e 2ª parte)
    await prisma.envio.update({ where: { id: envio.id }, data: { motivo: MOTIVO_ENVIANDO, sessaoId: numero } });
    let waIdEnvio: string | undefined; // código da última parte enviada (a conversa guarda uma mensagem só)
    try {
      await this.remetente.digitando(numero, jid, Math.min(8_000, 1_500 + partes[0]!.length * 40));
      waIdEnvio = (await this.remetente.enviar(numero, jid, { texto: partes[0]!, anexo })) || undefined;
    } catch (e) {
      return this.falha(numero, c.id, envio.id, e, conectados.length);
    }
    let enviadas = 1, motivoParte: string | null = null;
    if (partes.length === 2) {
      try {
        const espera = Math.round(ESPERA_ENTRE_PARTES_MS.min + this.sorteio() * (ESPERA_ENTRE_PARTES_MS.max - ESPERA_ENTRE_PARTES_MS.min));
        await this.remetente.digitando(numero, jid, espera);
        waIdEnvio = (await this.remetente.enviar(numero, jid, { texto: partes[1]! })) || waIdEnvio;
        enviadas = 2;
      } catch (e) {
        // A 1ª parte já chegou: NÃO reenvia o lead (ele receberia a primeira metade de novo). Fica registrado e o ritmo segue.
        motivoParte = "2ª parte não enviada";
        this.log.warn({ e, envioId: envio.id }, "Quebrado em 2: a segunda parte falhou depois da primeira");
      }
    }
    const texto = partes.slice(0, enviadas).join("\n\n"); // o histórico da conversa guarda uma só mensagem, com as partes enviadas
    this.ultimoNumero.set(c.id, numero);
    await prisma.envio.update({ where: { id: envio.id }, data: { status: StatusEnvio.ENVIADO, enviadoEm: this.agora(), versao: escolhida.indice, estrutura, midiaId: arquivoEnvio?.id ?? null, linkIdx: usouLink && linkIdx >= 0 ? linkIdx : null, partes: enviadas, motivo: motivoParte, sessaoId: numero } });
    // Produto do lead (decisão #246): a ÚLTIMA campanha enviada para ele define o produto (vazio = "Sem vínculo"). Fica visível para a IA de atendimento.
    if (envio.leadId) await prisma.lead.update({ where: { id: envio.leadId }, data: { produtoId: c.produtoId } }).catch((e) => this.log.warn({ e }, "produto do lead não gravado"));
    await this.opcoes.aoEnviar?.(envio.leadId, { texto, anexo }, arquivoEnvio?.id ?? null, numero, waIdEnvio).catch((e) => this.log.warn({ e }, "histórico da conversa não gravado"));
    if (await this.conferirSemWhatsapp(c.id)) return { acao: "enviou", esperaMs: 0 };

    // 10) Ritmo de cada número: intervalo sorteado; pausa maior a cada bloco de tamanho variável (±10%).
    // Com vários números, o intervalo se divide entre eles: cada número mantém o próprio ritmo (decisão #79).
    const e = this.estado(numero);
    e.falhasSeguidas = 0;
    e.noBloco++;
    e.alvoBloco ??= Math.round(m.bloco * (0.9 + this.sorteio() * 0.2));
    // Camada 3 (decisão #241): o intervalo nunca repete o anterior e, a cada 100 envios do número, vem uma pausa longa de 15 a 30 min
    const intervalo = proximoIntervaloMs(c.modo, this.sorteio(), e.ultimoIntervalo);
    e.ultimoIntervalo = intervalo;
    e.noCiclo++;
    const pausaBloco = e.noBloco >= e.alvoBloco;
    const pausaLonga = e.noCiclo >= PAUSA_LONGA.cada;
    if (pausaBloco || pausaLonga) {
      let pausaMs = 0;
      if (pausaBloco) { e.noBloco = 0; e.alvoBloco = null; pausaMs = m.esperaMin * 60_000; }
      if (pausaLonga) { e.noCiclo = 0; pausaMs = Math.max(pausaMs, Math.round((PAUSA_LONGA.minMin + this.sorteio() * (PAUSA_LONGA.maxMin - PAUSA_LONGA.minMin)) * 60_000)); }
      const motivoPausa = pausaLonga ? "pausa longa" : "pausa entre blocos";
      if (conectados.length === 1) { await this.salvarRitmo(numero); return { acao: "enviou", esperaMs: pausaMs, motivo: motivoPausa }; }
      e.descansaAte = this.agora().getTime() + pausaMs; // este número descansa; os outros seguem
      await this.salvarRitmo(numero);
      return { acao: "enviou", esperaMs: Math.round(intervalo / conectados.length), motivo: motivoPausa };
    }
    await this.salvarRitmo(numero);
    return { acao: "enviou", esperaMs: Math.round(intervalo / conectados.length) };
  }

  /** Mensagens enviadas por um número desde `desde` (o "Quebrado em 2" conta 2). Usado nos limites por dia e por hora. */
  private async mensagensDoNumero(sessaoId: string, desde: Date) {
    const r = await prisma.envio.aggregate({ where: { sessaoId, status: StatusEnvio.ENVIADO, enviadoEm: { gte: desde } }, _sum: { partes: true } });
    return r._sum.partes ?? 0;
  }

  /** Lead inativo, que pediu para sair, bloqueio 24h ou 2 mensagens sem resposta em 30 dias. */
  private async motivoParaPular(usuarioId: string, envio: { telefone: string; leadId: string | null; lead: { ativo: boolean; status: StatusLead; ultimaRespostaEm: Date | null } | null }, bloqueio24h: boolean, agora: Date) {
    if (envio.lead && !envio.lead.ativo) return "Lead inativo";
    if (envio.lead?.status === StatusLead.PEDIU_SAIR) return "Pediu para sair";
    if (bloqueio24h) {
      const recente = await prisma.envio.count({ where: { telefone: envio.telefone, status: StatusEnvio.ENVIADO, enviadoEm: { gte: new Date(agora.getTime() - DIA) }, campanha: { usuarioId } } });
      if (recente > 0) return "Bloqueio 24h";
    }
    const desde = new Date(Math.max(agora.getTime() - 30 * DIA, envio.lead?.ultimaRespostaEm?.getTime() ?? 0));
    const semResposta = await prisma.envio.count({ where: { telefone: envio.telefone, status: StatusEnvio.ENVIADO, enviadoEm: { gt: desde }, campanha: { usuarioId } } });
    if (semResposta >= MAX_SEM_RESPOSTA_30D) return "2 mensagens sem resposta em 30 dias";
    return null;
  }

  /** Mais de 30% dos números sem WhatsApp (com pelo menos 20 processados) pausa a campanha (decisão #64). */
  private async conferirSemWhatsapp(campanhaId: string) {
    // A conta recomeça da última retomada pelo usuário (Módulo 6, A1): só os processados DEPOIS dela entram
    const base = await prisma.campanha.findUnique({ where: { id: campanhaId }, select: { baseSemWhatsapp: true, baseProcessados: true } });
    const [semTotal, procTotal] = await Promise.all([
      prisma.envio.count({ where: { campanhaId, motivo: "Sem WhatsApp" } }),
      prisma.envio.count({ where: { campanhaId, status: { not: StatusEnvio.PENDENTE } } }),
    ]);
    const semWa = semTotal - (base?.baseSemWhatsapp ?? 0);
    const processados = procTotal - (base?.baseProcessados ?? 0);
    if (processados >= MIN_AMOSTRA_SEM_WHATSAPP && semWa / processados > MAX_SEM_WHATSAPP) {
      await this.pausar(campanhaId, `Pausada automaticamente: ${Math.round((semWa / processados) * 100)}% dos números não têm WhatsApp. Confira a lista antes de retomar.`);
      return true;
    }
    return false;
  }

  private async falha(numero: string, campanhaId: string, envioId: string, erro: unknown, totalNumeros = 1): Promise<ResultadoPasso> {
    const msg = erro instanceof Error ? erro.message : String(erro);
    await prisma.envio.update({ where: { id: envioId }, data: { status: StatusEnvio.FALHOU, motivo: msg.slice(0, 200), sessaoId: numero } });
    const e = this.estado(numero);
    e.falhasSeguidas++;
    this.log.warn({ numero, campanhaId, erro: msg }, "falha no envio");
    if (e.falhasSeguidas >= MAX_FALHAS_SEGUIDAS) {
      e.falhasSeguidas = 0;
      if (totalNumeros > 1) {
        // Com vários números: este descansa 30 minutos e a campanha continua pelos outros (decisão #79)
        e.descansaAte = this.agora().getTime() + 30 * 60_000;
        await this.avisar(campanhaId, "numero-falhas", `⚠️ FilaPro Leads: um dos seus números teve ${MAX_FALHAS_SEGUIDAS} falhas seguidas e ficou de fora por 30 minutos. A campanha continua pelos outros números. Confira em FilaPro Leads → WhatsApp.`);
      } else {
        await this.pausar(campanhaId, `Pausada automaticamente: ${MAX_FALHAS_SEGUIDAS} falhas seguidas. Confira o WhatsApp antes de retomar.`);
      }
    }
    await this.salvarRitmo(numero);
    return { acao: "falhou", esperaMs: 10_000, motivo: msg };
  }

  private async pausar(campanhaId: string, motivo: string) {
    this.log.warn({ campanhaId, motivo }, "campanha pausada automaticamente");
    const c = await prisma.campanha.update({ where: { id: campanhaId }, data: { status: StatusCampanha.PAUSADA, motivo } });
    await this.avisar(campanhaId, "pausa", `⏸️ FilaPro Leads: a campanha "${c.assunto}" foi pausada. ${motivo.replace(/^Pausada automaticamente:\s*/, "")}`);
  }

  /**
   * Aviso ao usuário pelo WhatsApp da plataforma (decisão #70), no máximo uma vez por dia
   * para cada tipo de aviso e campanha. Destino: WhatsApp do usuário; no Super Admin, o número de avisos.
   */
  private async avisar(campanhaId: string, tipo: string, texto: string, detalhe = "") {
    if (!this.opcoes.notificar) return;
    const c = await prisma.campanha.findUnique({ where: { id: campanhaId }, include: { usuario: true } });
    if (!c) return;
    // Painel de Avisos (decisão #439): cada tipo de aviso de campanha tem os seus canais (WhatsApp e Celular)
    const canais = await canaisDoAviso(c.usuarioId, TIPO_DO_AVISO[tipo] ?? "campanha-pausada");
    // Os dois canais desligados: não reserva a chave (decisão #438) nem envia
    if (!canais.whatsapp && !canais.celular) return;
    // Padrão: 1 aviso por dia de cada tipo. "Avisar sempre" (escolhido ao iniciar/agendar — decisão #71):
    // cada problema gera um aviso; o limite diário continua 1 por dia (só acontece uma vez por dia).
    // Decisão #438: cada tipo tem a sua própria trava (reservarAviso, como a #422). Antes havia um campo só
    // (Campanha.ultimoAviso) para todos os tipos: "número desconectado" e "limite do dia" se revezavam nele
    // e cada um voltava a sair a cada 10 minutos.
    const dia = agoraSP(this.agora()).data;
    let evento: string;
    if (!c.avisarSempre || tipo === "limite-dia") evento = dia;
    // "Número desconectado" é conferido a cada passo: com "avisar sempre", avisa de novo só se mudar QUAIS números caíram
    else if (tipo === "numero-caiu") evento = `${dia}|${detalhe}`;
    // Pausa, falhas seguidas e desconexão total acontecem uma vez em cada ocorrência: cada uma é um problema novo
    else evento = `${dia}|${this.agora().getTime()}`;
    if (!(await reservarAviso(c.usuarioId, `campanha|${campanhaId}|${tipo}|${evento}`))) return;
    await prisma.campanha.update({ where: { id: campanhaId }, data: { ultimoAviso: `${tipo}|${evento}` } });
    // No celular (app — decisão #99), só se o Celular deste tipo está ligado; o canal já foi decidido aqui (decisão #439)
    if (canais.celular) await enviarPush(c.usuarioId, texto, "/campanhas", { canalDecidido: true }).catch(() => undefined);
    if (!canais.whatsapp) return;
    // Número de avisos do usuário (tela Avisos — etapa 10b); sem ele, o WhatsApp do cadastro
    const numero = await numeroDeAvisos(c.usuario);
    if (!numero) return;
    await this.opcoes.notificar(numero, texto).catch((e) => this.log.warn({ e, campanhaId }, "aviso pelo WhatsApp não enviado"));
  }

  /**
   * Mensagem recebida de um lead (decisões #57 e #64):
   * marca a resposta; SAIR/PARAR/STOP → "Pediu para sair"; senão Novo → "Em conversa";
   * e tira o lead da fila das campanhas desse remetente.
   */
  async registrarResposta(usuarioId: string, telefone: string, texto: string) {
    // Com e sem o 9º dígito (decisão #127)
    const leads = await prisma.lead.findMany({ where: { usuarioId, telefone: { in: variantesTelefone(telefone) } } });
    if (!leads.length) return;
    const agora = this.agora();
    const sair = ehPedidoDeSair(texto); // palavra solta ou frase clara e curta (Módulo 5, A2)
    for (const l of leads) {
      await prisma.lead.update({
        where: { id: l.id },
        data: {
          ultimaRespostaEm: agora,
          ...(sair ? { status: StatusLead.PEDIU_SAIR, pediuSairEm: agora } : l.status === StatusLead.NOVO ? { status: StatusLead.EM_CONVERSA } : {}),
        },
      });
      await prisma.envio.updateMany({
        where: { leadId: l.id, status: StatusEnvio.PENDENTE, campanha: { status: { in: [StatusCampanha.EM_ANDAMENTO, StatusCampanha.PAUSADA, StatusCampanha.AGENDADA] } } },
        data: { status: StatusEnvio.PULADO, motivo: sair ? "Pediu para sair" : "Respondeu" },
      });
    }
    this.log.info({ usuarioId, sair }, "resposta de lead registrada");
  }
}

/** Meia-noite de hoje em São Paulo (UTC−3), como Date. */
function inicioDoDiaSP(agora: Date) {
  return new Date(`${agoraSP(agora).data}T00:00:00-03:00`);
}

/** Nome do número para os avisos: apelido, número ou "o número principal". */
function rotulo(n: { apelido: string; numero: string | null } | undefined, principal: boolean) {
  if (n?.apelido) return `o número "${n.apelido}"`;
  if (n?.numero) return `o número +${n.numero}`;
  return principal ? "o seu número principal" : "um dos seus números";
}
