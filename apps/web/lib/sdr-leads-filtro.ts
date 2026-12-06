// Filtro da lista de leads do SDR (decisão #270): usado pela tela Leads e pela exportação CSV, para os dois mostrarem os mesmos leads.
import type { Prisma } from "@filapro/db";
import { STATUS_FILTRAVEIS } from "@/lib/sdr-leads-status";

export type FiltroLeadsSdr = { q: string; status: string; acao: string; resp: string };

/** Lê os parâmetros da URL. O filtro por responsável só vale para o dono. */
export function lerFiltro(sp: Record<string, string | undefined>, dono: boolean): FiltroLeadsSdr {
  return {
    q: (sp.q || "").trim(),
    status: STATUS_FILTRAVEIS.includes(sp.status || "") ? sp.status! : "",
    acao: sp.acao || "",
    resp: dono ? sp.resp || "" : "",
  };
}

/** O dono vê a conta toda; o membro só os leads que estão com ele. */
export function whereLeads(f: FiltroLeadsSdr, o: { empresaId: string; usuarioId: string; dono: boolean }): Prisma.SdrLeadWhereInput {
  return {
    empresaId: o.empresaId,
    ...(o.dono ? {} : { usuarioId: o.usuarioId }),
    // Transferido ao FilaPro não aparece na lista do SDR (decisão #306)
    status: f.status ? (f.status as never) : { not: "TRANSFERIDO" },
    ...(f.acao ? { sdrAcaoId: f.acao } : {}),
    ...(f.resp ? { usuarioId: f.resp } : {}),
    ...(f.q ? { OR: [{ nome: { contains: f.q, mode: "insensitive" } }, { telefone: { contains: f.q.replace(/\D/g, "") || "§" } }] } : {}),
  };
}

/** Campo de CSV entre aspas. Texto que começa com = + - @ ganha um apóstrofo para a planilha não executar como fórmula. */
export function campoCsv(v: unknown): string {
  let t = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return `"${t.replace(/"/g, '""')}"`;
}
