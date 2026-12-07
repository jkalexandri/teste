// Regras dos leads (etapa 7 — decisões #53 a #59 e #63).
import "server-only";
import { prisma, Cargo, Modulo, type Lead, type Prisma } from "@filapro/db";
import type { Ator } from "@filapro/db";
import type { LinhaLead } from "@/lib/planilha";

export type { Ator } from "@filapro/db";

/** Leads que o ator pode ver (decisão #56). */
export function escopoLeads(a: Ator): Prisma.LeadWhereInput {
  if (a.cargo === Cargo.SUPERADMIN) return {};
  if (a.cargo === Cargo.ADMIN_EMPRESA) return { empresaId: a.empresaId ?? "-" };
  return { usuarioId: a.id };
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
    excluir: sa,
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
