// Estorno no Asaas (Módulo 3, item A2): decide se o estorno inativa a empresa. Só funções puras.
import { valorEsperado, TOLERANCIA_CENTAVOS } from "@/lib/valor-pago";

type PedidoEstorno = { id: string; sdr?: boolean; somenteExtras: boolean; pacotesDisparos: number; valor: number; forma: string; parcelas: number };

/**
 * Só o estorno TOTAL do último pedido de plano ou renovação pago da conta inativa a empresa.
 * Não inativa: extra (WhatsApp/disparos), renovação antiga (já existe pedido de plano mais novo) e estorno parcial.
 * Nesses casos o estorno só lança no Financeiro e avisa; o Super Admin decide em Empresas.
 */
export function decidirInativarNoEstorno(o: { pedido: PedidoEstorno; valorEstornado: number; ultimoPedidoDePlanoId: string | null }): { inativa: boolean; motivo: string } {
  const p = o.pedido;
  // Pedido do SDR (decisão #257): o estorno nunca inativa a empresa; o que o estorno total faz é encerrar o SDR (tratado em asaas-avisos)
  if (p.sdr) return { inativa: false, motivo: "o pedido era do SDR (a conta não é inativada)" };
  if (p.somenteExtras || p.pacotesDisparos > 0) return { inativa: false, motivo: "o pedido era de WhatsApp extra ou de disparos extras" };
  if (o.ultimoPedidoDePlanoId && o.ultimoPedidoDePlanoId !== p.id) return { inativa: false, motivo: "o pedido não é o último de plano ou renovação pago da conta (já existe um pagamento mais novo)" };
  if (o.valorEstornado > 0 && o.valorEstornado < valorEsperado(p) - TOLERANCIA_CENTAVOS) return { inativa: false, motivo: "o estorno foi parcial (menor que o valor do pedido)" };
  return { inativa: true, motivo: "" };
}
