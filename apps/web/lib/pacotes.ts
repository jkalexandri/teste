// Pacotes de leads no site (Módulo 5, decisão #355): quem vê, criar/achar o pacote de uma importação e contagens.
import "server-only";
import { prisma, Cargo, acharPacote, nomeDePacote, MAX_PACOTES_POR_DONO, type Prisma } from "@filapro/db";
import type { Ator } from "@/lib/leads";

/** Escolha do usuário em toda entrada de leads: um pacote que já existe OU o nome de um pacote novo. */
export type EscolhaPacote = { pacoteId?: string; novoNome?: string };

/** Pacotes que o ator pode ver (mesma regra dos leads, decisão #56; no Super Admin, separados em "meus" e "usuários" como nos leads, #214). */
export function escopoPacotes(a: Ator, quadro: "meus" | "usuarios" | null = null): Prisma.PacoteLeadsWhereInput {
  if (a.cargo === Cargo.SUPERADMIN) return quadro === "usuarios" ? { usuarioId: { not: a.id } } : quadro === "meus" ? { usuarioId: a.id } : {};
  if (a.cargo === Cargo.ADMIN_EMPRESA) return { empresaId: a.empresaId ?? "-" };
  return { usuarioId: a.id };
}

/** O ator pode mexer neste pacote? (o cofre do Super Admin é conferido pela ação) */
export function podeVerPacote(a: Ator, p: { usuarioId: string; empresaId: string | null }) {
  if (a.cargo === Cargo.SUPERADMIN) return true;
  if (a.cargo === Cargo.ADMIN_EMPRESA) return !!a.empresaId && p.empresaId === a.empresaId;
  return p.usuarioId === a.id;
}

/**
 * Pacote que recebe uma importação: usa o existente (tem que ser do dono) ou cria o novo.
 * Sem escolha, recusa: não existe importação sem pacote.
 */
export async function resolverPacote(dono: { id: string; empresaId: string | null }, escolha: EscolhaPacote | undefined): Promise<{ id: string } | { erro: string }> {
  const novo = nomeDePacote(escolha?.novoNome);
  if (escolha?.pacoteId) {
    const p = await prisma.pacoteLeads.findFirst({ where: { id: String(escolha.pacoteId), usuarioId: dono.id }, select: { id: true } });
    return p ?? { erro: "Pacote de leads não encontrado para este usuário." };
  }
  if (!novo) return { erro: "Escolha um pacote de leads: crie um novo (dê um nome) ou use um que já existe." };
  if (await acharPacote(prisma, dono.id, novo)) return { erro: `Já existe um pacote chamado “${novo}”. Escolha-o em “Usar pacote existente” ou dê outro nome.` };
  if ((await prisma.pacoteLeads.count({ where: { usuarioId: dono.id } })) >= MAX_PACOTES_POR_DONO) return { erro: `Limite de ${MAX_PACOTES_POR_DONO} pacotes por usuário. Exclua pacotes vazios ou use um existente.` };
  try {
    const criado = await prisma.pacoteLeads.create({ data: { nome: novo, usuarioId: dono.id, empresaId: dono.empresaId }, select: { id: true } });
    return criado;
  } catch {
    return { erro: `Já existe um pacote chamado “${novo}”.` };
  }
}
