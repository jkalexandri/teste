import "server-only";
// Dados da lista "Importações em andamento" (fim da tela Leads) e do popup de estimativa: por pacote, quantos leads a lista tem,
// quantos já estão liberados, quantos faltam testar, quantos foram descartados e quanto tempo falta (o teto diário de testes do WhatsApp decide).
import { prisma, StatusImportacao } from "@filapro/db";
import { agoraSP } from "@filapro/db/src/envio";
import { estimarImportacao, type Estimativa } from "@filapro/db/src/importacao-tempo";
import type { ResultadoImportacao } from "@/lib/importacao-tipos";

export type ItemImportacao = {
  id: string;
  pacote: string;
  /** Total de números da lista (válidos e inválidos) */
  totalLista: number;
  liberados: number;
  faltam: number;
  descartados: number;
  detalhe: { semWhatsapp: number; invalidos: number; repetidos: number; acimaDoLimite: number };
  /** 0–100 */
  pct: number;
  pausada: boolean;
  /** Na fila: outra importação do mesmo dono está sendo testada antes */
  naFila: boolean;
  aviso: string | null;
  estimativa: Estimativa;
};

const VALIDADE_CACHE_MS = 30 * 24 * 60 * 60_000;

export async function painelImportacoes(atorId: string, somenteId?: string): Promise<ItemImportacao[]> {
  const jobs = await prisma.importacaoLeads.findMany({ where: { atorId, status: StatusImportacao.VERIFICANDO }, orderBy: { criadoEm: "asc" } });
  if (!jobs.length) return [];
  const agora = new Date();
  const hoje = agoraSP(agora).data;
  const nomes = new Map((await prisma.pacoteLeads.findMany({ where: { id: { in: jobs.map((j) => j.pacoteId).filter((x): x is string => !!x) } }, select: { id: true, nome: true } })).map((p) => [p.id, p.nome]));
  // Consultas já feitas hoje por dono (o WhatsApp que mais testou hoje, que é o que limita)
  const usadas = new Map<string, number>();
  for (const d of new Set(jobs.map((j) => j.donoId))) {
    const sess = await prisma.whatsappSessao.findMany({ where: { OR: [{ id: d }, { usuarioId: d }], sdr: false }, select: { consultasDia: true, consultasQtd: true } });
    usadas.set(d, Math.max(0, ...sess.filter((s) => s.consultasDia === hoje).map((s) => s.consultasQtd)));
  }
  const aFrente = new Map<string, number>(); // por dono: números novos das importações que vêm antes (uma por vez)
  const itens: ItemImportacao[] = [];
  for (const j of jobs) {
    const pend = (Array.isArray(j.linhas) ? j.linhas : []) as unknown as { telefone: string }[];
    const tels = [...new Set(pend.map((l) => l.telefone))];
    // Os já testados nos últimos 30 dias não gastam o teto
    const emCache = tels.length ? await prisma.numeroWhatsapp.count({ where: { telefone: { in: tels }, verificadoEm: { gte: new Date(agora.getTime() - VALIDADE_CACHE_MS) } } }) : 0;
    const novos = Math.max(0, tels.length - emCache);
    const antes = aFrente.get(j.donoId) ?? 0;
    aFrente.set(j.donoId, antes + novos);
    const r = (j.resultado ?? {}) as Partial<ResultadoImportacao>;
    const totalLista = j.total + j.invalidos;
    const faltam = pend.length;
    if (somenteId && j.id !== somenteId) continue;
    itens.push({
      id: j.id,
      pacote: (j.pacoteId && nomes.get(j.pacoteId)) || "Sem pacote",
      totalLista,
      liberados: j.liberados,
      faltam,
      descartados: j.descartados,
      detalhe: { semWhatsapp: r.semWhatsapp ?? 0, invalidos: j.invalidos, repetidos: (r.jaEram ?? 0) + (r.repetidosNaLista ?? 0) + (r.deOutroUsuario ?? 0), acimaDoLimite: r.acimaDoLimite ?? 0 },
      pct: totalLista ? Math.min(100, Math.round(((totalLista - faltam) / totalLista) * 100)) : 100,
      pausada: j.pausada,
      naFila: antes > 0 || (!!j.aviso && j.aviso.startsWith("Na fila")),
      aviso: j.aviso,
      estimativa: estimarImportacao(antes + novos, usadas.get(j.donoId) ?? 0, agora),
    });
  }
  return itens;
}
