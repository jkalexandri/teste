"use server";

// Transferência de leads entre o FilaPro e o SDR (decisão #261). A transferência MOVE o lead:
// ao ir para o SDR ele fica inativo no FilaPro (não recebe campanha); ao voltar, é reativado.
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
  await prisma.lead.updateMany({ where: { id: { in: entraram.map((e) => e.leadOrigemId!) }, empresaId }, data: { ativo: false } });
  await registrarLog(usuario, "SDR", `Ação ${acao.nome}: ${entraram.length} lead(s) transferido(s) do FilaPro`);
  revalidatePath("/sdr/acoes/nova");
  return { ok: true, mensagem: `${entraram.length} lead(s) transferido(s) do FilaPro${g.erros?.length ? `; ${g.erros.length} não entraram (${g.erros[0]!.motivo.toLowerCase()})` : ""}.` };
}

/** Devolve ao FilaPro leads do SDR sem interesse (o contato automático não para por falta de resposta; só por resposta, saída ou compra). */
export async function devolverAoFilaPro(sdrLeadIds: string[]): Promise<R> {
  const { sessao, usuario, empresaId } = await exigirDonoSdr();
  const ids = [...new Set((Array.isArray(sdrLeadIds) ? sdrLeadIds : []).map(String))].slice(0, 500);
  const leads = await prisma.sdrLead.findMany({ where: { id: { in: ids }, empresaId, status: "SEM_INTERESSE" } });
  if (!leads.length) return { ok: false, mensagem: "Só voltam ao FilaPro leads com status Sem interesse." };
  const comOrigem = leads.filter((l) => l.leadOrigemId);
  let voltaram = 0;
  if (comOrigem.length) {
    const r = await prisma.lead.updateMany({ where: { id: { in: comOrigem.map((l) => l.leadOrigemId!) }, empresaId }, data: { ativo: true } });
    voltaram += r.count;
  }
  // Lead que não veio do FilaPro vira lead novo, só na conta Individual (no Business o dono é o Admin, que não tem leads próprios)
  const novos = leads.filter((l) => !l.leadOrigemId);
  let semDestino = 0;
  if (novos.length) {
    if (usuario.cargo === Cargo.USUARIO) {
      const r = await adicionarLeads({ id: usuario.id, cargo: usuario.cargo, empresaId, empresa: usuario.empresa }, usuario.id, novos.map((l) => ({ nome: l.nome, telefone: l.telefone })), { origem: "SDR" });
      if ("erro" in r) semDestino = novos.length;
      else voltaram += r.salvos + r.jaEram;
    } else semDestino = novos.length;
  }
  if (!voltaram) return { ok: false, mensagem: "Nenhum lead pôde voltar ao FilaPro (só os que vieram de lá voltam numa conta de empresa)." };
  // O lead sai do SDR somente depois de ter voltado
  const sairam = leads.filter((l) => l.leadOrigemId || usuario.cargo === Cargo.USUARIO);
  await prisma.sdrLead.deleteMany({ where: { id: { in: sairam.map((l) => l.id) }, sdrAcao: { status: { not: "RASCUNHO" } } } });
  await registrarLog(usuario, "SDR", `${voltaram} lead(s) devolvido(s) ao FilaPro`);
  void sessao;
  revalidatePath("/sdr/leads");
  return { ok: true, mensagem: `${voltaram} lead(s) voltaram ao FilaPro${semDestino ? `; ${semDestino} não puderam voltar` : ""}.` };
}
