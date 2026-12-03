"use server";

// Simulador do SDR (decisão #260): nunca envia WhatsApp real e não grava a conversa. A IA responde pelo worker.
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import type { EstadoSdr, LeadSdr, MensagemSdr, OpcaoSdr } from "@filapro/ia/src/sdr";
import { exigirDonoSdr } from "@/lib/sdr-scripts";
import { chamarWorkerJson } from "@/lib/worker";
import { registrarLog } from "@/lib/logs";

export type RespostaSimulacao =
  | { ok: true; resposta: string; estado: EstadoSdr; avisos: string[] }
  | { ok: false; mensagem: string };

/** Pede uma rodada ao motor. Se a IA respondeu, marca o script como testado (vale para o botão Aprovar). */
export async function simular(d: { scriptId: string; lead: LeadSdr; opcoes: OpcaoSdr[]; estado: EstadoSdr; mensagens: MensagemSdr[]; diaAtual: number }): Promise<RespostaSimulacao> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const script = await prisma.sdrScript.findFirst({ where: { id: String(d.scriptId), empresaId }, select: { id: true, status: true } });
  if (!script || script.status === "ARQUIVADO") return { ok: false, mensagem: "Script não encontrado." };
  const r = await chamarWorkerJson<{ ok: true; resposta: string; estado: EstadoSdr; avisos: string[] }>(
    "/sdr/simular",
    { usuarioId: usuario.id, scriptId: script.id, lead: d.lead, opcoes: d.opcoes, nomeAtendente: usuario.nome, estado: d.estado, mensagens: d.mensagens, diaAtual: d.diaAtual },
    90_000,
  );
  if (!r.ok) return { ok: false, mensagem: "mensagem" in r ? r.mensagem : "A IA não respondeu agora." };
  await prisma.sdrScript.update({ where: { id: script.id }, data: { testadoEm: new Date() } });
  return { ok: true, resposta: r.resposta, estado: r.estado, avisos: r.avisos };
}

/** Aprovar = ativar o script (exige teste depois da última mudança do conteúdo). */
export async function aprovarScript(scriptId: string): Promise<{ ok: boolean; mensagem: string }> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const s = await prisma.sdrScript.findFirst({ where: { id: String(scriptId), empresaId } });
  if (!s || s.status === "ARQUIVADO") return { ok: false, mensagem: "Script não encontrado." };
  if (!s.testadoEm || s.testadoEm < s.conteudoEm) return { ok: false, mensagem: "Faça pelo menos 1 conversa de teste com a versão atual do script." };
  await prisma.sdrScript.update({ where: { id: s.id }, data: { status: "ATIVO" } });
  await registrarLog(usuario, "SDR", `Script aprovado: ${s.nome}`);
  revalidatePath("/sdr/scripts");
  return { ok: true, mensagem: "Script aprovado. Agora ele aparece ao criar Ações." };
}
