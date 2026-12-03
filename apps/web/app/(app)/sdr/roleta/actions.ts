"use server";

// Roleta SDR (decisão #265) — só o Admin da Empresa escolhe quem recebe os leads INTERESSADOS do SDR.
import { revalidatePath } from "next/cache";
import { prisma, Cargo } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";

type R = { ok: boolean; mensagem: string };

/** Quem participa. Só entra quem tem a permissão "SDR"; quem ENTRA agora vai para o final da fila. */
export async function salvarParticipantesSdr(ids: string[]): Promise<R> {
  const s = await obterSessao();
  if (!s || s.precisaTrocar || motivoSemAcesso(s)) throw new Error("Acesso negado.");
  const u = s.usuario;
  if (u.cargo !== Cargo.ADMIN_EMPRESA || !u.empresaId || !u.empresa) throw new Error("Acesso negado.");
  const escolhidos = new Set(ids.map(String));
  const usuarios = await prisma.usuario.findMany({ where: { empresaId: u.empresaId, cargo: Cargo.USUARIO, status: "ATIVO" } });
  const agora = new Date();
  let entraram = 0;
  for (const x of usuarios) {
    const quer = escolhidos.has(x.id) && x.permissoes.includes("sdr");
    if (quer && !x.naRoletaSdr) { await prisma.usuario.update({ where: { id: x.id }, data: { naRoletaSdr: true, roletaSdrRodada: u.empresa.roletaSdrRodada, roletaSdrRecebeuEm: agora } }); entraram++; }
    else if (!quer && x.naRoletaSdr) await prisma.usuario.update({ where: { id: x.id }, data: { naRoletaSdr: false } });
  }
  revalidatePath("/sdr/roleta");
  return { ok: true, mensagem: `Participantes salvos${entraram ? ". Quem entrou agora vai para o final da fila." : "."}` };
}
