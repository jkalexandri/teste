// Painel de Atendimento do SDR (decisão #317): conversas "em atendimento" agora, para o painel de até 4 telas em tempo real.
// Em atendimento = o lead teve mensagem (enviada pela IA ou recebida) nos últimos JANELA_MIN minutos.
// O dono da conta vê todas; o membro da equipe só as dos leads que estão com ele.
import "server-only";
import { prisma } from "@filapro/db";

export const JANELA_MIN = 10;
export const TELAS = 4;
const MSGS_POR_TELA = 14;

export type MensagemAoVivo = { id: string; de: "lead" | "ia" | "sistema"; texto: string; tipo: string; hora: string; entrega: number };
export type AtendimentoAoVivo = {
  leadId: string; nome: string; telefone: string; status: string; acao: string;
  /** 1 = WhatsApp principal, 2 = segundo número */
  whatsapp: 1 | 2; numeroWhatsapp: string;
  ultima: string; mensagens: MensagemAoVivo[];
};
export type PainelAoVivo = { total: number; itens: AtendimentoAoVivo[]; em: string };

export async function atendimentosAoVivo(u: { empresaId: string; id: string; dono: boolean }): Promise<PainelAoVivo> {
  const desde = new Date(Date.now() - JANELA_MIN * 60_000);
  const filtroLead = { empresaId: u.empresaId, ...(u.dono ? {} : { usuarioId: u.id }) };
  // Leads com mensagem recente, do mais recente para o mais antigo
  const recentes = await prisma.sdrConversa.groupBy({
    by: ["sdrLeadId"], where: { enviadoEm: { gte: desde }, remetente: { not: "SISTEMA" }, sdrLead: filtroLead },
    _max: { enviadoEm: true }, orderBy: { _max: { enviadoEm: "desc" } },
  });
  const escolhidos = recentes.slice(0, TELAS);
  const leads = escolhidos.length
    ? await prisma.sdrLead.findMany({ where: { id: { in: escolhidos.map((r) => r.sdrLeadId) } }, include: { sdrAcao: { select: { nome: true } } } })
    : [];
  const sessoes = await prisma.whatsappSessao.findMany({ where: { id: { in: [`sdr-${u.empresaId}`, `sdr2-${u.empresaId}`] } }, select: { id: true, numero: true } });
  const numero = (id: string) => sessoes.find((s) => s.id === id)?.numero ?? "";
  const itens: AtendimentoAoVivo[] = [];
  for (const r of escolhidos) {
    const l = leads.find((x) => x.id === r.sdrLeadId);
    if (!l) continue;
    const msgs = (await prisma.sdrConversa.findMany({ where: { sdrLeadId: l.id }, orderBy: { enviadoEm: "desc" }, take: MSGS_POR_TELA })).reverse();
    // Número do WhatsApp que atende o lead (principal quando não há outro definido)
    const sessaoId = (l as { sessaoId?: string | null }).sessaoId || `sdr-${u.empresaId}`;
    const dois = sessaoId.startsWith("sdr2-");
    itens.push({
      leadId: l.id, nome: l.nome, telefone: l.telefone, status: l.status, acao: l.sdrAcao.nome,
      whatsapp: dois ? 2 : 1, numeroWhatsapp: numero(sessaoId),
      ultima: r._max.enviadoEm!.toISOString(),
      mensagens: msgs.map((m) => ({ id: m.id, de: m.remetente === "CLIENTE" ? "lead" : m.remetente === "IA" ? "ia" : "sistema", texto: m.tipo === "audio" ? "🎤 Áudio" : m.mensagem, tipo: m.tipo, hora: m.enviadoEm.toISOString(), entrega: m.entrega })),
    });
  }
  return { total: recentes.length, itens, em: new Date().toISOString() };
}
