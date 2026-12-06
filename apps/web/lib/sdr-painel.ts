// Números do Painel do SDR (decisão #269): funil por período e tabela por Ação.
// O dono vê a conta toda; o membro só os leads que estão com ele (`usuarioId`).
import { prisma, type Prisma } from "@filapro/db";

export type Periodo = "hoje" | "7" | "30" | "todos";
export const PERIODOS: { id: Periodo; rotulo: string }[] = [
  { id: "hoje", rotulo: "Hoje" }, { id: "7", rotulo: "7 dias" }, { id: "30", rotulo: "30 dias" }, { id: "todos", rotulo: "Tudo" },
];

/** Início do período (null = desde sempre). "Hoje" começa à meia-noite de Brasília. */
export function inicioDoPeriodo(p: Periodo, agora = new Date()): Date | null {
  if (p === "todos") return null;
  if (p === "hoje") {
    const d = new Date(agora.getTime() - 3 * 3_600_000);
    d.setUTCHours(0, 0, 0, 0);
    return new Date(d.getTime() + 3 * 3_600_000);
  }
  return new Date(agora.getTime() - Number(p) * 86_400_000);
}

export const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 1000) / 10 : 0);

export type Funil = { contatados: number; responderam: number; interessados: number; compraram: number };
export type LinhaAcao = { id: string; nome: string; status: string; leads: number } & Funil & { semInteresse: number };
export type NumerosPainel = {
  base: number;
  porStatus: Record<string, number>;
  funil: Funil;
  taxas: { resposta: number; interesse: number; compra: number };
  porAcao: LinhaAcao[];
};

/** Funil do período para um filtro de leads: contatados (1º contato ou retorno enviado), responderam, interessados e compraram. */
async function funilDe(whereLead: Prisma.SdrLeadWhereInput, desde: Date | null): Promise<Funil> {
  const quando = desde ? { gte: desde } : undefined;
  const [contatados, responderam, interessados, compraram] = await Promise.all([
    prisma.sdrLead.count({ where: { ...whereLead, fila: { some: { status: "ENVIADO", ...(quando ? { enviadoEm: quando } : {}) } } } }),
    prisma.sdrLead.count({ where: { ...whereLead, conversas: { some: { remetente: "CLIENTE", ...(quando ? { enviadoEm: quando } : {}) } } } }),
    prisma.sdrLead.count({ where: { ...whereLead, OR: [{ interessadoEm: quando ?? { not: null } }, { status: "COMPROU", ...(quando ? { resultadoEm: quando } : {}) }] } }),
    prisma.sdrLead.count({ where: { ...whereLead, status: "COMPROU", ...(quando ? { resultadoEm: quando } : {}) } }),
  ]);
  return { contatados, responderam, interessados, compraram };
}

export async function numerosPainel(opts: { empresaId: string; usuarioId?: string; periodo: Periodo; agora?: Date }): Promise<NumerosPainel> {
  const desde = inicioDoPeriodo(opts.periodo, opts.agora);
  const escopo: Prisma.SdrLeadWhereInput = { empresaId: opts.empresaId, ...(opts.usuarioId ? { usuarioId: opts.usuarioId } : {}) };
  const [grupos, funil, acoes] = await Promise.all([
    prisma.sdrLead.groupBy({ by: ["status"], where: escopo, _count: { _all: true } }),
    funilDe(escopo, desde),
    // O membro só vê as Ações em que tem leads; o dono vê todas as que já saíram do rascunho
    prisma.sdrAcao.findMany({ where: { empresaId: opts.empresaId, status: { not: "RASCUNHO" }, ...(opts.usuarioId ? { leads: { some: { usuarioId: opts.usuarioId } } } : {}) }, select: { id: true, nome: true, status: true }, orderBy: { criadoEm: "desc" }, take: 50 }),
  ]);
  const porStatus: Record<string, number> = {};
  for (const g of grupos) porStatus[g.status] = g._count._all;
  // O lead transferido ao FilaPro já saiu do SDR: não conta na base (decisão #306); aparece no cartão "Transferido ao FilaPro"
  const base = Object.entries(porStatus).filter(([k]) => k !== "TRANSFERIDO").reduce((a, [, v]) => a + v, 0);
  const porAcao: LinhaAcao[] = [];
  for (const a of acoes) {
    const w: Prisma.SdrLeadWhereInput = { ...escopo, sdrAcaoId: a.id };
    const [f, leads, semInteresse] = await Promise.all([funilDe(w, desde), prisma.sdrLead.count({ where: w }), prisma.sdrLead.count({ where: { ...w, status: "SEM_INTERESSE" } })]);
    porAcao.push({ id: a.id, nome: a.nome, status: a.status, leads, semInteresse, ...f });
  }
  return { base, porStatus, funil, taxas: { resposta: pct(funil.responderam, funil.contatados), interesse: pct(funil.interessados, funil.contatados), compra: pct(funil.compraram, funil.contatados) }, porAcao };
}
