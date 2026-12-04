// Fila lenta de fotos de perfil (decisão #284): busca, devagar, a foto do WhatsApp de leads que já têm WhatsApp confirmado
// mas ainda não tiveram a foto buscada (quem escreve já é atendido em conversas.ts). Só foto: o nome só chega de quem escreve.
// Anti-bloqueio: 1 foto a cada 20–40 s por número, teto diário por número, cede a vez às campanhas e pausa 1 h se o WhatsApp reclamar.
import type { Logger } from "pino";
import { prisma, StatusCampanha, StatusWhatsapp } from "@filapro/db";
import { atualizarPerfilDoLead } from "./perfil-lead.js";

/** Intervalo entre fotos do MESMO número: sorteado entre estes dois valores */
export const INTERVALO_MIN_MS = 20_000;
export const INTERVALO_MAX_MS = 40_000;
/** Teto de fotos por número por dia (dia de Brasília) */
export const LIMITE_DIA = 800;
/** Quem não tem foto (ou a deixou privada) só é reconferido depois disto — e só se nunca escreveu */
export const RECONFERIR_MS = 30 * 24 * 60 * 60_000;
/** Pausa do número quando o WhatsApp devolve limite de consultas ou erro */
export const PAUSA_ERRO_MS = 60 * 60_000;
/** Com que frequência a fila olha se tem alguém na hora */
const VARREDURA_MS = 5_000;

export type ConsultorFotos = {
  conectado(sessaoId: string): boolean;
  /** Foto do perfil (bytes), null se não tem/é privada; lança erro em limite de consultas ou queda */
  buscarFotoPerfil(sessaoId: string, jid: string): Promise<Buffer | null>;
};

const diaBrasilia = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10);

export class FilaFotos {
  private proximaEm = new Map<string, number>();
  private pausadoAte = new Map<string, number>();
  private contagem = new Map<string, { dia: string; n: number }>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private rodando = false;

  constructor(
    private consultor: ConsultorFotos,
    private log: Logger,
    private opcoes: { pastaArquivos: string; agora?: () => Date; sorteio?: () => number; limiteDia?: number },
  ) {}

  private agora() { return this.opcoes.agora?.() ?? new Date(); }
  private intervalo() { return INTERVALO_MIN_MS + (this.opcoes.sorteio?.() ?? Math.random()) * (INTERVALO_MAX_MS - INTERVALO_MIN_MS); }

  iniciar() {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.passo().catch((e) => this.log.error({ e }, "falha na fila de fotos")); }, VARREDURA_MS);
    this.timer.unref?.();
  }
  parar() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  /** Número do dono que pode buscar agora: conectado, sem pausa, sem teto estourado e fora da espera. Null se nenhum. */
  private async escolherNumero(usuarioId: string): Promise<string | null> {
    const agora = this.agora();
    const t = agora.getTime();
    const sessoes = await prisma.whatsappSessao.findMany({
      where: { OR: [{ id: usuarioId }, { usuarioId }], sdr: false, bloqueada: false, status: StatusWhatsapp.CONECTADO },
      orderBy: { ordem: "asc" }, select: { id: true },
    });
    const limite = this.opcoes.limiteDia ?? LIMITE_DIA;
    for (const s of sessoes) {
      if (!this.consultor.conectado(s.id)) continue;
      if ((this.pausadoAte.get(s.id) ?? 0) > t || (this.proximaEm.get(s.id) ?? 0) > t) continue;
      const c = this.contagem.get(s.id);
      if (c && c.dia === diaBrasilia(agora) && c.n >= limite) continue;
      return s.id;
    }
    return null;
  }

  /**
   * Uma volta da fila: no máximo UMA foto por dono. Devolve quantas fotos foram consultadas (para testes e logs).
   * Nunca lança erro por causa de um lead ou número.
   */
  async passo(): Promise<number> {
    if (this.rodando) return 0; // a volta anterior ainda não terminou
    this.rodando = true;
    let feitas = 0;
    try {
      const agora = this.agora();
      const elegivel = {
        ativo: true, whatsappVerificadoEm: { not: null },
        OR: [{ fotoVerificadaEm: null }, { fotoVerificadaEm: { lt: new Date(agora.getTime() - RECONFERIR_MS) }, ultimaMensagemEm: null }],
      };
      const donos = await prisma.lead.groupBy({ by: ["usuarioId"], where: elegivel });
      for (const { usuarioId } of donos) {
        // Campanha enviando: a fila cede a vez (anti-bloqueio)
        if (await prisma.campanha.count({ where: { usuarioId, status: StatusCampanha.EM_ANDAMENTO } })) continue;
        const numero = await this.escolherNumero(usuarioId);
        if (!numero) continue;
        // Conversas mais recentes primeiro, depois os leads mais novos
        const lead = await prisma.lead.findFirst({
          where: { usuarioId, ...elegivel },
          orderBy: [{ ultimaMensagemEm: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }],
          select: { id: true, nome: true, telefone: true, jidWhatsapp: true, fotoVerificadaEm: true },
        });
        if (!lead) continue;
        const t = this.agora().getTime();
        this.proximaEm.set(numero, t + this.intervalo());
        const dia = diaBrasilia(this.agora());
        const c = this.contagem.get(numero);
        this.contagem.set(numero, { dia, n: c && c.dia === dia ? c.n + 1 : 1 });
        let foto: Buffer | null;
        try {
          foto = await this.consultor.buscarFotoPerfil(numero, lead.jidWhatsapp || `${lead.telefone}@s.whatsapp.net`);
        } catch (e) {
          // Limite de consultas ou queda: pausa este número e NÃO marca o lead (ele volta para a fila depois)
          this.pausadoAte.set(numero, this.agora().getTime() + PAUSA_ERRO_MS);
          this.log.warn({ numero, e: String((e as Error)?.message ?? e) }, "fila de fotos pausada por 1 hora (o WhatsApp recusou a consulta)");
          continue;
        }
        feitas++;
        await atualizarPerfilDoLead(lead, { buscarFoto: async () => foto }, { pastaArquivos: this.opcoes.pastaArquivos, log: this.log, agora: () => this.agora() });
      }
    } finally {
      this.rodando = false;
    }
    return feitas;
  }
}
