// Envio de leads frios do FilaPro Leads ao SDR (decisão #307).
// O lead é MOVIDO: sai do FilaPro (some para o usuário) e vai para a Ação padrão do SDR com o histórico da conversa,
// que a IA do SDR usa para iniciar o contato. Só volta ao FilaPro se o SDR o resgatar (Roleta do FilaPro Leads).
import { prisma } from "./cliente";
import type { Prisma } from "@prisma/client";

/** Uma mensagem do histórico guardado no lead do SDR. */
export type MensagemHistorico = { autor: "LEAD" | "NOS"; texto: string; tipo: string; criadoEm: string };

const MAX_LEADS_ACAO = 5000;
const MAX_MENSAGENS = 200;

/** Lead "frio" pela regra automática: recebeu mensagem nossa, nunca respondeu, e a última mensagem nossa tem pelo menos `horas`. */
export function filtroFrio(empresaId: string, horas: number): Prisma.LeadWhereInput {
  const limite = new Date(Date.now() - horas * 3_600_000);
  return {
    empresaId, ativo: true, ultimaRespostaEm: null, status: { notIn: ["VENDA_CONCLUIDA", "PEDIU_SAIR"] }, pediuSairEm: null,
    mensagens: { some: { autor: "CAMPANHA", criadoEm: { lte: limite } }, none: { OR: [{ autor: "LEAD" }, { autor: { in: ["CAMPANHA", "IA", "USUARIO"] }, criadoEm: { gt: limite } }] } },
  };
}

/** Resumo em texto do histórico, para a IA do SDR (as mensagens mais recentes). */
export function textoDoHistorico(h: unknown, max = 30): string {
  if (!Array.isArray(h)) return "";
  return (h as MensagemHistorico[]).filter((m) => m?.texto).slice(-max).map((m) => `${m.autor === "LEAD" ? "Cliente" : "Atendente"}: ${String(m.texto).slice(0, 400)}`).join("\n");
}

export type ResultadoEnvioSdr = { ok: boolean; mensagem: string; enviados: number; ignorados: number };

/**
 * Move os leads para a Ação padrão da conta. `leadIds` já deve ter sido conferido pelo chamador (dono dos leads / regra de frio).
 * Quem está em outra Ação ativa/pausada, pediu para sair ou já comprou fica de fora.
 */
export async function enviarLeadsAoSdr(empresaId: string, leadIds: string[]): Promise<ResultadoEnvioSdr> {
  const vazio = (mensagem: string): ResultadoEnvioSdr => ({ ok: false, mensagem, enviados: 0, ignorados: 0 });
  const empresa = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { sdrAte: true, sdrAcaoPadraoId: true } });
  if (!empresa?.sdrAte || empresa.sdrAte.getTime() < Date.now()) return vazio("O SDR não está liberado nesta conta.");
  if (!empresa.sdrAcaoPadraoId) return vazio("Falta escolher a Ação padrão do SDR (SDR > Configurações).");
  const acao = await prisma.sdrAcao.findFirst({ where: { id: empresa.sdrAcaoPadraoId, empresaId, status: "ATIVA" } });
  if (!acao) return vazio("A Ação padrão do SDR não está ativa. Escolha outra em SDR > Configurações.");
  const ids = [...new Set(leadIds)].slice(0, 500);
  if (!ids.length) return vazio("Nenhum lead escolhido.");
  const leads = await prisma.lead.findMany({
    where: { id: { in: ids }, empresaId, ativo: true, status: { notIn: ["VENDA_CONCLUIDA", "PEDIU_SAIR"] }, pediuSairEm: null },
    include: { mensagens: { orderBy: { criadoEm: "desc" }, take: MAX_MENSAGENS } },
  });
  const ocupados = new Set((await prisma.sdrLead.findMany({
    where: { empresaId, telefone: { in: leads.map((l) => l.telefone) }, OR: [{ sdrAcaoId: acao.id }, { sdrAcao: { status: { in: ["ATIVA", "PAUSADA"] } } }] },
    select: { telefone: true },
  })).map((o) => o.telefone));
  const total = await prisma.sdrLead.count({ where: { sdrAcaoId: acao.id } });
  const aceitos = leads.filter((l) => !ocupados.has(l.telefone)).slice(0, Math.max(0, MAX_LEADS_ACAO - total));
  if (!aceitos.length) return { ok: false, mensagem: "Nenhum lead pôde ir ao SDR (já estão no SDR, pediram para sair, compraram ou a Ação está cheia).", enviados: 0, ignorados: ids.length };
  await prisma.$transaction(async (tx) => {
    await tx.sdrLead.createMany({
      data: aceitos.map((l) => ({
        empresaId, usuarioId: acao.usuarioId, sdrAcaoId: acao.id, nome: l.nome || "Cliente", telefone: l.telefone, produtoOrigem: acao.produtoOrigem,
        dataEntrada: l.criadoEm, motivoNaoFechamento: "Sem retorno no FilaPro Leads", origem: "FILAPRO",
        historicoFilapro: [...l.mensagens].reverse().filter((m) => m.texto.trim()).map((m): MensagemHistorico => ({ autor: m.autor === "LEAD" ? "LEAD" : "NOS", texto: m.texto, tipo: m.tipo, criadoEm: m.criadoEm.toISOString() })),
      })),
      skipDuplicates: true,
    });
    // O lead e tudo dele saem do FilaPro (as mensagens vão junto, em cascata); o histórico fica guardado no lead do SDR
    await tx.lead.deleteMany({ where: { id: { in: aceitos.map((l) => l.id) }, empresaId } });
  });
  const ignorados = ids.length - aceitos.length;
  return { ok: true, enviados: aceitos.length, ignorados, mensagem: `${aceitos.length} lead(s) enviado(s) ao SDR${ignorados ? `; ${ignorados} ficaram de fora (já no SDR, pediram para sair ou compraram)` : ""}.` };
}
