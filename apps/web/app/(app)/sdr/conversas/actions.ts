"use server";

// Conversas IA do SDR (decisão #361): o usuário só acompanha e pode parar a IA em um lead ("Assumir conversa") ou devolvê-la.
// Não envia mensagem por aqui: quem atende fala pelo próprio WhatsApp.
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { exigirUsuario } from "@/lib/auth/exigir";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import { registrarLog } from "@/lib/logs";

type R = { ok: boolean; mensagem: string };

/** Lead do SDR que o usuário pode mexer: o dono da conta em todos; o membro da equipe só nos que estão com ele. */
async function meuLead(id: string) {
  const s = await exigirUsuario();
  const u = s.usuario;
  if (!acessoDaSessao(s).sdr || !u.empresaId) throw new Error("Acesso negado.");
  const lead = await prisma.sdrLead.findFirst({ where: { id: String(id), empresaId: u.empresaId, ...(ehDonoDaConta(u) ? {} : { usuarioId: u.id }) } });
  return lead ? { u, lead } : null;
}

/** "Assumir conversa": a IA para neste lead (não responde nem faz retorno de 48 h). */
export async function assumirConversaSdr(id: string): Promise<R> {
  const x = await meuLead(id);
  if (!x) return { ok: false, mensagem: "Conversa não encontrada." };
  await prisma.$transaction([
    prisma.sdrLead.update({ where: { id: x.lead.id }, data: { iaPausada: true, iaPausaMotivo: "Conversa assumida pelo usuário." } }),
    // Retornos agendados ficam parados enquanto a IA está pausada (o ciclo recomeça na próxima mensagem da IA)
    prisma.sdrFilaEnvio.updateMany({ where: { sdrLeadId: x.lead.id, status: "AGENDADO" }, data: { status: "CANCELADO" } }),
  ]);
  await registrarLog(x.u, "SDR", `Lead ${x.lead.nome}: IA pausada (conversa assumida)`);
  revalidatePath("/sdr/conversas");
  return { ok: true, mensagem: "Conversa assumida: a IA não responde este lead até você devolver." };
}

/** "Devolver para a IA": a IA volta a responder a partir da próxima mensagem do lead. */
export async function devolverConversaSdr(id: string): Promise<R> {
  const x = await meuLead(id);
  if (!x) return { ok: false, mensagem: "Conversa não encontrada." };
  await prisma.sdrLead.update({ where: { id: x.lead.id }, data: { iaPausada: false, iaPausaMotivo: null } });
  await registrarLog(x.u, "SDR", `Lead ${x.lead.nome}: IA devolvida`);
  revalidatePath("/sdr/conversas");
  return { ok: true, mensagem: "Conversa devolvida: a IA responde a próxima mensagem do lead." };
}
