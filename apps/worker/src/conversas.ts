// Conversas IA no serviço 24/7 (etapa 10 — decisões #75 e #92).
// Guarda as mensagens, e a IA responde o lead pelo WhatsApp do usuário: a qualquer hora, depois de 20 a 60 s
// com "digitando…", qualificando (Quente/Morno/Frio) e marcando o status na mesma chamada.
import { tempoDigitando } from "./digitacao.js";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "pino";
import { prisma, AutorMensagem, Cargo, Modulo, StatusAnuncio, StatusLead, StatusMaterial } from "@filapro/db";
import { pacoteAutomatico, PACOTE_ANUNCIOS, PACOTE_SDR } from "@filapro/db/src/pacotes.ts";
import { ehPedidoDeSair } from "@filapro/db/src/envio.ts";
import { reservarCodigos } from "@filapro/db/src/codigos.ts";
import { numeroDeAvisos, type TipoAviso } from "./avisos.js";
import { escolherNumero, numerosDoUsuario } from "./numeros.js";
import { variantesTelefone } from "./numero.js";
import { emManutencao } from "./manutencao.js";
import { ERRO_LEADS_PLATAFORMA, pontoLigado } from "./ia-plataforma.js";
import { ErroSemWhatsapp } from "./verificador-whatsapp.js";
import { ERRO_CONTA_SEM_ACESSO, motivoContaSemAcesso } from "./conta-acesso.js";
import { enviarPush, urlDoAviso } from "./push.js";
import { reservarAviso, limparChavesDeAviso } from "./aviso-unico.js";
import { canaisDoAviso } from "@filapro/db/src/avisos-tipos.ts";
import { lerTamanhoEstilo, proibidasUsadas, type EstiloConversa } from "@filapro/ia/src/estilo.ts";
import { MENSAGENS_RECENTES, resumirConversa, responderConversa, type MensagemConversa } from "@filapro/ia/src/conversa.ts";
import { podeEnviarArquivo, tipoAceitoPelaIA } from "@filapro/db/src/arquivos-ia.ts";
import { decidirNome, inicioDoDiaBrasilia, lerUsoNome, type UsoNome } from "@filapro/db/src/nome-lead.ts";
import { arquivosDoLead, type ArquivoIA } from "./arquivos-ia.js";
import { datasDosVinculos, decidir, gravarAtendimento, pedidoDoAtendimento, produtosReais, textoNovoDoLead, type ProdutoDaFicha } from "./atendimento-produto.js";
import { produtoPeloNome, type DecisaoAtendimento } from "@filapro/ia/src/atendimento.ts";
import { atualizarPerfilDoLead, nomeDoPerfil } from "./perfil-lead.js";
import { acharProduto, montarMateriaisPorProduto, type MaterialTexto, type ProdutoTexto } from "@filapro/ia/src/materiais.ts";
import { ErroIA } from "@filapro/ia/src/tipos.ts";
import type { Conteudo, Remetente } from "./disparos.js";
import type { AudioRecebido } from "./sessoes.js";
import { descreverAudio, guardarAudioRecebido, prepararAudio } from "./audio.js";

/** Ao reconectar, responde as mensagens de lead das últimas 48 horas que ficaram sem resposta. */
export const HORAS_RECONEXAO = 48;
/** Máximo padrão de respostas da IA por conversa por dia (decisão #92); o dono escolhe de 10 a 200 em Empresa | IA (decisão #272). */
export const MAX_IA_DIA = 30;
export const LIMITE_IA_MIN = 10;
export const LIMITE_IA_MAX = 200;
/** Limite da conta: valor da ficha dentro da faixa permitida; sem ficha, o padrão. */
export const limiteDaFicha = (v: unknown) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n >= LIMITE_IA_MIN && n <= LIMITE_IA_MAX ? n : MAX_IA_DIA; };
/** Histórico guardado por 365 dias (especificação, seção 10). */
export const DIAS_HISTORICO = 365;
/** O arquivo de um áudio da conversa (gravado ou recebido) é apagado depois disto; o balão fica "áudio expirado" (v1.125.0) */
export const DIAS_AUDIO = 30;
/** Quando o trecho fora do resumo passa disto, as mensagens mais antigas entram no resumo (economia). */
const RESUMIR_ACIMA = MENSAGENS_RECENTES + 8;

// ===== Resposta pendente (decisão #127, muda a #92): fica no banco e nunca é abandonada em silêncio =====
/** Espera antes de responder: 8–15 s, com teto de 30 s desde a 1ª mensagem do lead ainda sem resposta. */
export const ESPERA_MIN_MS = 8_000;
export const ESPERA_MAX_MS = 15_000;
export const TETO_ESPERA_MS = 30_000;
/** Varredura das respostas pendentes (pega o que um reinício ou reconexão deixou para trás). */
const VARREDURA_MS = 5_000;
/** WhatsApp desconectado na hora de responder: tenta de novo a cada 30 s; passou de 5 min, avisa o usuário. */
const REPETIR_SEM_WHATSAPP_MS = 30_000;
const AVISO_ESPERA_MS = 5 * 60_000;
/** Falhou (IA ou envio): tenta de novo depois de 10 s e de 30 s; na 3ª falha vai a mensagem reserva e o usuário é avisado. */
const ESPERA_TENTATIVA_MS = [10_000, 30_000];
export const MAX_TENTATIVAS = 3;
export const TEXTO_RESERVA = "Recebi sua mensagem! Já te respondo. 🙂";
/** Envio no WhatsApp que falhou: tenta de novo uma vez depois de 5 s. */
const REENVIO_MS = 5_000;

export const TEXTO_AUDIO = "Oi! No momento não consigo ouvir áudios por aqui. Pode me escrever, por favor? 🙂";
export const MOTIVO_ASSUMIDA = "Conversa assumida pelo usuário.";
export const MOTIVO_NAO_SEI = "A IA não soube responder. Confirme a informação com o lead e depois devolva a conversa para a IA.";
export const motivoLimite = (n: number) => `Limite de ${n} respostas da IA nesta conversa hoje.`;
export const MOTIVO_LIMITE = motivoLimite(MAX_IA_DIA);
/** Pausa feita pelo limite diário (qualquer valor do limite, inclusive textos antigos): é a única que volta sozinha. */
export const ehMotivoLimite = (m: string | null | undefined) => /^Limite de \d+ respostas da IA nesta conversa hoje\.$/.test(m ?? "");

export type Recebida = { texto: string; tipo: string; /** Endereço de origem (contato LID — decisão #129) */ jid?: string; baixarImagem?: () => Promise<{ tipo: string; base64: string } | null>; /** Nome do perfil do WhatsApp (decisão #283) */ nomePerfil?: string; /** Baixa a foto do perfil (decisão #283) */ buscarFoto?: () => Promise<Buffer | null>; /** Áudio recebido (v1.125.0) */ audio?: AudioRecebido };

/** Status que a IA pode trocar; os outros (venda concluída, pediu para sair, bloqueado) só o usuário muda. */
const STATUS_DA_IA: StatusLead[] = [StatusLead.NOVO, StatusLead.EM_CONVERSA, StatusLead.QUALIFICADO, StatusLead.OBJECAO];

const jidDe = (telefone: string) => `${telefone}@s.whatsapp.net`;
/** Para onde responder (decisão #129): o endereço de onde o lead escreveu (LID); se não houver, o telefone. */
const destinoDo = (lead: { telefone: string; jidWhatsapp?: string | null }) => lead.jidWhatsapp || jidDe(lead.telefone);
const inicioDoDiaSP = (d: Date) => new Date(`${new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10)}T00:00:00-03:00`);
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Atendente {
  /** Caminho rápido: um timer por lead para responder na hora certa (a garantia é o banco + a varredura). */
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private imagens = new Map<string, () => Promise<{ tipo: string; base64: string } | null>>();
  private limpeza: ReturnType<typeof setInterval> | null = null;
  /** Leads sendo respondidos agora: um lead nunca recebe duas respostas ao mesmo tempo (decisão #127). */
  private emResposta = new Set<string>();
  /** Tarefas depois da resposta (resumo da conversa), para os testes esperarem. */
  private emSegundoPlano = 0;

  constructor(
    private remetente: Remetente,
    private log: Logger,
    private opcoes: {
      pastaArquivos: string;
      /** Teste "o número tem WhatsApp?" dos leads de anúncios, antes de cadastrar (decisão #213) */
      verificador?: { verificar(usuarioId: string, telefones: string[]): Promise<Map<string, boolean>> };
      notificar?: (para: string, texto: string) => Promise<unknown>;
      /** Espera antes de responder (padrão 8–15 s — decisão #127). Nos testes, 0. */
      esperaMs?: () => number;
      /** Espera entre tentativas que falharam (padrão 10 s e 30 s). Nos testes, curta. */
      esperaTentativaMs?: (tentativa: number) => number;
      /** Espera antes de reenviar no WhatsApp (padrão 5 s). */
      reenvioMs?: number;
      agora?: () => Date;
      /** Avisos com liga/desliga e resumo (etapa 10b) */
      avisos?: { avisar(tipo: TipoAviso, donoId: string, texto: string, chave?: string): Promise<void> };
    },
  ) {}

  private agora() { return this.opcoes.agora?.() ?? new Date(); }
  private emAtendimento = new Set<string>();
  private varredura: ReturnType<typeof setInterval> | null = null;
  private varreduraPendentes: ReturnType<typeof setInterval> | null = null;
  private avisar(tipo: TipoAviso, donoId: string, texto: string, chave?: string) {
    return this.opcoes.avisos?.avisar(tipo, donoId, texto, chave).catch((e) => this.log.warn({ e }, "aviso não registrado"));
  }
  private espera() { return this.opcoes.esperaMs?.() ?? ESPERA_MIN_MS + Math.random() * (ESPERA_MAX_MS - ESPERA_MIN_MS); }
  private esperaTentativa(n: number) { return this.opcoes.esperaTentativaMs?.(n) ?? ESPERA_TENTATIVA_MS[n - 1] ?? 30_000; }

  iniciar() {
    void this.limparAntigas();
    this.limpeza = setInterval(() => void this.limparAntigas(), 24 * 3600_000);
    // Leads de anúncios que não foram atendidos na hora (serviço fora, WhatsApp desconectado)
    this.varredura = setInterval(() => { void this.varrerAnuncios().catch((e) => this.log.error({ e }, "falha na varredura de anúncios")); void this.retomarPausadasPeloLimite().catch((e) => this.log.error({ e }, "falha ao retomar pausas pelo limite")); }, 60_000);
    // Respostas pendentes (decisão #127): começa já, para responder o que ficou para trás no reinício
    void this.varrerPendentes().catch((e) => this.log.error({ e }, "falha na varredura de respostas pendentes"));
    this.varreduraPendentes = setInterval(() => void this.varrerPendentes().catch((e) => this.log.error({ e }, "falha na varredura de respostas pendentes")), VARREDURA_MS);
  }
  parar() {
    if (this.limpeza) clearInterval(this.limpeza);
    if (this.varredura) clearInterval(this.varredura);
    if (this.varreduraPendentes) clearInterval(this.varreduraPendentes);
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
  }

  /** Apaga as mensagens com mais de 365 dias. */
  async limparAntigas() {
    const limite = new Date(this.agora().getTime() - DIAS_HISTORICO * 86400_000);
    const r = await prisma.mensagem.deleteMany({ where: { criadoEm: { lt: limite } } }).catch(() => ({ count: 0 }));
    // Histórico do suporte também fica 365 dias (decisão #102)
    await prisma.suporteMensagem.deleteMany({ where: { criadoEm: { lt: limite } } }).catch(() => undefined);
    // Interessados que não compraram ficam 180 dias (decisão #104)
    await prisma.interessado.deleteMany({ where: { ultimaMensagemEm: { lt: new Date(this.agora().getTime() - 180 * 86400_000) } } }).catch(() => undefined);
    // Logs ficam 90 dias (decisão #99)
    await prisma.log.deleteMany({ where: { criadoEm: { lt: new Date(this.agora().getTime() - 90 * 86400_000) } } }).catch(() => undefined);
    // Chaves da trava de avisos ficam 30 dias (decisão #422)
    await limparChavesDeAviso(this.agora()).catch(() => undefined);
    if (r.count) this.log.info({ apagadas: r.count }, "mensagens com mais de 365 dias apagadas");
    await this.expirarAudios().catch((e) => this.log.warn({ e }, "falha ao apagar áudios vencidos"));
  }

  /** Apaga os arquivos de áudio com mais de 30 dias (só os da conversa: `efemero`). A mensagem fica no histórico, sem o arquivo. */
  async expirarAudios() {
    const vencidos = await prisma.arquivo.findMany({ where: { efemero: true, criadoEm: { lt: new Date(this.agora().getTime() - DIAS_AUDIO * 86400_000) } }, select: { id: true }, take: 500 });
    for (const a of vencidos) {
      await rm(join(this.opcoes.pastaArquivos, a.id), { force: true });
      await prisma.mensagem.updateMany({ where: { arquivoId: a.id }, data: { arquivoId: null } });
      await prisma.sdrConversa.updateMany({ where: { arquivoId: a.id }, data: { arquivoId: null } });
      await prisma.arquivo.delete({ where: { id: a.id } }).catch(() => undefined);
    }
    if (vencidos.length) this.log.info({ apagados: vencidos.length }, "áudios com mais de 30 dias apagados");
  }

  /** Mensagem de campanha enviada: entra no histórico da conversa. */
  async registrarCampanha(leadId: string | null, conteudo: Conteudo, arquivoId?: string | null, sessaoId?: string, waId?: string) {
    if (!leadId) return;
    const tipo = conteudo.anexo ? tipoDoArquivo(conteudo.anexo.tipo) : "texto";
    await prisma.mensagem.create({ data: { leadId, autor: AutorMensagem.CAMPANHA, texto: conteudo.texto, tipo, arquivoId: arquivoId ?? null, arquivoNome: conteudo.anexo?.nome ?? null, sessaoId: sessaoId ?? null, ...(waId ? { waId, entrega: 1 } : {}) } });
    await prisma.lead.update({ where: { id: leadId }, data: { ultimaMensagemEm: this.agora(), ...(sessaoId ? { sessaoId } : {}) } }).catch(() => undefined);
  }

  /**
   * Mensagem recebida de um contato pelo número `sessaoId` do usuário `usuarioId`.
   * Quem não é lead é ignorado (decisão #92, item 9). A conversa continua pelo número que recebeu (decisão #79).
   * O lead é achado também com ou sem o 9º dígito (decisão #127).
   */
  async receber(sessaoId: string, usuarioId: string, telefone: string, r: Recebida) {
    const lead = await prisma.lead.findFirst({ where: { usuarioId, telefone: { in: variantesTelefone(telefone) } }, include: { usuario: { include: { empresa: true } } } });
    if (!lead) {
      this.log.info({ sessaoId, tel: mascarar(telefone) }, "mensagem de quem não é lead: ignorada");
      return;
    }
    const agora = this.agora();
    const audioGuardado = r.tipo === "audio" && r.audio ? await guardarAudioRecebido(usuarioId, r.audio, this.opcoes.pastaArquivos, this.log) : null;
    const msgRecebida = await prisma.mensagem.create({
      data: {
        leadId: lead.id, autor: AutorMensagem.LEAD, texto: r.texto, tipo: r.tipo, sessaoId,
        ...(r.tipo === "audio" && r.audio ? { voz: r.audio.voz, audioSeg: r.audio.segundos || null, arquivoId: audioGuardado?.arquivoId ?? null, arquivoNome: audioGuardado?.nome ?? null } : {}),
      },
    });
    // Guarda o endereço de onde ele escreveu: contato LID recebe a resposta nesse endereço (decisão #129)
    const jidWhatsapp = r.jid ?? null;
    await prisma.lead.update({ where: { id: lead.id }, data: { ultimaMensagemEm: agora, naoLidas: { increment: 1 }, sessaoId, jidWhatsapp } });
    lead.sessaoId = sessaoId;
    lead.jidWhatsapp = jidWhatsapp;
    // Perfil do WhatsApp (decisão #283): preenche o nome em branco e guarda a foto. Em segundo plano, não atrasa o atendimento.
    void atualizarPerfilDoLead(lead, { nomePerfil: r.nomePerfil, buscarFoto: r.buscarFoto }, { pastaArquivos: this.opcoes.pastaArquivos, log: this.log, agora: () => this.agora() });
    // O aviso "lead respondeu" e a IA já usam o nome novo (a gravação no banco acontece em paralelo)
    if (!lead.nome.trim()) lead.nome = nomeDoPerfil(r.nomePerfil);

    // SAIR/PARAR/STOP/CANCELAR/REMOVER e mensagens vazias não chamam a IA (decisões #75 e #83)
    if (ehPedidoDeSair(r.texto)) { this.log.info({ leadId: lead.id }, "IA não chamada: pediu para sair"); return; }
    const motivo = !(await pontoLigado("LEADS")) ? "IA desligada pela plataforma" : motivoContaSemAcesso(lead.usuario, this.agora()) ? "conta sem acesso" : !lead.usuario.iaConversas ? "IA desligada na conta" : lead.iaPausada ? `conversa pausada (${lead.iaPausaMotivo ?? "sem motivo"})` : lead.status === StatusLead.PEDIU_SAIR ? "pediu para sair" : null;
    // Aviso "lead respondeu" (decisão #81), exceto SAIR/PARAR/STOP/CANCELAR/REMOVER
    const trecho = r.texto.trim() ? `"${r.texto.trim().slice(0, 120)}"` : r.tipo === "audio" ? "(áudio)" : r.tipo === "imagem" ? "(imagem)" : `(${r.tipo})`;
    // Áudio (decisão #439): o dono recebe só o aviso "lead mandou áudio" (sai quando a IA pede para ele escrever).
    // Por isso a chave do "lead respondeu" desta mensagem é reservada para o dono: o Avisador pula só ele e o Admin da Empresa
    // continua recebendo o "respondeu" (ele não recebe o aviso de áudio). Se o dono desligou os dois canais do aviso de áudio,
    // ou a IA não vai atender (então o aviso de áudio não sai), o "lead respondeu" sai normalmente. Ninguém deixa de saber.
    if (r.tipo === "audio" && !motivo) {
      const audio = await canaisDoAviso(lead.usuarioId, "audio");
      if (audio.whatsapp || audio.celular) await reservarAviso(lead.usuarioId, `respondeu|${msgRecebida.id}`);
    }
    void this.avisar("RESPONDEU", lead.usuarioId, `💬 ${nomeDo(lead)} respondeu: ${trecho}`, `respondeu|${msgRecebida.id}`);
    if (motivo) { this.log.info({ leadId: lead.id, motivo }, "IA não chamada"); return; }
    if (!r.texto.trim() && r.tipo !== "imagem" && r.tipo !== "audio") { this.log.info({ leadId: lead.id, tipo: r.tipo }, "IA não chamada: mensagem sem texto"); return; }
    if (r.tipo === "imagem" && r.baixarImagem) this.imagens.set(lead.id, r.baixarImagem);
    // Várias mensagens seguidas viram uma resposta só: o relógio recomeça a cada mensagem, até o teto
    await this.marcarPendente(lead.id);
  }

  /** Marca a resposta como pendente no banco (decisão #127) e programa o timer do caminho rápido. */
  private async marcarPendente(leadId: string) {
    const agora = this.agora();
    const l = await prisma.lead.findUnique({ where: { id: leadId }, select: { respostaPendenteDesde: true } });
    if (!l) return;
    const desde = l.respostaPendenteDesde ?? agora;
    const quando = new Date(Math.min(agora.getTime() + this.espera(), desde.getTime() + TETO_ESPERA_MS));
    await prisma.lead.update({
      where: { id: leadId },
      data: {
        respostaPendenteDesde: desde, responderEm: quando, pendenteVersao: { increment: 1 },
        // Pendência nova: zera as tentativas e o aviso de espera
        ...(l.respostaPendenteDesde ? {} : { tentativasResposta: 0, avisoEsperaEm: null }),
      },
    });
    this.log.info({ leadId, emMs: quando.getTime() - agora.getTime() }, "resposta agendada");
    this.programar(leadId, quando);
  }

  /** Timer do caminho rápido (se o serviço reiniciar, a varredura pega pelo banco). */
  private programar(leadId: string, quando: Date) {
    clearTimeout(this.timers.get(leadId));
    this.timers.set(leadId, setTimeout(() => {
      this.timers.delete(leadId);
      void this.processar(leadId);
    }, Math.max(0, quando.getTime() - this.agora().getTime())));
  }

  /** Respostas pendentes que já passaram da hora e não têm timer neste processo (reinício, reconexão): Quente primeiro. */
  async varrerPendentes() {
    const vencidas = await prisma.lead.findMany({
      where: { responderEm: { lte: this.agora() } },
      select: { id: true, qualificacao: true, responderEm: true },
      orderBy: { responderEm: "asc" },
      take: 50,
    });
    vencidas.sort((a, b) => (a.qualificacao === "QUENTE" ? 0 : 1) - (b.qualificacao === "QUENTE" ? 0 : 1));
    for (const v of vencidas) {
      if (this.timers.has(v.id) || this.emResposta.has(v.id)) continue;
      void this.processar(v.id);
    }
  }

  /** Para os testes: respostas agendadas, em andamento e tarefas depois da resposta. */
  pendentes() { return this.timers.size + this.emResposta.size + this.emSegundoPlano; }

  /** Número por onde falar com o lead (o da conversa; senão o principal; senão outro conectado). */
  private numeroDo(lead: { usuarioId: string; sessaoId: string | null }, preferido?: string | null) {
    return escolherNumero((id) => this.remetente.conectado(id), lead.usuarioId, preferido === undefined ? lead.sessaoId : preferido);
  }

  /** Envia como a empresa. Falha no WhatsApp: tenta de novo uma vez depois de 5 s (decisão #127); falhando de novo, lança o erro. */
  private async enviarComoEmpresa(lead: { id: string; usuarioId: string; telefone: string; sessaoId: string | null; jidWhatsapp?: string | null }, texto: string, autor: AutorMensagem, preferido?: string | null) {
    const numero = await this.numeroDo(lead, preferido);
    if (!numero) {
      this.log.warn({ leadId: lead.id }, "WhatsApp desconectado: resposta não enviada");
      return false;
    }
    const jid = destinoDo(lead);
    await this.remetente.digitando(numero, jid, tempoDigitando(texto, Math.random(), 8_000)); // proporcional ao texto, com variação (decisão #362)
    const inicio = Date.now();
    let waId: string | undefined;
    try {
      waId = (await this.remetente.enviar(numero, jid, { texto })) || undefined;
    } catch (e) {
      this.log.warn({ leadId: lead.id, numero, e: e instanceof Error ? e.message : String(e) }, "envio falhou: tentando de novo");
      await dormir(this.opcoes.reenvioMs ?? REENVIO_MS);
      waId = (await this.remetente.enviar(numero, jid, { texto })) || undefined;
    }
    this.log.info({ leadId: lead.id, numero, para: lead.jidWhatsapp ? "lid" : "numero", ms: Date.now() - inicio }, "mensagem enviada ao lead");
    await prisma.mensagem.create({ data: { leadId: lead.id, autor, texto, sessaoId: numero, ...(waId ? { waId, entrega: 1 } : {}) } });
    await prisma.lead.update({ where: { id: lead.id }, data: { ultimaMensagemEm: this.agora(), sessaoId: numero } });
    return true;
  }

  /** Responde um lead com resposta pendente. Nunca dois ao mesmo tempo para o mesmo lead (decisão #127). */
  async processar(leadId: string) {
    if (this.emResposta.has(leadId)) {
      // Já está respondendo (chegou mensagem nova no meio): tenta de novo logo depois
      this.programar(leadId, new Date(this.agora().getTime() + 1_000));
      return;
    }
    this.emResposta.add(leadId);
    try {
      await this.processarAgora(leadId);
    } catch (e) {
      this.log.error({ e, leadId }, "falha ao responder lead");
    } finally {
      this.emResposta.delete(leadId);
    }
  }

  private async processarAgora(leadId: string) {
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, include: { usuario: { include: { empresa: true } } } });
    if (!lead?.respostaPendenteDesde) return;
    const versao = lead.pendenteVersao;
    const agora = this.agora();
    /** Fecha a pendência, se nenhuma mensagem nova chegou enquanto respondia (senão a próxima rodada responde). */
    const fechar = (extra: Record<string, unknown> = {}) => prisma.lead.updateMany({
      where: { id: leadId, pendenteVersao: versao },
      data: { respostaPendenteDesde: null, responderEm: null, tentativasResposta: 0, avisoEsperaEm: null, ...extra },
    });
    const reagendar = async (ms: number, extra: Record<string, unknown> = {}) => {
      const quando = new Date(agora.getTime() + ms);
      await prisma.lead.update({ where: { id: leadId }, data: { responderEm: quando, ...extra } });
      this.programar(leadId, quando);
    };

    const motivo = !(await pontoLigado("LEADS")) ? "IA desligada pela plataforma" : motivoContaSemAcesso(lead.usuario, this.agora()) ? "conta sem acesso" : !lead.usuario.iaConversas ? "IA desligada na conta" : lead.iaPausada ? `conversa pausada (${lead.iaPausaMotivo ?? "sem motivo"})` : lead.status === StatusLead.PEDIU_SAIR ? "pediu para sair" : null;
    if (motivo) {
      this.log.info({ leadId, motivo }, "resposta pendente cancelada");
      await fechar();
      // Áudio (decisão #439): o "lead respondeu" dele ficou guardado para o aviso de áudio, que agora não vai sair
      // (a IA parou de atender durante a espera). Então o dono recebe o "lead respondeu" aqui. Ninguém deixa de saber.
      const ultima = await prisma.mensagem.findFirst({ where: { leadId, autor: AutorMensagem.LEAD }, orderBy: { criadoEm: "desc" }, select: { id: true, tipo: true } });
      if (ultima?.tipo === "audio") {
        const audio = await canaisDoAviso(lead.usuarioId, "audio");
        if (audio.whatsapp || audio.celular) await this.avisarUsuario(lead.usuario, "respondeu", `💬 ${nomeDo(lead)} respondeu: (áudio)`, `respondeu-audio|${ultima.id}`);
      }
      return;
    }
    // Atualização em andamento (decisão #103): a resposta fica guardada e sai depois
    if (await emManutencao()) { await reagendar(this.espera()); return; }
    // WhatsApp desconectado: continua aguardando; passou de 5 min, avisa o usuário uma vez
    if (!(await this.numeroDo(lead))) {
      const esperando = agora.getTime() - lead.respostaPendenteDesde.getTime();
      this.log.warn({ leadId, esperandoMs: esperando }, "WhatsApp desconectado: lead aguardando resposta");
      const avisar = esperando >= AVISO_ESPERA_MS && !lead.avisoEsperaEm;
      await reagendar(REPETIR_SEM_WHATSAPP_MS, avisar ? { avisoEsperaEm: agora } : {});
      if (avisar) {
        const n = await prisma.lead.count({ where: { usuarioId: lead.usuarioId, respostaPendenteDesde: { not: null } } });
        // 1 aviso por desconexão (decisão #439), não 1 por lead: a chave é a desconexão do WhatsApp do dono
        await this.avisarUsuario(lead.usuario, "leads-esperando", `⚠️ FilaPro Leads: seu WhatsApp está desconectado e ${n} ${n === 1 ? "lead aguarda" : "leads aguardam"} resposta da IA. Abra FilaPro Leads → WhatsApp para reconectar.`, `leads-esperando|${await this.chaveDesconexao(lead.usuarioId)}`);
      }
      return;
    }

    // Última mensagem do lead: áudio a IA não ouve (decisão #92, item 8)
    const ultimaDoLead = await prisma.mensagem.findFirst({ where: { leadId, autor: AutorMensagem.LEAD }, orderBy: { criadoEm: "desc" }, select: { id: true, tipo: true } });
    if (ultimaDoLead?.tipo === "audio") {
      try {
        if (await this.enviarComoEmpresa(lead, TEXTO_AUDIO, AutorMensagem.IA)) {
          await fechar();
          await this.avisarUsuario(lead.usuario, "audio", `🎤 FilaPro Leads: o lead ${nomeDo(lead)} mandou um áudio. A IA pediu para ele escrever; se preferir, ouça no seu WhatsApp.`, `audio|${ultimaDoLead.id}`);
        }
      } catch (e) {
        await this.falhou(lead, "o envio no WhatsApp falhou", e, reagendar, fechar);
      }
      return;
    }

    // Limite de 30 respostas da IA por conversa por dia: pausa e avisa (decisão #92, item 12)
    const limite = await this.limiteDaConta(lead.usuario);
    const hoje = await prisma.mensagem.count({ where: { leadId, autor: AutorMensagem.IA, criadoEm: { gte: inicioDoDiaSP(agora) } } });
    if (hoje >= limite) {
      await fechar({ iaPausada: true, iaPausaMotivo: motivoLimite(limite) });
      await this.avisarUsuario(lead.usuario, "ia-limite", `⏸️ FilaPro Leads: a IA parou de responder ${nomeDo(lead)} hoje (limite de ${limite} respostas). Ela volta sozinha amanhã; para continuar agora, abra Conversas IA e devolva a conversa.`, `limite-ia|${lead.id}|${inicioDoDiaSP(agora).getTime()}`);
      return;
    }

    // Contexto enxuto: ficha (cache) + resumo + últimas mensagens (decisão #75). O resumo novo é feito depois de responder.
    const quem = { empresaId: lead.empresaId, usuarioId: lead.usuarioId };
    const ficha = await fichaDoUsuario(lead.usuario);
    const recentes = (await prisma.mensagem.findMany({ where: { leadId }, orderBy: { criadoEm: "desc" }, take: MENSAGENS_RECENTES })).reverse();
    const baixar = this.imagens.get(leadId);
    const imagem = baixar ? await baixar().catch(() => null) : null;

    const informado = await produtoInformadoDoLead(leadId);
    // Arquivos que a IA pode oferecer (decisão #250): do produto do lead (ou, sem vínculo, o que ele citar)
    const textoDoLead = recentes.filter((m) => m.autor === AutorMensagem.LEAD).slice(-5).map((m) => m.texto).join("\n");
    // Recepção ou atendimento por produto (decisão #452): a regra decide antes de chamar a IA
    const decisao = decidir(ficha, lead, await datasDosVinculos(leadId), textoNovoDoLead(recentes));
    let r, arq, dec: DecisaoAtendimento;
    const inicio = Date.now();
    this.log.info({ leadId, tentativa: lead.tentativasResposta + 1, atendimento: decisao.modo }, "IA: início");
    try {
      ({ r, arq, dec } = await responderNoAtendimento(
        ficha, decisao, recentes,
        { ficha: ficha.texto, comoQualificar: ficha.comoQualificar, scriptAtendimento: ficha.scriptAtendimento, estilo: ficha.estilo, resumo: lead.resumoConversa, ...(await nomeParaIA(lead.id, lead.nome, ficha.usoNomeLead)), recentes: recentes.map(paraIA), imagem: imagem ?? undefined },
        { produtoId: lead.produtoId, anuncioId: lead.produtoAnuncioId, informado, textoArquivos: textoDoLead },
        quem,
      ));
    } catch (e) {
      this.log.warn({ leadId, ms: Date.now() - inicio, msg: e instanceof Error ? e.message : String(e), bruto: e instanceof ErroIA ? e.bruto : undefined }, "IA não respondeu");
      await this.falhou(lead, "a IA não respondeu", e, reagendar, fechar);
      return;
    }
    this.log.info({ leadId, ms: Date.now() - inicio }, "IA: fim");
    // Pode ter sido assumida enquanto a IA pensava
    const agoraLead = await prisma.lead.findUnique({ where: { id: leadId }, select: { iaPausada: true } });
    if (!agoraLead || agoraLead.iaPausada) { await fechar(); return; }
    // Horário da troca de produto (decisão #452): antes do envio, para a marca ficar entre a mensagem do lead e a resposta do novo produto
    const momentoTroca = this.agora();
    try {
      if (!(await this.enviarComoEmpresa(lead, r.resposta, AutorMensagem.IA))) { await reagendar(REPETIR_SEM_WHATSAPP_MS); return; }
    } catch (e) {
      await this.falhou(lead, "o envio no WhatsApp falhou", e, reagendar, fechar);
      return;
    }
    this.imagens.delete(leadId);

    // Fecha a pendência (se chegou mensagem nova enquanto respondia, ela continua para a próxima rodada)
    await fechar();
    // Produto em atendimento (decisão #452): grava a troca e, se nenhum produto serviu, avisa o dono 1 vez por lead
    await this.depoisDoAtendimento(lead, dec, r.nenhumProdutoServe, ficha, momentoTroca);
    await prisma.lead.update({
      where: { id: leadId },
      data: { qualificacao: r.temperatura, qualificacaoMotivo: r.motivo || null, qualificacaoEm: this.agora(), ...(STATUS_DA_IA.includes(lead.status) ? { status: r.status as StatusLead } : {}) },
    });
    // Aviso de lead Quente (decisão #81): só quando passa a ser Quente
    if (r.temperatura === "QUENTE" && lead.qualificacao !== "QUENTE") {
      void this.avisar("QUENTE", lead.usuarioId, `🔥 Lead Quente: ${nomeDo(lead)}${r.motivo ? ` — ${r.motivo}` : ""}`, `quente|${recentes.filter((m) => m.autor === AutorMensagem.LEAD).at(-1)?.id ?? lead.id}`);
    }
    // Arquivo pedido pela IA (decisão #250): depois do texto; a falha não repete o texto
    if (r.enviarArquivo) {
      const statusNovo = STATUS_DA_IA.includes(lead.status) ? r.status : lead.status;
      await this.enviarArquivoDaIA(lead, r.enviarArquivo, arq, { qualificacao: r.temperatura, status: statusNovo, pedidoDoLead: r.pedidoDoLead });
    }
    // Não soube responder: NÃO pausa mais (decisão #127); a IA disse que vai confirmar e seguiu a qualificação. Só avisa.
    // Decisão #422: cada mensagem do lead avisa só 1 vez. Se o lead perguntar de novo e a IA não souber, avisa da nova mensagem.
    if (r.naoSei) {
      const idDaPergunta = recentes.filter((m) => m.autor === AutorMensagem.LEAD).at(-1)?.id;
      // "Reserva" o aviso desta mensagem de forma atômica: só quem ainda não avisou dela envia
      const reservou = idDaPergunta
        ? await prisma.lead.updateMany({ where: { id: leadId, OR: [{ avisoNaoSeiMensagemId: null }, { avisoNaoSeiMensagemId: { not: idDaPergunta } }] }, data: { avisoNaoSeiMensagemId: idDaPergunta } })
        : { count: 1 };
      if (reservou.count > 0) {
        await this.avisarUsuario(lead.usuario, "ia-nao-sabe", `❓ FilaPro Leads: o lead ${nomeDo(lead)} perguntou algo que a IA não sabe responder. A IA disse que vai confirmar e seguiu a conversa. Abra Conversas IA para responder.`, idDaPergunta ? `nao-sei|${idDaPergunta}` : undefined);
      }
    }
    // Resumo da conversa depois de responder (não atrasa a resposta)
    this.emSegundoPlano++;
    void this.atualizarResumo(leadId, lead.resumoConversa, lead.resumidoAte, quem).finally(() => { this.emSegundoPlano--; });
  }

  /**
   * Depois de responder (decisão #452): grava o produto em atendimento e a troca; se a recepção concluiu que nenhum produto serve,
   * avisa o dono 1 vez por lead (aviso "Lead sem produto", liga/desliga em Avisos).
   */
  private async depoisDoAtendimento(
    lead: { id: string; nome: string; telefone: string; produtoAtendimentoId: string | null; usuario: { id: string; cargo: Cargo; whatsapp: string | null; numeroAvisos: string | null } },
    dec: DecisaoAtendimento,
    nenhumServe: boolean,
    ficha: Awaited<ReturnType<typeof fichaDoUsuario>>,
    momento: Date,
  ) {
    try {
      await gravarAtendimento(lead, dec, ficha, momento);
      if (dec.modo === "recepcao" && nenhumServe) {
        const reservou = await prisma.lead.updateMany({ where: { id: lead.id, avisoSemProdutoEm: null }, data: { avisoSemProdutoEm: this.agora() } });
        if (reservou.count > 0) await this.avisarUsuario(lead.usuario, "sem-produto", `🧭 FilaPro Leads: nenhum produto serviu para ${nomeDo(lead)}. A IA perguntou o perfil (o que procura, região e faixa de valor) e disse que um consultor vai entrar em contato. Abra Conversas IA.`, `sem-produto|${lead.id}`);
      }
    } catch (e) {
      this.log.warn({ leadId: lead.id, e }, "produto em atendimento não gravado");
    }
  }

  /**
   * Envia o arquivo que a IA escolheu (decisão #250), se o id está na lista permitida do lead e a trava do sistema deixar
   * (4 mensagens do lead + Morno/Quente/Qualificado, ou pedido do lead; até 2 por dia). Falha no envio só vai para o log: não repete o texto
   * e não conta no limite. Devolve o motivo quando não envia.
   */
  private async enviarArquivoDaIA(
    lead: { id: string; usuarioId: string; telefone: string; sessaoId: string | null; jidWhatsapp?: string | null },
    arquivoProdutoId: string,
    arq: { oferecer: ArquivoIA[]; permitidos: Set<string> },
    estado: { qualificacao: string; status: string; pedidoDoLead: boolean },
  ) {
    const item = arq.oferecer.find((a) => a.id === arquivoProdutoId);
    if (!item) { this.log.warn({ leadId: lead.id }, "arquivo da IA ignorado: id fora da lista"); return; }
    if (!arq.permitidos.has(item.id)) { this.log.info({ leadId: lead.id, arquivo: item.nome }, "arquivo da IA não enviado: produto do lead não confirmado"); return; }
    const t = await this.travaDoArquivo(lead.id, estado);
    if (!t.pode) { this.log.info({ leadId: lead.id, arquivo: item.nome, motivo: t.motivo }, "arquivo da IA não enviado (trava)"); return; }
    const caminho = join(this.opcoes.pastaArquivos, item.arquivoId);
    if (!existsSync(caminho)) { this.log.warn({ leadId: lead.id, arquivo: item.nome }, "arquivo da IA não enviado: arquivo não está no serviço"); return; }
    // Sai pelo mesmo número da conversa (a resposta de texto acabou de gravar o número usado)
    const atual = await prisma.lead.findUnique({ where: { id: lead.id }, select: { sessaoId: true } });
    const numero = await this.numeroDo({ ...lead, sessaoId: atual?.sessaoId ?? lead.sessaoId });
    if (!numero) { this.log.warn({ leadId: lead.id }, "arquivo da IA não enviado: WhatsApp desconectado"); return; }
    let waIdArquivo: string | undefined;
    try {
      // Sem legenda: o texto da resposta, logo antes, já avisou o que está sendo enviado
      waIdArquivo = (await this.remetente.enviar(numero, destinoDo(lead), { texto: "", anexo: { caminho, tipo: item.tipo, nome: item.nome } })) || undefined;
    } catch (e) {
      this.log.warn({ leadId: lead.id, arquivo: item.nome, e: e instanceof Error ? e.message : String(e) }, "arquivo da IA: envio falhou (o texto não é repetido)");
      return;
    }
    await prisma.mensagem.create({ data: { leadId: lead.id, autor: AutorMensagem.IA, texto: `A IA enviou: ${item.nome}`, tipo: tipoDoArquivo(item.tipo), arquivoId: item.arquivoId, arquivoNome: item.nome, sessaoId: numero, ...(waIdArquivo ? { waId: waIdArquivo, entrega: 1 } : {}) } });
    await prisma.lead.update({ where: { id: lead.id }, data: { ultimaMensagemEm: this.agora(), sessaoId: numero } });
    this.log.info({ leadId: lead.id, arquivo: item.nome }, "arquivo enviado pela IA");
  }

  /** A trava do sistema para o arquivo (decisão #250): conta as mensagens do lead e os arquivos que a IA já enviou hoje. */
  private async travaDoArquivo(leadId: string, estado: { qualificacao: string; status: string; pedidoDoLead: boolean }) {
    const [mensagensDoLead, enviadosHoje] = await Promise.all([
      prisma.mensagem.count({ where: { leadId, autor: AutorMensagem.LEAD } }),
      prisma.mensagem.count({ where: { leadId, autor: AutorMensagem.IA, arquivoId: { not: null }, criadoEm: { gte: inicioDoDiaSP(this.agora()) } } }),
    ]);
    return podeEnviarArquivo({ mensagensDoLead, qualificacao: estado.qualificacao, status: estado.status, enviadosHoje, pedidoDoLead: estado.pedidoDoLead });
  }

  /** Falha da IA ou do envio: tenta de novo (10 s, 30 s); na 3ª, manda a mensagem reserva e avisa o usuário (decisão #127). */
  private async falhou(
    lead: { id: string; tentativasResposta: number; usuarioId: string; telefone: string; sessaoId: string | null; nome: string; usuario: { id: string; cargo: Cargo; whatsapp: string | null; numeroAvisos: string | null } },
    oque: string, e: unknown,
    reagendar: (ms: number, extra?: Record<string, unknown>) => Promise<void>,
    fechar: () => Promise<unknown>,
  ) {
    const tentativa = lead.tentativasResposta + 1;
    this.log.warn({ leadId: lead.id, tentativa, msg: e instanceof Error ? e.message : String(e) }, "resposta falhou");
    if (tentativa < MAX_TENTATIVAS) {
      await reagendar(this.esperaTentativa(tentativa), { tentativasResposta: tentativa });
      return;
    }
    let reserva = false;
    try { reserva = await this.enviarComoEmpresa(lead, TEXTO_RESERVA, AutorMensagem.IA); } catch { reserva = false; }
    await fechar();
    // A mensagem do lead que ficou sem resposta identifica o acontecimento (decisão #422)
    const ultimaDoLeadId = (await prisma.mensagem.findFirst({ where: { leadId: lead.id, autor: AutorMensagem.LEAD }, orderBy: { criadoEm: "desc" }, select: { id: true } }))?.id;
    this.log.error({ leadId: lead.id, reserva }, "resposta desistida depois de 3 tentativas: usuário avisado");
    await this.avisarUsuario(lead.usuario, "ia-falhou", `⚠️ FilaPro Leads: ${oque} para ${nomeDo(lead)} depois de ${MAX_TENTATIVAS} tentativas.${reserva ? ` O lead recebeu: "${TEXTO_RESERVA}"` : ""} Abra Conversas IA para responder.`, `falha-ia|${ultimaDoLeadId ?? lead.id}`);
  }

  /** Coloca no resumo as mensagens que ficaram fora da janela recente. */
  private async atualizarResumo(leadId: string, resumo: string, resumidoAte: Date | null, quem: { empresaId: string | null; usuarioId: string }) {
    const fora = await prisma.mensagem.findMany({ where: { leadId, ...(resumidoAte ? { criadoEm: { gt: resumidoAte } } : {}) }, orderBy: { criadoEm: "asc" } });
    if (fora.length <= RESUMIR_ACIMA) return;
    const antigas = fora.slice(0, fora.length - MENSAGENS_RECENTES);
    try {
      const novo = await resumirConversa(resumo, antigas.map(paraIA), quem);
      await prisma.lead.update({ where: { id: leadId }, data: { resumoConversa: novo, resumidoAte: antigas.at(-1)!.criadoEm } });
    } catch (e) {
      this.log.warn({ leadId, e }, "resumo da conversa não atualizado");
    }
  }

  /** Mensagem escrita pelo usuário na tela Conversas IA (com ou sem arquivo). Assume a conversa. */
  /** Testes por hora de cada usuário na tela Empresa | IA (cada um gasta IA) */
  private testes = new Map<string, number[]>();

  /**
   * "Testar pergunta" da tela Empresa | IA (decisão #244): o que a IA do Conversas IA responderia a esta pergunta, com o script, a ficha e os
   * materiais da conta, e quais materiais ela usou. Não cria lead nem conversa e não avisa ninguém, mas usa IA.
   */
  async testar(usuarioId: string, pergunta: string, produtoId: string | null = null, produtoAnuncioId: string | null = null) {
    const texto = pergunta.trim().slice(0, 1000);
    if (!texto) return { ok: false as const, mensagem: "Escreva uma pergunta." };
    const agora = Date.now();
    const usados = (this.testes.get(usuarioId) ?? []).filter((t) => agora - t < 3_600_000);
    if (usados.length >= 20) return { ok: false as const, mensagem: `Limite de 20 testes por hora. Tente de novo em ${Math.ceil((3_600_000 - (agora - usados[0]!)) / 60_000)} min.` };
    this.testes.set(usuarioId, [...usados, agora]);
    const u = await prisma.usuario.findUnique({ where: { id: usuarioId }, include: { empresa: true } });
    if (!u) return { ok: false as const, mensagem: "Usuário não encontrado." };
    const ficha = await fichaDoUsuario(u);
    const recentes = [{ autor: AutorMensagem.LEAD, texto, tipo: "texto", arquivoNome: null as string | null }];
    // Produto do teste (decisão #247): como se o lead tivesse recebido uma campanha desse produto; vazio = sem vínculo
    const produtoTeste = produtoId && ficha.produtos.some((p) => p.id === produtoId) ? produtoId : null;
    const anuncioTeste = produtoAnuncioId && ficha.produtos.some((p) => p.id === produtoAnuncioId) ? produtoAnuncioId : null;
    // Recepção ou produto (decisão #452): o teste é um lead novo (sem produto em atendimento) que recebeu a campanha e/ou o anúncio escolhidos
    const decisao = decidir(ficha, { produtoAtendimentoId: null, produtoAtendimentoEm: null, produtoId: produtoTeste, produtoAnuncioId: anuncioTeste }, { campanhaEm: null, anuncioEm: null }, texto);
    try {
      // Arquivos que a IA pode enviar (decisão #250): mesma escolha do atendimento real; o teste NUNCA envia, só mostra
      const { r, arq, mt, dec, primeira } = await responderNoAtendimento(
        ficha, decisao, recentes,
        { ficha: ficha.texto, comoQualificar: ficha.comoQualificar, scriptAtendimento: ficha.scriptAtendimento, estilo: ficha.estilo, resumo: "", ...decidirNome({ uso: ficha.usoNomeLead, nome: "Lead de teste", textosDaIAHoje: [] }), recentes: recentes.map(paraIA) },
        { produtoId: produtoTeste, anuncioId: anuncioTeste, informado: "", textoArquivos: texto },
        { empresaId: u.empresaId, usuarioId: u.id },
      );
      const atendimento = resumoDoAtendimento(ficha, decisao, dec, primeira, r.nenhumProdutoServe);
      // O teste é uma conversa de 1 mensagem do lead: mostra o arquivo que a IA quis enviar e se o sistema deixaria
      const quis = r.enviarArquivo ? arq.oferecer.find((a) => a.id === r.enviarArquivo) : undefined;
      let arquivoQueSeriaEnviado: { nome: string; produto: string; enviaria: boolean; motivo: string } | null = null;
      if (quis) {
        const t = !arq.permitidos.has(quis.id)
          ? { pode: false, motivo: "O sistema não confirmou de qual produto o lead fala." }
          : podeEnviarArquivo({ mensagensDoLead: 1, qualificacao: r.temperatura, status: r.status, enviadosHoje: 0, pedidoDoLead: r.pedidoDoLead });
        arquivoQueSeriaEnviado = { nome: quis.nome, produto: quis.produto, enviaria: t.pode, motivo: t.motivo };
      }
      return {
        atendimento, arquivoQueSeriaEnviado, ok: true as const, resposta: r.resposta, proibidasUsadas: proibidasUsadas(r.resposta, ficha.estilo.proibidas), estiloAtivo: ficha.estilo.exemplos.trim().length > 0 || ficha.estilo.proibidas.trim().length > 0 || ficha.estilo.tamanho === "CURTA", naoSei: r.naoSei, temperatura: r.temperatura, script: ficha.scriptAtendimento.trim().length > 0 || (dec.modo === "produto" && !!ficha.produtos.find((p) => p.id === dec.produtoId)?.script.trim()), materiais: mt.usados, ignorados: ficha.ignorados, produtoDoLead: produtosParaIA(ficha, produtoTeste, anuncioTeste).produtoDoLead, produtoDoAnuncio: produtosParaIA(ficha, produtoTeste, anuncioTeste).produtoDoAnuncio };
    } catch (e) {
      this.log.warn({ msg: e instanceof ErroIA ? e.message : String(e) }, "IA não respondeu o teste do Conversas IA");
      return { ok: false as const, mensagem: e instanceof ErroIA ? e.message : "A IA não respondeu agora. Tente de novo." };
    }
  }

  /** `opcoes.gravado`: o áudio foi gravado no microfone (mensagem de voz); sem isso, áudio anexado vai como voz "Encaminhada" (v1.125.0). */
  async enviarManual(leadId: string, usuarioId: string, texto: string, arquivoId?: string | null, opcoes?: { gravado?: boolean; audioSeg?: number }) {
    const lead = await prisma.lead.findUnique({ where: { id: leadId } });
    if (!lead || lead.usuarioId !== usuarioId) return { ok: false, mensagem: "Conversa não encontrada." };
    // Sai pelo número da conversa (decisão #95, item 7)
    const numero = await this.numeroDo(lead);
    if (!numero) return { ok: false, mensagem: "Seu WhatsApp está desconectado. Conecte em WhatsApp e tente de novo." };
    const arquivo = arquivoId ? await prisma.arquivo.findUnique({ where: { id: arquivoId } }) : null;
    if (arquivoId && (!arquivo || arquivo.usuarioId !== usuarioId)) return { ok: false, mensagem: "Arquivo não encontrado." };
    if (!texto.trim() && !arquivo) return { ok: false, mensagem: "Escreva a mensagem ou escolha um arquivo." };
    clearTimeout(this.timers.get(leadId));
    this.timers.delete(leadId);
    let anexo: Conteudo["anexo"] = arquivo ? { caminho: join(this.opcoes.pastaArquivos, arquivo.id), tipo: arquivo.tipo, nome: arquivo.nome } : undefined;
    const gravado = !!opcoes?.gravado;
    let segundos = opcoes?.audioSeg ?? 0;
    let temporario: string | undefined;
    // Áudio vai como mensagem de voz (OGG/Opus): gravado = normal; anexado = marcado "Encaminhada" (v1.125.0)
    if (arquivo && anexo && arquivo.tipo.startsWith("audio/")) {
      try {
        const original = await readFile(anexo.caminho);
        if (gravado) {
          // Diagnóstico (v1.130.4): como a gravação chegou e como ficou; guarda a última gravação original para análise
          this.log.info({ leadId, antes: await descreverAudio(original) }, "gravação recebida");
          await writeFile(join(this.opcoes.pastaArquivos, "_gravacao-ultima.bin"), original).catch(() => undefined);
        }
        const pronto = await prepararAudio(original);
        if (gravado) {
          // Diagnóstico (v1.130.6): como ficou o OGG que vai para o WhatsApp; guarda a cópia
          this.log.info({ leadId, segundos: pronto.segundos, ogg: pronto.ogg.length, m4a: pronto.m4a.length, depois: await descreverAudio(pronto.ogg) }, "gravação convertida");
          await writeFile(join(this.opcoes.pastaArquivos, "_voz-ultima.ogg"), pronto.ogg).catch(() => undefined);
        }
        temporario = `${anexo.caminho}.voz.ogg`;
        await writeFile(temporario, pronto.ogg);
        segundos = pronto.segundos || segundos;
        // A gravação do navegador (webm) é trocada por uma cópia M4A, que toca em qualquer navegador
        if (arquivo.efemero) {
          await writeFile(anexo.caminho, pronto.m4a);
          await prisma.arquivo.update({ where: { id: arquivo.id }, data: { tipo: "audio/mp4", nome: "voz.m4a", tamanho: pronto.m4a.length } });
        }
        anexo = { caminho: temporario, tipo: "audio/ogg", nome: arquivo.nome, mensagemDeVoz: true, encaminhada: !gravado };
      } catch (e) {
        this.log.warn({ e, leadId }, "áudio não convertido (ffmpeg)");
        // Anexo comum segue como arquivo de áudio; gravação sem conversão não toca no WhatsApp
        if (gravado) return { ok: false, mensagem: "Não foi possível preparar o áudio. Tente de novo." };
      }
    }
    let waIdManual: string | undefined;
    try {
      waIdManual = (await this.remetente.enviar(numero, destinoDo(lead), { texto, anexo })) || undefined;
    } catch (e) {
      this.log.warn({ e, leadId }, "mensagem manual não enviada");
      return { ok: false, mensagem: "Não foi possível enviar. Confira o WhatsApp e tente de novo." };
    } finally {
      if (temporario) await rm(temporario, { force: true });
    }
    await prisma.mensagem.create({
      data: { leadId, autor: AutorMensagem.USUARIO, texto, tipo: arquivo ? tipoDoArquivo(arquivo.tipo) : "texto", arquivoId: arquivo?.id ?? null, arquivoNome: arquivo?.nome ?? null, sessaoId: numero, ...(waIdManual ? { waId: waIdManual, entrega: 1 } : {}), ...(arquivo?.tipo.startsWith("audio/") ? { voz: gravado, audioSeg: segundos || null } : {}) },
    });
    await prisma.lead.update({
      where: { id: leadId },
      data: {
        ultimaMensagemEm: this.agora(), naoLidas: 0, sessaoId: numero,
        ...(lead.status === StatusLead.NOVO ? { status: StatusLead.EM_CONVERSA } : {}),
        // Decisão #359: escrever NÃO pausa mais a IA (só "Assumir conversa" pausa). A resposta pendente desta rodada é cancelada
        // para o lead não receber duas respostas seguidas; na próxima mensagem do lead a IA volta a responder.
        respostaPendenteDesde: null, responderEm: null, tentativasResposta: 0, avisoEsperaEm: null,
      },
    });
    return { ok: true, mensagem: "Mensagem enviada." };
  }

  /**
   * Identifica UMA desconexão do WhatsApp do usuário (decisão #439: 1 aviso por desconexão, não 1 por lead ou por anúncio).
   * Só é chamada quando nenhum número dele está conectado. A desconexão é marcada pela última vez que algum número dele
   * conectou (WhatsappSessao.reconectadoEm ou conectadoEm): enquanto ele continua fora, esse momento não muda;
   * conectou de novo e caiu de novo = desconexão nova = aviso novo.
   * Sem nenhuma conexão registrada (número nunca conectado), não há data confiável: vale o usuário + o dia (São Paulo),
   * ou seja, no máximo 1 aviso por dia enquanto ele continuar sem WhatsApp.
   */
  private async chaveDesconexao(usuarioId: string) {
    const ids = await numerosDoUsuario(usuarioId);
    const ss = await prisma.whatsappSessao.findMany({ where: { id: { in: ids } }, select: { conectadoEm: true, reconectadoEm: true } });
    const ultimaConexao = Math.max(0, ...ss.map((x) => (x.reconectadoEm ?? x.conectadoEm)?.getTime() ?? 0));
    return ultimaConexao ? `${usuarioId}|conexao-${ultimaConexao}` : `${usuarioId}|dia-${inicioDoDiaSP(this.agora()).getTime()}`;
  }

  /**
   * Avisos ao usuário pelo número da plataforma (mesma regra dos avisos de campanha).
   * `tipoId` = tipo do painel de Avisos (decisão #439): o aviso sai só pelos canais (WhatsApp e Celular) ligados para esse tipo.
   */
  private async avisarUsuario(u: { id: string; cargo: Cargo; whatsapp: string | null; numeroAvisos: string | null }, tipoId: string, texto: string, chave?: string) {
    const canais = await canaisDoAviso(u.id, tipoId);
    // Os dois canais desligados: não reserva a chave nem envia
    if (!canais.whatsapp && !canais.celular) { this.log.info({ tipoId }, "aviso desligado nos dois canais: não enviado"); return; }
    // Trava geral (decisão #422): o mesmo acontecimento não avisa duas vezes, no app nem no WhatsApp
    if (!(await reservarAviso(u.id, chave))) { this.log.info({ chave }, "aviso repetido não enviado (mesmo acontecimento)"); return; }
    // No celular (app — decisão #99), só se o Celular deste tipo está ligado; o canal já foi decidido aqui
    if (canais.celular) await enviarPush(u.id, texto, urlDoAviso(texto), { canalDecidido: true }).catch(() => undefined);
    if (!canais.whatsapp || !this.opcoes.notificar) return;
    const numero = await numeroDeAvisos(u);
    if (!numero) return;
    await this.opcoes.notificar(numero, texto).catch((e) => this.log.warn({ e }, "aviso pelo WhatsApp não enviado"));
  }

  // ===================== Leads de anúncios (etapa 10b — decisões #84 e #94) =====================

  /** Lead que chegou pelo endereço de anúncios: cadastra (ou encontra) e a IA escreve a primeira mensagem. */
  async atenderAnuncio(id: string) {
    if (this.emAtendimento.has(id)) return;
    // Atualização em andamento (decisão #103): o lead fica guardado e a varredura atende depois
    if (await emManutencao()) return;
    this.emAtendimento.add(id);
    try {
      await this.atenderAnuncioAgora(id);
    } finally {
      this.emAtendimento.delete(id);
    }
  }

  private async atenderAnuncioAgora(id: string) {
    const a = await prisma.leadAnuncio.findUnique({ where: { id } });
    if (!a || (a.status !== StatusAnuncio.RECEBIDO && a.status !== StatusAnuncio.AGUARDANDO_WHATSAPP)) return;
    let verificadoEm: Date | null = null;
    const doSdr = a.origem === "sdr"; // lead resgatado pelo SDR (decisão #306): o número já foi confirmado pelo SDR
    // Teste de WhatsApp (decisão #213): lead de anúncio só é cadastrado se o número tem WhatsApp
    if (!a.leadId && !doSdr && this.opcoes.verificador) {
      try {
        const r = await this.opcoes.verificador.verificar(a.usuarioId, [a.telefone]);
        if (!r.get(a.telefone)) {
          await prisma.leadAnuncio.update({ where: { id }, data: { status: StatusAnuncio.SEM_WHATSAPP, erro: "O número não tem WhatsApp: o lead não foi cadastrado." } });
          return;
        }
        verificadoEm = this.agora();
      } catch (e) {
        if (!(e instanceof ErroSemWhatsapp)) throw e;
        // Sem WhatsApp conectado não dá para testar: o lead espera (ainda não é cadastrado) e o usuário é avisado uma vez
        if (a.status !== StatusAnuncio.AGUARDANDO_WHATSAPP) {
          await prisma.leadAnuncio.update({ where: { id }, data: { status: StatusAnuncio.AGUARDANDO_WHATSAPP } });
          const quem = await prisma.usuario.findUnique({ where: { id: a.usuarioId }, include: { empresa: true } });
          // 1 aviso por desconexão (decisão #439), não 1 por anúncio
          if (quem) await this.avisarUsuario(quem, "anuncio-sem-whatsapp", `⚠️ FilaPro Leads: chegou um lead de anúncio (${a.nome || a.telefone}), mas o seu WhatsApp está desconectado e o número precisa ser testado antes de virar lead. Reconecte o WhatsApp: o lead é cadastrado e atendido sozinho.`, `anuncio-sem-whatsapp|${await this.chaveDesconexao(quem.id)}`);
        }
        return;
      }
    }
    const primeiraVez = !a.leadId;
    const lead = a.leadId ? await prisma.lead.findUnique({ where: { id: a.leadId }, include: { usuario: { include: { empresa: true } } } }) : await this.leadDoAnuncio(a);
    if (!lead) {
      await prisma.leadAnuncio.update({ where: { id }, data: { status: StatusAnuncio.ERRO, erro: "Não foi possível cadastrar o lead." } });
      return;
    }
    if (primeiraVez) {
      if (verificadoEm) await prisma.lead.update({ where: { id: lead.id }, data: { whatsappVerificadoEm: verificadoEm } });
      await prisma.leadAnuncio.update({ where: { id }, data: { leadId: lead.id } });
      if (doSdr && a.sdrLeadId) {
        // O histórico da conversa com o SDR vai para a conversa do usuário, e o SDR passa a repassar as mensagens novas do lead
        await this.copiarHistoricoSdr(a.sdrLeadId, lead.id, lead.usuarioId).catch((e) => this.log.warn({ e, id }, "histórico do SDR não copiado"));
        await prisma.sdrLead.update({ where: { id: a.sdrLeadId }, data: { leadFilaproId: lead.id } }).catch(() => undefined);
        void this.avisar("ANUNCIO", lead.usuarioId, `🔥 Novo lead resgatado pelo SDR: ${nomeDo(lead)}. A IA vai se apresentar como consultor pelo seu WhatsApp.`, `anuncio|${id}`);
      } else void this.avisar("ANUNCIO", lead.usuarioId, `📣 Novo lead de anúncio: ${nomeDo(lead)}${a.assunto ? ` — ${a.assunto.split("\n")[0]!.slice(0, 100)}` : ""}`, `anuncio|${id}`);
    }
    const dono = lead.usuario;
    // Ponto Leads desligado pelo Super Admin (decisão #149): o lead fica com a marca que a religação procura
    if (!(await pontoLigado("LEADS"))) {
      await prisma.leadAnuncio.update({ where: { id }, data: { status: StatusAnuncio.ERRO, erro: ERRO_LEADS_PLATAFORMA } });
      return;
    }
    if (motivoContaSemAcesso(dono, this.agora())) {
      await prisma.leadAnuncio.update({ where: { id }, data: { status: StatusAnuncio.ERRO, erro: ERRO_CONTA_SEM_ACESSO } });
      return;
    }
    if (!dono.iaConversas || lead.iaPausada) {
      await prisma.leadAnuncio.update({ where: { id }, data: { status: StatusAnuncio.ERRO, erro: "IA desligada ou conversa assumida: responda pela tela Conversas IA." } });
      return;
    }
    // WhatsApp desconectado: o lead espera e o usuário é avisado uma vez (decisão #84)
    // Lead de anúncio: começa pelo número principal; desconectado, por outro conectado (decisão #95, item 6)
    if (!(await this.numeroDo(lead, dono.id))) {
      if (a.status !== StatusAnuncio.AGUARDANDO_WHATSAPP) {
        await prisma.leadAnuncio.update({ where: { id }, data: { status: StatusAnuncio.AGUARDANDO_WHATSAPP } });
        // 1 aviso por desconexão (decisão #439), não 1 por anúncio
        await this.avisarUsuario(dono, "anuncio-sem-whatsapp", `⚠️ FilaPro Leads: chegou um lead de anúncio (${nomeDo(lead)}), mas o seu WhatsApp está desconectado. A IA atende assim que ele reconectar: abra FilaPro Leads → WhatsApp.`, `anuncio-sem-whatsapp|${await this.chaveDesconexao(dono.id)}`);
      }
      return;
    }
    // Produto do formulário do anúncio (decisão #248): liga o nome do campo "Campanha" a um produto cadastrado. O último anúncio vale para o produto do
    // anúncio; formulário sem o campo não zera o que o lead já tinha. Não achado (ou mais de um possível): a IA pergunta ao lead.
    let informado = "";
    if (a.produto) {
      const achado = acharProduto(await produtosDaConta(dono), a.produto);
      await prisma.leadAnuncio.update({ where: { id }, data: { produtoId: achado?.id ?? null } });
      if (achado) { await prisma.lead.update({ where: { id: lead.id }, data: { produtoAnuncioId: achado.id } }); lead.produtoAnuncioId = achado.id; }
      else informado = a.produto;
    }
    const ficha = await fichaDoUsuario(dono);
    const recentes = (await prisma.mensagem.findMany({ where: { leadId: lead.id }, orderBy: { criadoEm: "desc" }, take: MENSAGENS_RECENTES })).reverse();
    const formulario = [
      doSdr ? "ATENÇÃO: este lead veio de uma conversa de reativação (SDR) e foi avisado de que um consultor especialista entraria em contato por um NOVO número. Apresente-se como esse consultor, diga que é do produto de interesse e retome de onde a conversa parou (veja o histórico), sem repetir perguntas já respondidas." : "",
      a.nome ? `Nome: ${a.nome}` : "", a.email ? `E-mail: ${a.email}` : "", a.assunto,
    ].filter(Boolean).join("\n");
    // Recepção ou produto (decisão #452): o anúncio com produto já chega no atendimento dele; sem produto, a recepção escreve a primeira mensagem
    const decisao = decidir(ficha, lead, await datasDosVinculos(lead.id), formulario);
    let r, dec: DecisaoAtendimento;
    try {
      ({ r, dec } = await responderNoAtendimento(
        ficha, decisao, recentes,
        { ficha: ficha.texto, comoQualificar: ficha.comoQualificar, scriptAtendimento: ficha.scriptAtendimento, estilo: ficha.estilo, resumo: lead.resumoConversa, ...(await nomeParaIA(lead.id, lead.nome, ficha.usoNomeLead)), recentes: recentes.map(paraIA), formularioAnuncio: formulario || "(sem detalhes)" },
        // A primeira mensagem do anúncio nunca leva arquivo (decisão #250)
        { produtoId: lead.produtoId, anuncioId: lead.produtoAnuncioId, informado, textoArquivos: "", semArquivos: true },
        { empresaId: lead.empresaId, usuarioId: dono.id },
      ));
    } catch (e) {
      this.log.warn({ id, msg: e instanceof ErroIA ? e.message : String(e) }, "IA não escreveu a primeira mensagem");
      return; // a varredura tenta de novo
    }
    const momentoTroca = this.agora();
    if (!(await this.enviarComoEmpresa(lead, r.resposta, AutorMensagem.IA, dono.id))) return;
    const quando = this.agora();
    await prisma.lead.update({
      where: { id: lead.id },
      data: {
        qualificacao: r.temperatura, qualificacaoMotivo: r.motivo || null, qualificacaoEm: quando,
        ...(STATUS_DA_IA.includes(lead.status) ? { status: r.status as StatusLead } : {}),
        // O assunto do formulário fica no resumo, para a IA lembrar nas próximas respostas
        resumoConversa: `${lead.resumoConversa ? lead.resumoConversa + "\n" : ""}Veio ${doSdr ? "do SDR" : "de anúncio"} em ${quando.toLocaleDateString("pt-BR")}: ${formulario.replace(/\n/g, "; ").slice(0, 600)}`.slice(-2000),
      },
    });
    await prisma.leadAnuncio.update({ where: { id }, data: { status: StatusAnuncio.ATENDIDO, atendidoEm: quando, erro: null } });
    await this.depoisDoAtendimento({ ...lead, usuario: dono }, dec, r.nenhumProdutoServe, ficha, momentoTroca);
    if (r.temperatura === "QUENTE" && lead.qualificacao !== "QUENTE") void this.avisar("QUENTE", dono.id, `🔥 Lead Quente: ${nomeDo(lead)}${r.motivo ? ` — ${r.motivo}` : ""}`, `quente-anuncio|${id}`);
  }

  /** Encontra o lead pelo telefone (não duplica — decisão #94) ou cadastra um novo. */
  private async leadDoAnuncio(a: { usuarioId: string; telefone: string; nome: string; origem?: string }) {
    const quem = await prisma.usuario.findUnique({ where: { id: a.usuarioId }, include: { empresa: true } });
    if (!quem) return null;
    const onde = quem.empresaId ? { empresaId: quem.empresaId, telefone: a.telefone } : { usuarioId: quem.id, telefone: a.telefone };
    const incluir = { usuario: { include: { empresa: true } } } as const;
    const existente = await prisma.lead.findFirst({ where: onde, include: incluir });
    if (existente) {
      // Pediu para sair antes, mas agora pediu contato: o bloqueio sai (decisão #94, item 2)
      return prisma.lead.update({
        where: { id: existente.id },
        data: {
          ativo: true,
          ...(existente.status === StatusLead.PEDIU_SAIR ? { status: StatusLead.EM_CONVERSA, pediuSairEm: null } : {}),
          ...(!existente.nome && a.nome ? { nome: a.nome } : {}),
          // Lead resgatado pelo SDR: quem recebeu pela Roleta passa a ser o responsável (decisão #306)
          ...(a.origem === "sdr" && existente.usuarioId !== quem.id ? { usuarioId: quem.id, codigoUsuario: quem.codigo ?? "" } : {}),
        },
        include: incluir,
      });
    }
    const empresarial = quem.empresa?.modulo === Modulo.EMPRESARIAL;
    const [codigo] = await reservarCodigos(prisma, empresarial ? "lead_empresa" : "lead_individual", 1);
    // Pacote automático (Módulo 5, #355): "Anúncios" ou "SDR", um por dono
    const pacote = await pacoteAutomatico(prisma, quem, a.origem === "sdr" ? PACOTE_SDR : PACOTE_ANUNCIOS);
    const novo = await prisma.lead.create({
      data: { pacoteId: pacote.id, origem: a.origem === "sdr" ? "SDR" : "ANUNCIO", codigo: codigo!, nome: a.nome, telefone: a.telefone, usuarioId: quem.id, empresaId: quem.empresaId, codigoUsuario: quem.codigo ?? "", codigoEmpresa: quem.empresa?.codigo ?? null },
      include: incluir,
    });
    // Limite de leads: o lead de anúncio entra mesmo assim e o usuário é avisado (decisão #94, item 3)
    const acima = await this.acimaDoLimite(quem);
    if (acima) await this.avisarUsuario(quem, "limite-leads", `ℹ️ FilaPro Leads: o lead de anúncio ${nomeDo(novo)} foi cadastrado mesmo com o ${acima} atingido.`, `limite-leads|${novo.id}`);
    return novo;
  }

  /** Copia a conversa que o SDR teve com o lead para o histórico dele no FilaPro (decisão #306). Áudios passam a ser do usuário que recebeu. */
  private async copiarHistoricoSdr(sdrLeadId: string, leadId: string, usuarioId: string) {
    // Primeiro a conversa que o lead já tinha no FilaPro antes de ir ao SDR (decisão #307), se houver
    const sdrLead = await prisma.sdrLead.findUnique({ where: { id: sdrLeadId }, select: { historicoFilapro: true } });
    if (Array.isArray(sdrLead?.historicoFilapro)) {
      for (const h of sdrLead!.historicoFilapro as { autor: string; texto: string; tipo?: string; criadoEm: string }[]) {
        await prisma.mensagem.create({ data: { leadId, autor: h.autor === "LEAD" ? AutorMensagem.LEAD : AutorMensagem.IA, texto: h.texto, tipo: h.tipo || "texto", criadoEm: new Date(h.criadoEm) } });
      }
    }
    const linhas = await prisma.sdrConversa.findMany({ where: { sdrLeadId, remetente: { not: "SISTEMA" } }, orderBy: { enviadoEm: "asc" } });
    for (const c of linhas) {
      const arq = c.arquivoId ? await prisma.arquivo.findUnique({ where: { id: c.arquivoId }, select: { id: true, nome: true } }) : null;
      if (arq) await prisma.arquivo.update({ where: { id: arq.id }, data: { usuarioId } });
      await prisma.mensagem.create({
        data: {
          leadId, autor: c.remetente === "IA" ? AutorMensagem.IA : AutorMensagem.LEAD, texto: c.mensagem, tipo: c.tipo || "texto", criadoEm: c.enviadoEm,
          voz: c.voz, audioSeg: c.audioSeg, arquivoId: arq?.id ?? null, arquivoNome: arq?.nome ?? null, ouvidoEm: c.ouvidoEm,
          ...(c.waId ? { waId: c.waId, entrega: c.entrega } : {}),
        },
      });
    }
  }

  private async acimaDoLimite(u: { id: string; limiteLeads: number | null; empresaId: string | null; empresa: { limiteLeads: number | null } | null }) {
    if (u.limiteLeads != null && (await prisma.lead.count({ where: { usuarioId: u.id } })) > u.limiteLeads) return `limite de ${u.limiteLeads} leads do usuário`;
    if (u.empresaId && u.empresa?.limiteLeads != null && (await prisma.lead.count({ where: { empresaId: u.empresaId } })) > u.empresa.limiteLeads) return `limite de ${u.empresa.limiteLeads} leads da conta`;
    return null;
  }

  /** Limite diário de respostas da IA por conversa na conta do usuário (decisão #272). */
  private async limiteDaConta(u: { empresaId: string | null; id: string; cargo: Cargo }) {
    const onde = u.cargo === Cargo.SUPERADMIN ? { superAdminId: u.id } : u.empresaId ? { empresaId: u.empresaId } : null;
    const f = onde ? await prisma.fichaEmpresa.findUnique({ where: onde, select: { limiteIaDia: true } }) : null;
    return limiteDaFicha(f?.limiteIaDia);
  }

  /**
   * Pausa pelo limite diário volta sozinha (decisão #272): quando a conversa tem menos respostas da IA hoje que o limite da conta
   * (virou o dia, ou o dono aumentou o limite). Pausa por "assumir" ou "não sei" NÃO volta sozinha. Se a última mensagem é do lead
   * e ficou sem resposta, a IA responde agora.
   */
  async retomarPausadasPeloLimite() {
    const pausadas = await prisma.lead.findMany({
      where: { iaPausada: true, iaPausaMotivo: { startsWith: "Limite de " } },
      select: { id: true, iaPausaMotivo: true, usuario: { select: { id: true, cargo: true, empresaId: true } } },
      take: 200,
    });
    for (const l of pausadas) {
      if (!ehMotivoLimite(l.iaPausaMotivo)) continue;
      const limite = await this.limiteDaConta(l.usuario);
      const hoje = await prisma.mensagem.count({ where: { leadId: l.id, autor: AutorMensagem.IA, criadoEm: { gte: inicioDoDiaSP(this.agora()) } } });
      if (hoje >= limite) continue;
      // Condicional: só retoma se continua pausada pelo limite (o dono pode ter assumido a conversa nesse meio tempo)
      const r = await prisma.lead.updateMany({ where: { id: l.id, iaPausada: true, iaPausaMotivo: l.iaPausaMotivo }, data: { iaPausada: false, iaPausaMotivo: null } });
      if (!r.count) continue;
      const ultima = await prisma.mensagem.findFirst({ where: { leadId: l.id }, orderBy: { criadoEm: "desc" }, select: { autor: true } });
      if (ultima?.autor === AutorMensagem.LEAD) await this.marcarPendente(l.id);
    }
  }

  /** Atende os leads de anúncio que ficaram para trás (serviço fora do ar, WhatsApp desconectado, IA falhou). */
  async varrerAnuncios() {
    const pendentes = await prisma.leadAnuncio.findMany({
      where: { status: { in: [StatusAnuncio.RECEBIDO, StatusAnuncio.AGUARDANDO_WHATSAPP] }, recebidoEm: { lt: new Date(this.agora().getTime() - 30_000) } },
      orderBy: { recebidoEm: "asc" },
      take: 50,
    });
    for (const p of pendentes) await this.atenderAnuncio(p.id).catch((e) => this.log.error({ e, id: p.id }, "falha ao atender lead de anúncio"));
  }

  /** WhatsApp reconectou: leads de anúncio que esperavam e respostas de campanha sem resposta (decisão #94, item 9). */
  async aoConectar(usuarioId: string) {
    // Só os leads deste usuário (o lead pode ser de outro usuário da empresa — quem cadastrou primeiro)
    const esperando = await prisma.leadAnuncio.findMany({ where: { status: StatusAnuncio.AGUARDANDO_WHATSAPP }, select: { id: true, leadId: true } });
    const ids = esperando.map((e) => e.leadId).filter((x): x is string => !!x);
    const meus = new Set((await prisma.lead.findMany({ where: { id: { in: ids }, usuarioId }, select: { id: true } })).map((l) => l.id));
    for (const p of esperando) if (p.leadId && meus.has(p.leadId)) await this.atenderAnuncio(p.id).catch(() => undefined);
    const u = await prisma.usuario.findUnique({ where: { id: usuarioId } });
    if (!u?.iaConversas || !(await pontoLigado("LEADS"))) return;
    const desde = new Date(this.agora().getTime() - HORAS_RECONEXAO * 3600_000);
    // Só quem ainda não tem resposta pendente: a reconexão não zera nem adia a espera de quem já aguarda (decisão #127)
    const leads = await prisma.lead.findMany({
      where: { usuarioId, iaPausada: false, status: { not: StatusLead.PEDIU_SAIR }, ultimaMensagemEm: { gte: desde }, respostaPendenteDesde: null },
      select: { id: true, mensagens: { orderBy: { criadoEm: "desc" }, take: 1, select: { autor: true } } },
    });
    for (const l of leads) {
      if (l.mensagens[0]?.autor !== AutorMensagem.LEAD) continue;
      await this.marcarPendente(l.id);
    }
    // Quem já aguardava (WhatsApp estava desconectado): responde na hora marcada ou já, sem esperar os 30 s da nova tentativa
    const aguardando = await prisma.lead.findMany({ where: { usuarioId, respostaPendenteDesde: { not: null } }, select: { id: true, responderEm: true, tentativasResposta: true } });
    for (const l of aguardando) {
      if (this.emResposta.has(l.id) || l.tentativasResposta > 0) continue; // falhas da IA seguem o próprio intervalo
      // Espera curta normal (até 15 s) é mantida; a espera longa por WhatsApp desconectado vira "agora"
      const falta = l.responderEm ? l.responderEm.getTime() - this.agora().getTime() : 0;
      this.programar(l.id, falta > 0 && falta <= ESPERA_MAX_MS ? l.responderEm! : this.agora());
    }
  }

  /**
   * O Super Admin religou o ponto Leads (decisão #149): a IA responde o que ficou esperando enquanto esteve desligada
   * — leads de anúncio que ficaram com a marca da plataforma e quem escreveu e ficou sem resposta (últimas 48 h).
   * O WhatsApp desconectado e a manutenção seguem as regras de sempre (a resposta espera).
   */
  async religouLeads() {
    if (!(await pontoLigado("LEADS"))) return;
    const desde = new Date(this.agora().getTime() - HORAS_RECONEXAO * 3600_000);
    const anuncios = await prisma.leadAnuncio.findMany({ where: { status: StatusAnuncio.ERRO, erro: ERRO_LEADS_PLATAFORMA, recebidoEm: { gte: desde } }, select: { id: true } });
    for (const a of anuncios) {
      await prisma.leadAnuncio.update({ where: { id: a.id }, data: { status: StatusAnuncio.RECEBIDO, erro: null } });
      await this.atenderAnuncio(a.id).catch((e) => this.log.error({ e, id: a.id }, "falha ao atender anúncio na religação"));
    }
    // Só quem ainda não tem resposta pendente e cujo último recado é do lead (a IA nunca responde duas vezes)
    const leads = await prisma.lead.findMany({
      where: { usuario: { iaConversas: true }, iaPausada: false, status: { not: StatusLead.PEDIU_SAIR }, ultimaMensagemEm: { gte: desde }, respostaPendenteDesde: null },
      select: { id: true, mensagens: { orderBy: { criadoEm: "desc" }, take: 1, select: { autor: true } } },
    });
    for (const l of leads) {
      if (l.mensagens[0]?.autor !== AutorMensagem.LEAD) continue;
      await this.marcarPendente(l.id);
    }
    this.log.info({ anuncios: anuncios.length, leads: leads.length }, "ponto Leads religado: atendendo quem ficou esperando");
  }
}

function paraIA(m: { autor: AutorMensagem; texto: string; tipo: string; arquivoNome: string | null }): MensagemConversa {
  return { autor: m.autor, texto: m.texto || (m.arquivoNome ? `(arquivo ${m.arquivoNome})` : ""), tipo: m.tipo };
}

/** O que a IA precisa dos materiais para esta pergunta: texto completo (bloco fixo) e, se houver material grande, os trechos relevantes (decisão #244) */
function materiaisParaIA(ficha: { produtos: ProdutoTexto[] }, recentes: { autor: AutorMensagem; texto: string }[], produtoDoLeadId: string | null, produtoAnuncioId: string | null = null) {
  const consulta = recentes.filter((m) => m.autor === AutorMensagem.LEAD).slice(-3).map((m) => m.texto).join("\n");
  return montarMateriaisPorProduto(ficha.produtos, consulta, [produtoDoLeadId, produtoAnuncioId]);
}
/**
 * Produtos para o pedido à IA (decisões #247 e #248): nomes cadastrados, o produto da campanha que o lead recebeu, o do último anúncio que preencheu
 * e, se o nome do formulário não casou com nenhum produto, o que o lead escreveu.
 */
const produtosParaIA = (ficha: { produtos: ProdutoTexto[] }, produtoDoLeadId: string | null, produtoAnuncioId: string | null = null, informado = "") => ({
  produtos: ficha.produtos.filter((p) => p.id !== "__sem_produto").map((p) => p.nome),
  produtoDoLead: ficha.produtos.find((p) => p.id === produtoDoLeadId)?.nome ?? "",
  produtoDoAnuncio: ficha.produtos.find((p) => p.id === produtoAnuncioId)?.nome ?? "",
  produtoInformado: informado,
});

type FichaIA = Awaited<ReturnType<typeof fichaDoUsuario>>;
type BaseConversa = Omit<Parameters<typeof responderConversa>[0], "materiais" | "trechosMateriais" | "arquivosParaEnviar" | "atendimento" | "produtos" | "produtoDoLead" | "produtoDoAnuncio" | "produtoInformado">;

/**
 * Pede a resposta à IA já no modo certo (decisão #452): recepção ou produto (conta sem produto: como antes, #247). Se a recepção identificar o
 * produto (ou, no produto, o lead pedir outro), pede de novo NA MESMA VEZ, já no atendimento desse produto: o lead recebe a resposta do produto
 * e não percebe a troca. Se essa segunda chamada falhar, vale a primeira resposta e o produto passa a valer na próxima.
 */
async function responderNoAtendimento(
  ficha: FichaIA, decisao: DecisaoAtendimento, recentes: { autor: AutorMensagem; texto: string }[], base: BaseConversa,
  legado: { produtoId: string | null; anuncioId: string | null; informado: string; textoArquivos: string; semArquivos?: boolean },
  quem: { empresaId: string | null; usuarioId: string },
) {
  const consulta = recentes.filter((m) => m.autor === AutorMensagem.LEAD).slice(-3).map((m) => m.texto).join("\n");
  const chamar = async (d: DecisaoAtendimento) => {
    const p = pedidoDoAtendimento(ficha, d, consulta);
    if (!p) {
      const mt = materiaisParaIA(ficha, recentes, legado.produtoId, legado.anuncioId);
      const arq = legado.semArquivos ? { oferecer: [], permitidos: new Set<string>() } : arquivosDoLead(ficha.arquivosIA, ficha.produtos, [legado.produtoId, legado.anuncioId], legado.textoArquivos);
      const r = await responderConversa({ ...base, materiais: mt.completo, trechosMateriais: mt.trechos, ...produtosParaIA(ficha, legado.produtoId, legado.anuncioId, legado.informado), arquivosParaEnviar: arq.oferecer }, quem);
      return { r, mt, arq };
    }
    const arq = legado.semArquivos ? { oferecer: [], permitidos: new Set<string>() } : p.arq;
    const r = await responderConversa({ ...base, materiais: p.mt.completo, trechosMateriais: p.mt.trechos, arquivosParaEnviar: arq.oferecer, atendimento: p.atendimento }, quem);
    return { r, mt: p.mt, arq };
  };
  let dec = decisao;
  let res = await chamar(dec);
  const primeira = res.r;
  if (dec.modo !== "legado" && res.r.produtoIdentificado) {
    const p = produtoPeloNome(produtosReais(ficha), res.r.produtoIdentificado);
    if (p && !(dec.modo === "produto" && dec.produtoId === p.id)) {
      const novo: DecisaoAtendimento = { modo: "produto", produtoId: p.id, motivo: "ia", troca: dec.modo === "produto" };
      try { res = await chamar(novo); } catch { /* fica a resposta anterior; o produto vale na próxima */ }
      dec = novo;
    }
  }
  return { ...res, dec, primeira };
}

/** O que o "Testar atendimento" mostra (decisão #452): onde o lead foi atendido, por quê e se a recepção passou para um produto */
function resumoDoAtendimento(ficha: FichaIA, inicial: DecisaoAtendimento, final: DecisaoAtendimento, primeira: { produtoIdentificado: string | null }, nenhumServe: boolean) {
  const nome = (id: string) => ficha.produtos.find((p) => p.id === id)?.nome ?? "";
  if (final.modo === "legado") return { modo: "legado" as const, produto: "", motivo: "", perguntarEntre: [] as string[], nenhumProdutoServe: false, passouPelaRecepcao: false };
  if (final.modo === "recepcao") return { modo: "recepcao" as const, produto: "", motivo: "", perguntarEntre: final.perguntarEntre, nenhumProdutoServe: nenhumServe, passouPelaRecepcao: true };
  return {
    modo: "produto" as const, produto: nome(final.produtoId), motivo: final.motivo, perguntarEntre: [] as string[], nenhumProdutoServe: false,
    // A recepção começou e identificou o produto pela conversa (2 chamadas)
    passouPelaRecepcao: inicial.modo === "recepcao" && !!primeira.produtoIdentificado,
  };
}

/** Produtos (id e nome) da conta do dono do lead */
async function produtosDaConta(u: { id: string; cargo: Cargo; empresaId: string | null }) {
  const onde = u.cargo === Cargo.SUPERADMIN ? { superAdminId: u.id } : u.empresaId ? { empresaId: u.empresaId } : null;
  const f = onde ? await prisma.fichaEmpresa.findUnique({ where: onde, select: { id: true } }) : null;
  return f ? prisma.produto.findMany({ where: { fichaId: f.id }, select: { id: true, nome: true } }) : [];
}

/** O que o lead escreveu no campo "Campanha" do último anúncio, quando não casou com nenhum produto cadastrado (vazio se casou ou se não escreveu) */
async function produtoInformadoDoLead(leadId: string) {
  const a = await prisma.leadAnuncio.findFirst({ where: { leadId, produto: { not: "" } }, orderBy: { recebidoEm: "desc" }, select: { produto: true, produtoId: true } });
  return a && !a.produtoId ? a.produto : "";
}

const nomeDo = (l: { nome: string; telefone: string }) => (l.nome ? `${l.nome} (+${l.telefone})` : `+${l.telefone}`);

export function tipoDoArquivo(mime: string) {
  return mime.startsWith("image/") ? "imagem" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "documento";
}

/** Ficha da empresa do dono do lead (a mesma regra do site: resumo, ou os campos preenchidos). */
async function fichaDoUsuario(u: { id: string; cargo: Cargo; empresaId: string | null; empresa: { nome: string } | null }) {
  const onde = u.cargo === Cargo.SUPERADMIN ? { superAdminId: u.id } : u.empresaId ? { empresaId: u.empresaId } : null;
  const f = onde ? await prisma.fichaEmpresa.findUnique({ where: onde }) : null;
  let texto = f?.resumo.trim() ?? "";
  if (!texto && f) {
    texto = [["Empresa", f.nome], ["Endereço", f.endereco], ["Telefone", f.telefone], ["WhatsApp", f.whatsapp], ["Atividade", f.atividade]]
      .filter(([, v]) => v!.trim()).map(([k, v]) => `${k}: ${v}`).join("\n");
  }
  if (!texto && u.empresa) texto = `Empresa: ${u.empresa.nome}`;
  // Materiais completos (decisão #244): texto original de cada material pronto (imagem: a transcrição feita na leitura)
  // Materiais POR PRODUTO (decisões #244 e #247). Material de TEXTO já nasce com o conteúdo completo: vale mesmo se a leitura/resumo ainda não terminou ou
  // falhou. Os demais (link, PDF, imagem) só valem prontos.
  const todos = f ? await prisma.materialIA.findMany({ where: { fichaId: f.id }, orderBy: { criadoEm: "asc" } }) : [];
  const usaveis = todos.filter((m) => m.status === StatusMaterial.PRONTO || (m.tipo === "TEXTO" && m.conteudo.trim()));
  const texto1 = (m: (typeof todos)[number]): MaterialTexto => ({ tipo: m.tipo, origem: m.origem, texto: m.conteudo.trim() || m.resumo.trim() });
  const prods = f ? await prisma.produto.findMany({ where: { fichaId: f.id }, orderBy: { criadoEm: "asc" } }) : [];
  // Apelidos e script de cada produto: recepção e atendimento por produto (decisão #452)
  const produtos: ProdutoDaFicha[] = prods.map((p) => ({ id: p.id, nome: p.nome, apelidos: p.apelidos, script: p.script, materiais: usaveis.filter((m) => m.produtoId === p.id).map(texto1) }));
  // Material antigo sem produto (não deve existir depois da migração): vai num grupo à parte para nunca ser perdido
  const soltos = usaveis.filter((m) => !m.produtoId || !prods.some((p) => p.id === m.produtoId));
  if (soltos.length) produtos.push({ id: "__sem_produto", nome: "Materiais gerais", apelidos: [], script: "", materiais: soltos.map(texto1) });
  // Os que NÃO entram (lendo ou em erro), para o "Testar pergunta" mostrar o motivo
  const ignorados = todos.filter((m) => !usaveis.includes(m)).map((m) => ({ origem: m.origem, tipo: m.tipo, status: m.status as string, erro: m.erro ?? "", produto: prods.find((p) => p.id === m.produtoId)?.nome ?? "" }));
  // Arquivos que a IA pode enviar (decisão #250): só imagem, PDF e vídeo
  const aps = f ? await prisma.arquivoProduto.findMany({ where: { produto: { fichaId: f.id } }, include: { arquivo: true, produto: true }, orderBy: { criadoEm: "asc" } }) : [];
  const arquivosIA: ArquivoIA[] = aps.filter((a) => tipoAceitoPelaIA(a.arquivo.tipo))
    .map((a) => ({ id: a.id, arquivoId: a.arquivoId, nome: a.arquivo.nome, tipo: a.arquivo.tipo, produtoId: a.produtoId, produto: a.produto.nome, descricao: a.descricao }));
  return { texto, comoQualificar: f?.comoQualificar ?? "", scriptAtendimento: f?.scriptAtendimento ?? "", estilo: { exemplos: f?.estiloExemplos ?? "", proibidas: f?.estiloProibidas ?? "", tamanho: lerTamanhoEstilo(f?.estiloTamanho) } as EstiloConversa, usoNomeLead: lerUsoNome(f?.usoNomeLead), produtos, ignorados, arquivosIA };
}

/** Nome do lead para a IA (decisão #254): confere nas respostas da IA de hoje (Brasília) se o nome já foi usado. */
async function nomeParaIA(leadId: string, nome: string, uso: UsoNome) {
  const hoje = uso === "DIA" ? (await prisma.mensagem.findMany({ where: { leadId, autor: AutorMensagem.IA, criadoEm: { gte: inicioDoDiaBrasilia() } }, select: { texto: true } })).map((m) => m.texto) : [];
  const r = decidirNome({ uso, nome, textosDaIAHoje: hoje });
  return { nomeLead: r.nomeLead, avisoNome: r.aviso };
}

/** Telefone mascarado para os logs (LGPD): só o começo e os 4 últimos dígitos. */
export const mascarar = (tel: string) => (tel.length > 8 ? `${tel.slice(0, 4)}…${tel.slice(-4)}` : "…");
