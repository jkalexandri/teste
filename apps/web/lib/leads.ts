// Regras dos leads (etapa 7 — decisões #53 a #59 e #63).
import "server-only";
import { prisma, Cargo, Modulo, StatusLead, type Lead, type Prisma } from "@filapro/db";
import { LISTA_STATUS } from "@/lib/leads-status";
import type { Ator } from "@filapro/db";
import type { LinhaLead } from "@/lib/planilha";

export type { Ator } from "@filapro/db";

/** Leads que o ator pode ver (decisão #56). */
export function escopoLeads(a: Ator): Prisma.LeadWhereInput {
  if (a.cargo === Cargo.SUPERADMIN) return {};
  if (a.cargo === Cargo.ADMIN_EMPRESA) return { empresaId: a.empresaId ?? "-" };
  return { usuarioId: a.id };
}

/** Filtros da lista de leads (vêm da URL) */
export type FiltrosLeads = { q?: string; usuario?: string; conta?: string; status?: string; situacao?: string; /** id do pacote de leads */ pacote?: string; /** QUENTE, MORNO ou FRIO (qualificação da IA) */ qualificacao?: string };

/**
 * Monta o filtro da lista de leads (a tela e a exportação usam exatamente o mesmo — Módulo 5, M5).
 * `escopo` = tudo o que o ator pode ver nesse quadro; `where` = escopo + filtros da busca.
 */
export function filtroDaLista(a: Ator, quadro: "meus" | "usuarios" | null, f: FiltrosLeads) {
  const escopo: Prisma.LeadWhereInput = quadro === "meus" ? { usuarioId: a.id } : quadro === "usuarios" ? { usuarioId: { not: a.id } } : escopoLeads(a);
  const e: Prisma.LeadWhereInput[] = [escopo];
  const q = (f.q || "").trim();
  if (q) {
    const dig = q.replace(/\D/g, "");
    e.push({ OR: [{ nome: { contains: q, mode: "insensitive" } }, { codigo: { equals: q.toUpperCase() } }, ...(dig.length >= 4 ? [{ telefone: { contains: dig } }] : [])] });
  }
  if (f.usuario && a.cargo !== Cargo.USUARIO && quadro !== "meus") e.push({ usuarioId: f.usuario });
  if (f.conta && quadro === "usuarios") e.push({ empresaId: f.conta });
  if (f.status && (LISTA_STATUS as string[]).includes(f.status)) e.push({ status: f.status as StatusLead });
  if (f.pacote) e.push({ pacoteId: f.pacote });
  if (f.qualificacao && ["QUENTE", "MORNO", "FRIO"].includes(f.qualificacao)) e.push({ qualificacao: f.qualificacao });
  if (f.situacao === "inativos") e.push({ ativo: false });
  else if (f.situacao !== "todos") e.push({ ativo: true });
  return { escopo, where: { AND: e } as Prisma.LeadWhereInput };
}

/** O que o ator pode fazer com os leads que vê (decisão #56). */
export function permissoesLeads(a: Ator) {
  const sa = a.cargo === Cargo.SUPERADMIN;
  const admin = a.cargo === Cargo.ADMIN_EMPRESA;
  const individual = a.cargo === Cargo.USUARIO && a.empresa?.modulo === Modulo.INDIVIDUAL;
  return {
    editarNome: true,
    editarTelefone: sa || admin || individual,
    inativar: true,
    mudarStatus: true,
    /** Reativar quem pediu para sair (Módulo 5, M1): o usuário da equipe não desfaz */
    desfazerSaida: sa || admin || individual,
    /** Excluir (Módulo 5, M4): Super Admin, Admin da Empresa e Individual; o usuário da equipe só inativa */
    excluir: sa || admin || individual,
    escolherDono: sa || admin,
  };
}

export function podeVerLead(a: Ator, l: Pick<Lead, "usuarioId" | "empresaId">) {
  if (a.cargo === Cargo.SUPERADMIN) return true;
  if (a.cargo === Cargo.ADMIN_EMPRESA) return !!a.empresaId && l.empresaId === a.empresaId;
  return l.usuarioId === a.id;
}

/** Usuários que podem receber leads novos cadastrados por este ator. */
export async function donosPermitidos(a: Ator) {
  const sel = { id: true, nome: true, codigo: true, cargo: true, empresaId: true, empresa: { select: { nome: true, codigo: true, modulo: true } } } as const;
  if (a.cargo === Cargo.SUPERADMIN) {
    return prisma.usuario.findMany({ where: { OR: [{ cargo: Cargo.USUARIO }, { id: a.id }] }, select: sel, orderBy: [{ cargo: "asc" }, { nome: "asc" }] });
  }
  if (a.cargo === Cargo.ADMIN_EMPRESA) {
    return prisma.usuario.findMany({ where: { empresaId: a.empresaId ?? "-", cargo: Cargo.USUARIO }, select: sel, orderBy: { nome: "asc" } });
  }
  return prisma.usuario.findMany({ where: { id: a.id }, select: sel });
}

export { adicionarLeads, type ResumoImportacao } from "@filapro/db";
import type { ResumoImportacao } from "@filapro/db";

/** Texto curto do resumo, para a tela. */
export function textoResumo(r: ResumoImportacao) {
  const partes = [`${r.salvos} ${r.salvos === 1 ? "lead salvo" : "leads salvos"}`];
  if (r.jaEram) partes.push(`${r.jaEram} já estavam na sua lista`);
  if (r.repetidosNaLista) partes.push(`${r.repetidosNaLista} repetidos ignorados`);
  if (r.deOutroUsuario) partes.push(`${r.deOutroUsuario} já cadastrados por outro usuário da empresa`);
  if (r.acimaDoLimite) partes.push(`${r.acimaDoLimite} não couberam no ${r.limite ?? "limite"}`);
  return partes.join(" • ");
}
