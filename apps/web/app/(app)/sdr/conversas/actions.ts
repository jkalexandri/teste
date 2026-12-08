"use server";

// Conversas IA do SDR: só acompanhamento e parar/retomar a IA em um lead. Não envia mensagem (o interessado é atendido pelo WhatsApp pessoal do responsável).
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { exigirUsuario } from "@/lib/auth/exigir";
import { acessoDaSessao } from "@/lib/auth/acesso";
import { ehDonoDaConta } from "@/lib/upgrade";
import { registrarLog } from "@/lib/logs";

type R = { ok: boolean; mensagem: string };

/** Lead que o usuário pode controlar: o dono, qualquer um da conta; o membro, só os dele. */
async function meuLead(id: string) {
  const s = await exigirUsuario();
  const u = s.usuario;
  if (!acessoDaSessao(s).sdr || !u.empresaId) throw new Error("Acesso negado.");
  const lead = await prisma.sdrLead.findFirst({ where: { id: String(id), empresaId: u.empresaId, ...(ehDonoDaConta(u) ? {} : { usuarioId: u.id }) } });
  return lead ? { u, lead } : null;
}

/** Para a IA neste lead: não responde e não faz o retorno de 48 h até ser retomada. As mensagens do lead continuam sendo guardadas. */
export async function pararIaSdr(id: string): Promise<R> {
  const x = await meuLead(id);
  if (!x) return { ok: false, mensagem: "Conversa não encontrada." };
  await prisma.sdrLead.update({ where: { id: x.lead.id }, data: { iaPausada: true, iaPausaMotivo: `Parada por ${x.u.nome}.` } });
  await registrarLog(x.u, "SDR", `Lead ${x.lead.nome}: IA parada`);
  revalidatePath("/sdr/conversas");
  return { ok: true, mensagem: "IA parada neste lead: ela não responde nem chama de novo até você retomar." };
}

/** Retoma a IA: volta a responder a próxima mensagem do lead e o retorno agendado sai no horário permitido. */
export async function retomarIaSdr(id: string): Promise<R> {
  const x = await meuLead(id);
  if (!x) return { ok: false, mensagem: "Conversa não encontrada." };
  await prisma.sdrLead.update({ where: { id: x.lead.id }, data: { iaPausada: false, iaPausaMotivo: null } });
  await registrarLog(x.u, "SDR", `Lead ${x.lead.nome}: IA retomada`);
  revalidatePath("/sdr/conversas");
  return { ok: true, mensagem: "IA retomada: ela responde a próxima mensagem do lead." };
}
