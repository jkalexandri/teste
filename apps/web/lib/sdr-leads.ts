// Gravação de leads numa Ação do SDR (decisão #261), usada pela planilha, pela entrada manual e pela transferência do FilaPro.
import "server-only";
import { prisma, type Prisma } from "@filapro/db";
import type { ErroLeadSdr, LeadSdrLido } from "@/lib/sdr-importar";

export const MAX_LEADS = 5000; // por Ação
export type RLeads = { ok: boolean; mensagem: string; id?: string; adicionados?: number; erros?: ErroLeadSdr[] };

/** Grava os leads lidos: pula quem já está na Ação ou em outra Ação ATIVA/PAUSADA da conta (o cliente não recebe duas conversas). */
export async function gravarLeads(acao: { id: string; empresaId: string; usuarioId: string; produtoOrigem: string }, leads: (LeadSdrLido & { origem?: string; leadOrigemId?: string })[], origem: string, errosAntes: ErroLeadSdr[] = []): Promise<RLeads> {
  const erros = [...errosAntes];
  const total = await prisma.sdrLead.count({ where: { sdrAcaoId: acao.id } });
  if (total + leads.length > MAX_LEADS) return { ok: false, mensagem: `Cada Ação aceita até ${MAX_LEADS.toLocaleString("pt-BR")} leads.` };
  const tels = leads.map((l) => l.telefone);
  const ocupados = await prisma.sdrLead.findMany({
    where: { empresaId: acao.empresaId, telefone: { in: tels }, OR: [{ sdrAcaoId: acao.id }, { sdrAcao: { status: { in: ["ATIVA", "PAUSADA"] } } }] },
    select: { telefone: true, sdrAcaoId: true },
  });
  const nestaAcao = new Set(ocupados.filter((o) => o.sdrAcaoId === acao.id).map((o) => o.telefone));
  const emOutra = new Set(ocupados.filter((o) => o.sdrAcaoId !== acao.id).map((o) => o.telefone));
  const novos: Prisma.SdrLeadCreateManyInput[] = [];
  leads.forEach((l, i) => {
    if (nestaAcao.has(l.telefone)) return void erros.push({ linha: i + 1, nome: l.nome, telefone: l.telefone, motivo: "Já está nesta Ação" });
    if (emOutra.has(l.telefone)) return void erros.push({ linha: i + 1, nome: l.nome, telefone: l.telefone, motivo: "Já está em outra Ação ativa ou pausada" });
    novos.push({
      empresaId: acao.empresaId, usuarioId: acao.usuarioId, sdrAcaoId: acao.id, nome: l.nome, telefone: l.telefone,
      produtoOrigem: l.produtoOrigem || acao.produtoOrigem, dataEntrada: l.dataEntrada, motivoNaoFechamento: l.motivoNaoFechamento || null,
      origem: l.origem ?? origem, leadOrigemId: l.leadOrigemId ?? null,
    });
  });
  if (novos.length) await prisma.sdrLead.createMany({ data: novos, skipDuplicates: true });
  return { ok: true, adicionados: novos.length, erros, mensagem: `${novos.length} lead(s) adicionado(s)${erros.length ? ` e ${erros.length} não importado(s)` : ""}.` };
}

