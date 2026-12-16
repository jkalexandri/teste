"use server";

// Ações do Super Admin sobre os pedidos (decisão #33: confirmação manual do PIX).
import { revalidatePath } from "next/cache";
import { prisma, StatusPedido } from "@filapro/db";
import { exigirSuperAdmin } from "@/lib/auth/exigir";
import { confirmarPedido } from "@/lib/confirmar-pedido";
import { apagarCobrancaAsaas } from "@/lib/asaas";
import { cancelarAssinaturaDoPedido } from "@/lib/assinatura";
import { registrarLog } from "@/lib/logs";
import { avisarSuperAdmins } from "@/lib/alertas-seguranca";

type R = { ok: boolean; mensagem: string };

/** Confirma o pagamento à mão (PIX manual ou quando o aviso do Asaas não chegou). */
export async function confirmarPagamento(id: string): Promise<R> {
  const sessao = await exigirSuperAdmin();
  const r = await confirmarPedido(id, sessao.usuario.email);
  revalidatePath("/pedidos");
  return r;
}

export async function cancelarPedido(id: string): Promise<R> {
  const sessao = await exigirSuperAdmin();
  // Cobrança no Asaas (decisão #115) é apagada junto
  const p = await prisma.pedido.findUnique({ where: { id }, select: { asaasId: true, asaasAssinaturaId: true, codigo: true, status: true } });
  const r = await prisma.pedido.updateMany({
    where: { id, status: { in: [StatusPedido.AGUARDANDO, StatusPedido.EXPIRADO] } },
    data: { status: StatusPedido.CANCELADO, canceladoEm: new Date() },
  });
  if (!r.count) return { ok: false, mensagem: "Este pedido não pode ser cancelado." };
  if (p?.asaasId) await apagarCobrancaAsaas(p.asaasId);
  // Cobrança automática (Módulo 3, item A3): assinatura que nunca foi ligada a uma conta é cancelada no Asaas junto
  const a = p ? await cancelarAssinaturaDoPedido(p) : { resultado: "nenhuma" as const };
  let mensagem = "Pedido cancelado.";
  if (a.resultado === "cancelada") {
    mensagem = "Pedido cancelado e a cobrança automática (assinatura) cancelada no Asaas.";
    await registrarLog(sessao.usuario, "PAGAMENTOS", `Pedido ${p?.codigo} cancelado; assinatura cancelada no Asaas.`, null);
  } else if (a.resultado === "falhou") {
    mensagem = "Pedido cancelado, mas não consegui cancelar a assinatura no Asaas: cancele lá pelo painel do Asaas.";
    await registrarLog(sessao.usuario, "PAGAMENTOS", `Pedido ${p?.codigo} cancelado, mas a assinatura NÃO foi cancelada no Asaas (${a.erro}).`, null);
    await avisarSuperAdmins(`⚠️ Asaas: o pedido ${p?.codigo} foi cancelado, mas a assinatura dele continua ativa no Asaas (${a.erro}). Cancele pelo painel do Asaas para não cobrar o cartão.`, "/pedidos", "asaas");
  }
  revalidatePath("/pedidos");
  return { ok: true, mensagem };
}
