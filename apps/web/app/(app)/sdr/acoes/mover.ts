"use server";

// Mover lead entre Ações e excluir Ação do SDR (decisão #315). Só o dono da conta.
// Mover: o lead leva histórico e status; o SDR passa a usar o script/horário da Ação nova.
// Excluir Ação com leads: os leads vão NA HORA para a Ação escolhida (telefone que já existe lá é descartado, só com confirmação).
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { exigirDonoSdr } from "@/lib/sdr-scripts";
import { registrarLog } from "@/lib/logs";

type R = { ok: boolean; mensagem: string; precisaConfirmar?: boolean; duplicados?: number };

/** Ação de destino válida: da conta, ATIVA ou PAUSADA (rascunho não recebe lead). */
async function destinoValido(id: string, empresaId: string, excetoId: string) {
  const d = await prisma.sdrAcao.findFirst({ where: { id: String(id), empresaId } });
  if (!d) return { erro: "Ação de destino não encontrada." as const };
  if (d.id === excetoId) return { erro: "Escolha uma Ação diferente." as const };
  if (d.status !== "ATIVA" && d.status !== "PAUSADA") return { erro: "A Ação de destino precisa estar Ativa ou Pausada." as const };
  return { destino: d };
}

/** Passa um lead (com a fila de envio e as opções próprias dele) para outra Ação. */
function passarLead(leadId: string, destinoId: string) {
  return [
    prisma.sdrFilaEnvio.updateMany({ where: { sdrLeadId: leadId }, data: { sdrAcaoId: destinoId } }),
    prisma.sdrOpcao.updateMany({ where: { sdrLeadId: leadId }, data: { sdrAcaoId: destinoId } }),
    prisma.sdrLead.update({ where: { id: leadId }, data: { sdrAcaoId: destinoId } }),
  ];
}

export async function moverLead(leadId: string, destinoId: string): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const lead = await prisma.sdrLead.findFirst({ where: { id: String(leadId), empresaId }, include: { sdrAcao: { select: { nome: true } } } });
  if (!lead) return { ok: false, mensagem: "Lead não encontrado." };
  const v = await destinoValido(destinoId, empresaId, lead.sdrAcaoId);
  if (v.erro) return { ok: false, mensagem: v.erro };
  const repetido = await prisma.sdrLead.findFirst({ where: { sdrAcaoId: v.destino.id, telefone: lead.telefone }, select: { id: true } });
  if (repetido) return { ok: false, mensagem: "Este telefone já está na Ação de destino." };
  await prisma.$transaction(passarLead(lead.id, v.destino.id));
  await registrarLog(usuario, "SDR", `Lead ${lead.nome} movido da Ação ${lead.sdrAcao.nome} para ${v.destino.nome}`);
  revalidatePath("/sdr/leads"); revalidatePath(`/sdr/leads/${lead.id}`); revalidatePath("/sdr/acoes"); revalidatePath("/sdr/painel");
  return { ok: true, mensagem: `Lead movido para ${v.destino.nome}.` };
}

/** Quantos leads a Ação tem (para o popup decidir se pede destino). */
export async function resumoDaAcao(acaoId: string): Promise<{ leads: number }> {
  const { empresaId } = await exigirDonoSdr();
  return { leads: await prisma.sdrLead.count({ where: { sdrAcaoId: String(acaoId), empresaId } }) };
}

/** Exclui uma Ação iniciada (Ativa/Pausada/Concluída). Com leads, `destinoId` é obrigatório. `confirmaDescarte`: aceita descartar telefones repetidos no destino. */
export async function excluirAcao(acaoId: string, destinoId: string | null, confirmaDescarte: boolean): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const acao = await prisma.sdrAcao.findFirst({ where: { id: String(acaoId), empresaId } });
  if (!acao) return { ok: false, mensagem: "Ação não encontrada." };
  if (acao.status === "RASCUNHO") return { ok: false, mensagem: "Rascunho se exclui pelo botão do rascunho." };
  const leads = await prisma.sdrLead.findMany({ where: { sdrAcaoId: acao.id }, select: { id: true, telefone: true } });
  let destinoNome = "";
  let movidos = 0, descartados = 0;
  const passos = [];
  if (leads.length) {
    if (!destinoId) return { ok: false, mensagem: "Escolha a Ação que vai receber os leads." };
    const v = await destinoValido(destinoId, empresaId, acao.id);
    if (v.erro) return { ok: false, mensagem: v.erro };
    destinoNome = v.destino.nome;
    const noDestino = new Set((await prisma.sdrLead.findMany({ where: { sdrAcaoId: v.destino.id }, select: { telefone: true } })).map((l) => l.telefone));
    const repetidos = leads.filter((l) => noDestino.has(l.telefone));
    if (repetidos.length && !confirmaDescarte) {
      return { ok: false, precisaConfirmar: true, duplicados: repetidos.length, mensagem: `${repetidos.length} lead(s) já existem na Ação de destino e serão descartados.` };
    }
    for (const l of leads) {
      if (noDestino.has(l.telefone)) { descartados++; continue; }
      passos.push(...passarLead(l.id, v.destino.id));
      movidos++;
    }
  }
  // A Ação padrão apagada deixa de valer (o dono escolhe outra em Configurações)
  passos.push(prisma.empresa.updateMany({ where: { id: empresaId, sdrAcaoPadraoId: acao.id }, data: { sdrAcaoPadraoId: null } }));
  // Os leads repetidos (descartados) saem junto, pela exclusão em cascata da Ação
  passos.push(prisma.sdrAcao.delete({ where: { id: acao.id } }));
  await prisma.$transaction(passos);
  await registrarLog(usuario, "SDR", `Ação excluída: ${acao.nome} (${movidos} lead(s) movidos${destinoNome ? ` para ${destinoNome}` : ""}${descartados ? `, ${descartados} descartados por telefone repetido` : ""})`);
  revalidatePath("/sdr/acoes"); revalidatePath("/sdr/leads"); revalidatePath("/sdr/configuracoes"); revalidatePath("/sdr/painel");
  const padrao = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { sdrAcaoPadraoId: true } });
  const aviso = padrao?.sdrAcaoPadraoId ? "" : " Escolha a Ação padrão em SDR > Configurações, se ainda não escolheu.";
  return { ok: true, mensagem: movidos ? `Ação excluída. ${movidos} lead(s) foram para ${destinoNome}.${aviso}` : `Ação excluída.${aviso}` };
}
