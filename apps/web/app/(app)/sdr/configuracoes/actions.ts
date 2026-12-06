"use server";

// Configurações do SDR (decisão #307): envio automático de leads frios do FilaPro ao SDR. Só o dono da conta (Admin da Empresa / Usuário Individual).
import { revalidatePath } from "next/cache";
import { prisma } from "@filapro/db";
import { exigirDonoSdr } from "@/lib/sdr-scripts";
import { registrarLog } from "@/lib/logs";

type R = { ok: boolean; mensagem: string };

export async function salvarConfigSdr(ligado: boolean, horas: number, acaoId: string): Promise<R> {
  const { usuario, empresaId } = await exigirDonoSdr();
  const h = Math.floor(Number(horas));
  if (!Number.isFinite(h) || h < 1 || h > 8760) return { ok: false, mensagem: "Informe as horas sem retorno entre 1 e 8760." };
  let acao: string | null = null;
  if (acaoId) {
    const a = await prisma.sdrAcao.findFirst({ where: { id: String(acaoId), empresaId, status: { in: ["ATIVA", "PAUSADA"] } }, select: { id: true } });
    if (!a) return { ok: false, mensagem: "Escolha uma Ação ativa ou pausada." };
    acao = a.id;
  }
  if (ligado && !acao) return { ok: false, mensagem: "Escolha a Ação padrão que vai receber os leads frios (ou desligue o envio automático)." };
  await prisma.empresa.update({ where: { id: empresaId }, data: { sdrFrioAuto: !!ligado, sdrFrioHoras: h, sdrAcaoPadraoId: acao } });
  await registrarLog(usuario, "SDR", `Leads frios ao SDR: automático ${ligado ? `ligado (${h} h)` : "desligado"}`);
  revalidatePath("/sdr/configuracoes");
  return { ok: true, mensagem: "Configuração salva." };
}
