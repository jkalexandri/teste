"use server";

// Pausar e retomar uma Ação do SDR (decisão #270). Pausada: o motor não envia nada novo (nem 1º contato nem retorno)
// e a IA não responde; as mensagens do lead continuam sendo guardadas. Ao retomar, os retornos já vencidos saem no horário permitido.
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { exigirDonoSdr } from "@/lib/sdr-scripts";
import { registrarLog } from "@/lib/logs";

type R = { ok: boolean; mensagem: string };

async function trocar(id: string, de: "ATIVA" | "PAUSADA", para: "ATIVA" | "PAUSADA"): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const a = await prisma.sdrAcao.findFirst({ where: { id: String(id), empresaId } });
  if (!a) return { ok: false, mensagem: "Ação não encontrada." };
  if (a.status !== de) return { ok: false, mensagem: para === "PAUSADA" ? "Só uma Ação ativa pode ser pausada." : "Só uma Ação pausada pode ser retomada." };
  // Condicional: se outra aba já trocou o status, não troca de novo
  const r = await prisma.sdrAcao.updateMany({ where: { id: a.id, status: de }, data: { status: para } });
  if (!r.count) return { ok: false, mensagem: "A Ação já mudou de status. Atualize a tela." };
  await registrarLog(usuario, "SDR", `Ação ${a.nome}: ${para === "PAUSADA" ? "pausada" : "retomada"}`);
  revalidatePath("/sdr/acoes"); revalidatePath("/sdr/fila"); revalidatePath("/sdr/painel");
  return { ok: true, mensagem: para === "PAUSADA" ? "Ação pausada. Nada novo será enviado." : "Ação retomada." };
}

export async function pausarAcao(id: string): Promise<R> { return trocar(id, "ATIVA", "PAUSADA"); }
export async function retomarAcao(id: string): Promise<R> { return trocar(id, "PAUSADA", "ATIVA"); }
