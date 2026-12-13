// Memória do número (decisão #417): leitura do histórico resumido por telefone, para a nota de saúde e para o popup do cartão.
import "server-only";
import { prisma } from "@filapro/db";
import {
  ANTES, somarMes, somarTudo, saudeDoHistorico,
  type EventoNumero, type MesesNumero, type UsoNumero,
} from "@filapro/db/src/memoria-numero";
import { limiteDiarioPorSaude, type Saude } from "@filapro/db/src/saude";
import { limiteAquecimento, MODOS } from "@filapro/db";

/** Registro da memória do telefone do espaço, ou null (sem número ou sem totais ainda). */
export async function memoriaDoEspaco(sessaoId: string) {
  const s = await prisma.whatsappSessao.findUnique({ where: { id: sessaoId }, select: { numero: true, ultimoNumero: true } });
  const telefone = s?.numero ?? s?.ultimoNumero;
  if (!telefone) return null;
  return prisma.memoriaNumero.findUnique({ where: { telefone } });
}

/** Saúde pelo histórico do número; null se ainda não há totais (aí vale a conta dos últimos 7 dias). */
export async function saudePeloHistorico(sessaoId: string): Promise<Saude | null> {
  const m = await memoriaDoEspaco(sessaoId);
  if (!m || !Object.keys(m.meses as object).length) return null;
  return saudeDoHistorico({ meses: m.meses as MesesNumero, eventos: m.eventos as EventoNumero[] });
}

export type HistoricoTela = {
  telefone: string;
  desde: string; // ISO da primeira conexão
  nivel: Saude["nivel"]; rotulo: string;
  limiteAgora: number; limiteNormal: number;
  enviados: number; respostasPct: number; falhasPct: number;
  quedas: number; bloqueios: number;
  usadoPor: string[];
  acontecimentos: { em: string; texto: string; ruim: boolean }[];
  meses: { mes: string; enviados: number; falhasPct: number }[];
  /** Super Admin vê quem usou e todos os acontecimentos; o usuário comum, só o próprio uso */
  completo: boolean;
};

const NOME_TIPO: Record<EventoNumero["t"], string> = { QUEDA: "Queda de conexão", BLOQUEIO: "Bloqueio pelo WhatsApp", PRIMEIRA: "Primeira conexão na plataforma", TROCA: "Passou a ser usado" };

/** Dados do popup. `verTudo` = Super Admin (nomes e todos os acontecimentos); senão só o que é do próprio usuário. */
export async function historicoDoEspaco(sessaoId: string, usuarioId: string, verTudo: boolean): Promise<HistoricoTela | null> {
  const m = await memoriaDoEspaco(sessaoId);
  if (!m) return null;
  const meses = m.meses as MesesNumero, eventos = m.eventos as EventoNumero[], usos = m.usos as UsoNumero[];
  const s = saudeDoHistorico({ meses, eventos });
  const tot = somarTudo(meses);
  // Limite de hoje no modo Equilibrado (o de uso comum): mesma regra do serviço de envio
  const dias = Math.floor((Date.now() - m.primeiraConexaoEm.getTime()) / 86_400_000);
  const normal = Math.min(MODOS.EQUILIBRADO.porDia, limiteAquecimento(dias) ?? Infinity);
  const nomes = verTudo ? new Map((await prisma.usuario.findMany({ where: { id: { in: usos.map((x) => x.u) } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome])) : new Map<string, string>();
  const meu = (u?: string) => verTudo || !u || u === usuarioId;
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
  const chaves = Object.keys(meses).filter((k) => k !== ANTES).sort().reverse().slice(0, 2);
  return {
    telefone: m.telefone,
    desde: m.primeiraConexaoEm.toISOString(),
    nivel: s.nivel, rotulo: s.rotulo,
    limiteAgora: limiteDiarioPorSaude(normal, s.nivel, s.bloqueios7d), limiteNormal: normal,
    enviados: tot.env, respostasPct: pct(tot.resp, tot.env), falhasPct: pct(tot.fal, tot.env + tot.fal),
    quedas: tot.que, bloqueios: tot.blo,
    usadoPor: verTudo ? usos.map((x) => `${nomes.get(x.u) ?? "Usuário"} (${x.tipo})`) : [...new Set(usos.filter((x) => x.u === usuarioId).map((x) => x.tipo))],
    acontecimentos: eventos.filter((e) => meu(e.u)).slice(0, 8).map((e) => ({
      em: e.em, ruim: e.t === "BLOQUEIO",
      texto: e.t === "TROCA" ? `Passou para ${e.x ?? "outro uso"}` : e.c ? `${NOME_TIPO[e.t]} (${e.c})` : NOME_TIPO[e.t],
    })),
    meses: chaves.map((k) => { const t = somarMes(meses[k]); return { mes: k, enviados: t.env, falhasPct: pct(t.fal, t.env + t.fal) }; }),
    completo: verTudo,
  };
}
