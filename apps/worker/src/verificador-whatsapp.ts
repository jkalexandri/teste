// Teste "o número tem WhatsApp?" (decisão #213): usa o WhatsApp conectado do DONO dos leads, aos poucos (para não levantar suspeita do WhatsApp),
// e guarda o resultado por 30 dias (NumeroWhatsapp) para não consultar o mesmo número toda hora.
import type { Logger } from "pino";
import { prisma, StatusWhatsapp } from "@filapro/db";

export const VALIDADE_CACHE_MS = 30 * 24 * 60 * 60_000;
export const LOTE_VERIFICACAO = 20;
/** Pausa entre os lotes de consulta (anti-bloqueio) */
export const PAUSA_LOTE_MS = 1500;

export type Consultor = {
  conectado(sessaoId: string): boolean;
  verificarVarios(sessaoId: string, telefones: string[]): Promise<Map<string, boolean>>;
};

export class ErroSemWhatsapp extends Error {
  constructor(mensagem = "O seu WhatsApp não está conectado.") { super(mensagem); }
}

/** Só nos testes automáticos: sem WhatsApp real, o número terminado em 0 "não tem WhatsApp" e os outros "têm". */
const SIMULADO = () => process.env.VERIFICACAO_WHATSAPP_SIMULADA === "1";

export class VerificadorWhatsapp {
  constructor(private consultor: Consultor, private log: Logger, private opcoes: { pausaMs?: number; agora?: () => Date } = {}) {}

  private agora() { return this.opcoes.agora?.() ?? new Date(); }

  /** O número do dono que está conectado agora (o principal, ou outro dele conectado), ou null. */
  async sessaoDoDono(usuarioId: string): Promise<string | null> {
    if (SIMULADO()) {
      const s = await prisma.whatsappSessao.findFirst({ where: { OR: [{ id: usuarioId }, { usuarioId }], sdr: false, status: StatusWhatsapp.CONECTADO, bloqueada: false } });
      return s?.id ?? null;
    }
    const sessoes = await prisma.whatsappSessao.findMany({ where: { OR: [{ id: usuarioId }, { usuarioId }], sdr: false, bloqueada: false }, orderBy: { ordem: "asc" } });
    const ids = [usuarioId, ...sessoes.map((s) => s.id)];
    return ids.find((id) => this.consultor.conectado(id)) ?? null;
  }

  /**
   * Testa os números. Devolve { número -> tem WhatsApp }. Lança ErroSemWhatsapp se o WhatsApp do dono não está conectado
   * (ou cai no meio). `aoAvancar(feitos)` é chamado a cada lote, para a barra de progresso.
   */
  async verificar(usuarioId: string, telefones: string[], aoAvancar?: (feitos: number) => Promise<unknown> | unknown): Promise<Map<string, boolean>> {
    const unicos = [...new Set(telefones)];
    const saida = new Map<string, boolean>();
    const agora = this.agora();
    // 1) Já testados nos últimos 30 dias
    const cache = unicos.length ? await prisma.numeroWhatsapp.findMany({ where: { telefone: { in: unicos }, verificadoEm: { gte: new Date(agora.getTime() - VALIDADE_CACHE_MS) } } }) : [];
    for (const c of cache) saida.set(c.telefone, c.tem);
    const faltam = unicos.filter((t) => !saida.has(t));
    let feitos = saida.size;
    if (aoAvancar) await aoAvancar(feitos);
    if (!faltam.length) return saida;
    const sessao = await this.sessaoDoDono(usuarioId);
    if (!sessao) throw new ErroSemWhatsapp();
    // 2) Os que faltam, em lotes e com pausa
    for (let i = 0; i < faltam.length; i += LOTE_VERIFICACAO) {
      const lote = faltam.slice(i, i + LOTE_VERIFICACAO);
      let r: Map<string, boolean>;
      if (SIMULADO()) r = new Map(lote.map((t) => [t, !t.endsWith("0")]));
      else {
        try { r = await this.consultor.verificarVarios(sessao, lote); }
        catch (e) { this.log.warn({ e }, "teste de WhatsApp interrompido"); throw new ErroSemWhatsapp("O seu WhatsApp desconectou durante a verificação."); }
      }
      for (const [t, tem] of r) {
        saida.set(t, tem);
        await prisma.numeroWhatsapp.upsert({ where: { telefone: t }, update: { tem, verificadoEm: agora }, create: { telefone: t, tem, verificadoEm: agora } });
      }
      feitos += lote.length;
      if (aoAvancar) await aoAvancar(feitos);
      if (i + LOTE_VERIFICACAO < faltam.length) await new Promise((res) => setTimeout(res, this.opcoes.pausaMs ?? PAUSA_LOTE_MS));
    }
    return saida;
  }
}
