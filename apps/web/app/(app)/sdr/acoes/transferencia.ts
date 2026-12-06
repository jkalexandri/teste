"use server";

// Transferência de leads do FilaPro para o SDR no assistente da Ação (decisão #261): o lead fica inativo no FilaPro enquanto a Ação é rascunho
// (remover da Ação o reativa). Ele só volta ao FilaPro se o SDR o resgatar (decisão #307). O envio comum de leads frios é feito por enviarLeadsAoSdr.
// "Sem retorno" = recebeu mensagem de campanha, nunca respondeu, não pediu para sair e não comprou.
import { revalidatePath } from "next/cache";
import { prisma, Cargo, type Prisma } from "@filapro/db";
import { exigirDonoSdr } from "@/lib/sdr-scripts";
import { gravarLeads } from "@/lib/sdr-leads";
import { adicionarLeads } from "@/lib/leads";
import { registrarLog } from "@/lib/logs";

type R = { ok: boolean; mensagem: string };
export type LeadSemRetorno = { id: string; nome: string; telefone: string; ultimoEnvio: string; envios: number };

/** Leads do FilaPro da conta que estão "sem retorno" há pelo menos `dias` dias desde o último envio. */
function filtroSemRetorno(empresaId: string, dias: number): Prisma.LeadWhereInput {
  const limite = new Date(Date.now() - dias * 86_400_000);
  return {
    empresaId, ativo: true, ultimaRespostaEm: null, status: { notIn: ["VENDA_CONCLUIDA", "PEDIU_SAIR"] }, pediuSairEm: null,
    mensagens: { some: { autor: "CAMPANHA", criadoEm: { lte: limite } }, none: { OR: [{ autor: "LEAD" }, { autor: "CAMPANHA", criadoEm: { gt: limite } }] } },
  };
}

export async function buscarSemRetorno(dias: number): Promise<{ ok: boolean; mensagem: string; leads: LeadSemRetorno[]; total: number }> {
  const { empresaId } = await exigirDonoSdr();
  const d = Math.max(1, Math.min(365, Math.floor(Number(dias)) || 7));
  const where = filtroSemRetorno(empresaId, d);
  const [total, lista] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({ where, orderBy: { criadoEm: "asc" }, take: 300, select: { id: true, nome: true, telefone: true, mensagens: { where: { autor: "CAMPANHA" }, orderBy: { criadoEm: "desc" }, select: { criadoEm: true } } } }),
  ]);
  return { ok: true, mensagem: "", total, leads: lista.map((l) => ({ id: l.id, nome: l.nome || "Cliente", telefone: l.telefone, ultimoEnvio: l.mensagens[0]!.criadoEm.toISOString(), envios: l.mensagens.length })) };
}

/** Passo 2 — traz leads sem retorno do FilaPro para o rascunho da Ação. */
export async function transferirParaAcao(acaoId: string, leadIds: string[], dias: number): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const acao = await prisma.sdrAcao.findFirst({ where: { id: String(acaoId), empresaId, status: "RASCUNHO" } });
  if (!acao) return { ok: false, mensagem: "Ação não encontrada ou já iniciada." };
  const ids = [...new Set((Array.isArray(leadIds) ? leadIds : []).map(String))].slice(0, 300);
  if (!ids.length) return { ok: false, mensagem: "Marque pelo menos 1 lead." };
  // Confere de novo que cada lead ainda é "sem retorno" (a situação pode ter mudado desde a busca)
  const leads = await prisma.lead.findMany({ where: { AND: [filtroSemRetorno(empresaId, Math.max(1, Math.min(365, Math.floor(Number(dias)) || 7))), { id: { in: ids } }] }, select: { id: true, nome: true, telefone: true, criadoEm: true } });
  if (!leads.length) return { ok: false, mensagem: "Esses leads não estão mais sem retorno." };
  const g = await gravarLeads(acao, leads.map((l) => ({ nome: l.nome || "Cliente", telefone: l.telefone, produtoOrigem: "", dataEntrada: l.criadoEm, motivoNaoFechamento: "Sem retorno nas campanhas", leadOrigemId: l.id })), "FILAPRO");
  if (!g.ok) return g;
  // Só sai do FilaPro quem realmente entrou na Ação
  const entraram = await prisma.sdrLead.findMany({ where: { sdrAcaoId: acao.id, leadOrigemId: { in: leads.map((l) => l.id) } }, select: { leadOrigemId: true } });
  const idsEntraram = entraram.map((e) => e.leadOrigemId!);
  // O histórico do lead vai junto, para a IA do SDR iniciar o contato a partir dele (decisão #307)
  for (const id of idsEntraram) {
    const ms = await prisma.mensagem.findMany({ where: { leadId: id }, orderBy: { criadoEm: "desc" }, take: 200 });
    await prisma.sdrLead.updateMany({ where: { sdrAcaoId: acao.id, leadOrigemId: id }, data: { historicoFilapro: [...ms].reverse().filter((m) => m.texto.trim()).map((m) => ({ autor: m.autor === "LEAD" ? "LEAD" : "NOS", texto: m.texto, tipo: m.tipo, criadoEm: m.criadoEm.toISOString() })) } });
  }
  await prisma.lead.updateMany({ where: { id: { in: idsEntraram }, empresaId }, data: { ativo: false } });
  await registrarLog(usuario, "SDR", `Ação ${acao.nome}: ${entraram.length} lead(s) transferido(s) do FilaPro`);
  revalidatePath("/sdr/acoes/nova");
  return { ok: true, mensagem: `${entraram.length} lead(s) transferido(s) do FilaPro${g.erros?.length ? `; ${g.erros.length} não entraram (${g.erros[0]!.motivo.toLowerCase()})` : ""}.` };
}
