"use server";

// Resultado marcado à mão nos leads do SDR (decisão #268): Comprou, Sem interesse e Desfazer.
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { exigirUsuario } from "@/lib/auth/exigir";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import { registrarLog } from "@/lib/logs";
import { podeMarcar, type ResultadoManual } from "@/lib/sdr-leads-status";

type R = { ok: boolean; mensagem: string };

export async function marcarResultado(id: string, acao: ResultadoManual, observacao: string): Promise<R> {
  const s = await exigirUsuario();
  const u = s.usuario;
  if (!acessoDaSessao(s).sdr || !u.empresaId) throw new Error("Acesso negado.");
  if (!["COMPROU", "SEM_INTERESSE", "DESFAZER"].includes(acao)) return { ok: false, mensagem: "Ação inválida." };
  const lead = await prisma.sdrLead.findFirst({ where: { id: String(id), empresaId: u.empresaId } });
  if (!lead) return { ok: false, mensagem: "Lead não encontrado." };
  const dono = ehDonoDaConta(u);
  if (!podeMarcar({ dono, meuLead: lead.usuarioId === u.id, status: lead.status, resultadoManual: !!lead.resultadoEm }, acao)) {
    return { ok: false, mensagem: "Você não pode marcar este lead agora." };
  }
  const obs = String(observacao || "").trim().slice(0, 500) || null;
  const agora = new Date();
  if (acao === "DESFAZER") {
    await prisma.sdrLead.update({ where: { id: lead.id }, data: { status: "INTERESSADO", resultadoEm: null, resultadoPorId: null, observacao: null, conversaAtiva: false, aguardandoRoleta: false } });
    await registrarLog(u, "SDR", `Lead ${lead.nome}: resultado desfeito (voltou a Interessado)`);
  } else {
    await prisma.$transaction([
      // Lead encerrado: some o retorno de 48 h e ele deixa a fila da Roleta
      prisma.sdrFilaEnvio.updateMany({ where: { sdrLeadId: lead.id, status: "AGENDADO" }, data: { status: "CANCELADO" } }),
      prisma.sdrLead.update({ where: { id: lead.id }, data: { status: acao, conversaAtiva: false, aguardandoRoleta: false, resultadoEm: agora, resultadoPorId: u.id, observacao: obs } }),
    ]);
    await registrarLog(u, "SDR", `Lead ${lead.nome}: marcado como ${acao === "COMPROU" ? "Comprou" : "Sem interesse"}`);
  }
  revalidatePath(`/sdr/leads/${lead.id}`); revalidatePath("/sdr/leads");
  return { ok: true, mensagem: acao === "DESFAZER" ? "Resultado desfeito." : acao === "COMPROU" ? "Marcado como Comprou." : "Marcado como Sem interesse." };
}

/** O usuário tocou o áudio do cliente no histórico: a bolinha passa de verde para azul (v1.125.1). */
export async function marcarAudioSdrOuvido(conversaId: string): Promise<R> {
  const s = await exigirUsuario();
  const u = s.usuario;
  if (!acessoDaSessao(s).sdr || !u.empresaId) throw new Error("Acesso negado.");
  const c = await prisma.sdrConversa.findFirst({ where: { id: String(conversaId), sdrLead: { empresaId: u.empresaId, ...(ehDonoDaConta(u) ? {} : { usuarioId: u.id }) } }, select: { id: true, ouvidoEm: true, remetente: true } });
  if (!c) return { ok: false, mensagem: "Mensagem não encontrada." };
  if (!c.ouvidoEm && c.remetente === "CLIENTE") await prisma.sdrConversa.update({ where: { id: c.id }, data: { ouvidoEm: new Date() } });
  return { ok: true, mensagem: "Ok." };
}
