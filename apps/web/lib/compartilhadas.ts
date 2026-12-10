// Conversas compartilhadas com o Admin da Empresa (decisão #371).
// O Admin só vê a conversa de um lead enquanto houver um compartilhamento ativo. O tempo escolhido pelo usuário (5, 10 ou 30 min)
// só começa a contar quando o lead aparece para o Admin pela primeira vez, e roda no servidor (não depende de tela aberta).
import "server-only";
import { prisma, Cargo } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";

export const MINUTOS_PERMITIDOS = [5, 10, 30] as const;

/** Quem pode ver as conversas compartilhadas: o Admin da Empresa (só a própria empresa) */
export async function adminDasCompartilhadas() {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) return null;
  const u = s.usuario;
  if (u.cargo !== Cargo.ADMIN_EMPRESA || !u.empresaId) return null;
  return { u, empresaId: u.empresaId };
}

/** Ativo = não foi parado, e ainda não começou a contar (aguardando o Admin ver) ou ainda não expirou */
export function ativoAgora(c: { encerradaEm: Date | null; expiraEm: Date | null }, agora = new Date()) {
  return !c.encerradaEm && (!c.expiraEm || c.expiraEm > agora);
}

/** Lista para o Admin. Quem ainda não tinha aparecido para ele começa a contar agora. */
export async function listarParaAdmin(empresaId: string) {
  const agora = new Date();
  const pendentes = await prisma.conversaCompartilhada.findMany({ where: { empresaId, encerradaEm: null, iniciadoEm: null } });
  for (const p of pendentes) {
    await prisma.conversaCompartilhada.updateMany({
      where: { id: p.id, iniciadoEm: null },
      data: { iniciadoEm: agora, expiraEm: new Date(agora.getTime() + p.minutos * 60_000) },
    });
  }
  const itens = await prisma.conversaCompartilhada.findMany({
    where: { empresaId, encerradaEm: null, expiraEm: { gt: agora } },
    orderBy: { iniciadoEm: "desc" },
    include: { lead: { select: { id: true, nome: true, telefone: true, codigo: true } }, usuario: { select: { nome: true } } },
  });
  return itens.map((c) => ({
    id: c.id, leadNome: c.lead.nome || c.lead.telefone, codigo: c.lead.codigo, usuarioNome: c.usuario.nome, minutos: c.minutos,
    restanteSeg: Math.max(0, Math.floor((c.expiraEm!.getTime() - agora.getTime()) / 1000)),
  }));
}
