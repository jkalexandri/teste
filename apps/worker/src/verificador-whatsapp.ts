// Teste "o número tem WhatsApp?" (decisão #213): usa o WhatsApp conectado do DONO dos leads, aos poucos (para não levantar suspeita do WhatsApp),
// e guarda o resultado por 30 dias (NumeroWhatsapp) para não consultar o mesmo número toda hora.
import type { Logger } from "pino";
import { prisma, StatusWhatsapp } from "@filapro/db";
import { agoraSP } from "@filapro/db/src/envio.ts";

export const VALIDADE_CACHE_MS = 30 * 24 * 60 * 60_000;
export const LOTE_VERIFICACAO = 20;
/** Pausa entre os lotes de consulta (anti-bloqueio) */
export const PAUSA_LOTE_MS = 1500;
/** Teto de números NOVOS testados por dia em cada WhatsApp nas importações (Módulo 5, A3): consulta em massa é sinal de bloqueio. Números já testados (cache) não contam. */
export { LIMITE_DIARIO_IMPORTACAO } from "@filapro/db/src/importacao-tempo.ts";
import { LIMITE_DIARIO_IMPORTACAO } from "@filapro/db/src/importacao-tempo.ts";

/** O teto do dia acabou: o que sobrou continua no dia seguinte (`retomaEm`) */
export class ErroLimiteDiario extends Error {
  /** `parcial`: o que já foi testado antes de bater no teto (a importação libera esses já, sem esperar o dia seguinte) */
  constructor(public retomaEm: Date, public restantes: number, public parcial: Map<string, boolean> = new Map()) { super(`Limite diário de testes de WhatsApp atingido (${LIMITE_DIARIO_IMPORTACAO} por dia).`); }
}

/** Começo do próximo dia em São Paulo (+5 min), quando o teto zera */
export function proximoDiaSP(agora: Date) {
  const hoje = agoraSP(agora).data;
  const amanha = new Date(new Date(`${hoje}T00:00:00-03:00`).getTime() + 86_400_000 + 5 * 60_000);
  return amanha;
}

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
  async verificar(usuarioId: string, telefones: string[], aoAvancar?: (feitos: number) => Promise<unknown> | unknown, opcoes: { limiteDiario?: boolean } = {}): Promise<Map<string, boolean>> {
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
    // Teto do dia por WhatsApp (só nas importações): conta os testes já feitos hoje por este número
    const hoje = agoraSP(agora).data;
    const linhaSessao = await prisma.whatsappSessao.findUnique({ where: { id: sessao }, select: { consultasDia: true, consultasQtd: true } });
    let usadas = linhaSessao?.consultasDia === hoje ? linhaSessao.consultasQtd : 0;
    const folga = opcoes.limiteDiario ? Math.max(0, LIMITE_DIARIO_IMPORTACAO - usadas) : Infinity;
    let consultados = 0;
    // 2) Os que faltam, em lotes e com pausa
    let pos = 0;
    while (pos < faltam.length) {
      if (consultados >= folga) throw new ErroLimiteDiario(proximoDiaSP(agora), faltam.length - pos, saida);
      const lote = faltam.slice(pos, pos + Math.min(LOTE_VERIFICACAO, folga - consultados)); // o último lote é cortado pelo teto
      pos += lote.length;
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
      consultados += lote.length;
      usadas += lote.length;
      await prisma.whatsappSessao.updateMany({ where: { id: sessao }, data: { consultasDia: hoje, consultasQtd: usadas } });
      if (aoAvancar) await aoAvancar(feitos);
      if (pos < faltam.length) await new Promise((res) => setTimeout(res, this.opcoes.pausaMs ?? PAUSA_LOTE_MS));
    }
    return saida;
  }
}
