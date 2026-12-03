// Conferência do valor pago (Módulo 3, item A4): compara o que o Asaas recebeu com o que o pedido pede. Só funções puras.

/** Diferença aceita, em centavos (arredondamento). */
export const TOLERANCIA_CENTAVOS = 1;

/** Valor que cada aviso de pagamento deve trazer: o do pedido (boleto já com os 2%); cartão parcelado avisa por parcela (total ÷ parcelas). */
export function valorEsperado(p: { valor: number; forma: string; parcelas: number }) {
  return p.forma === "CARTAO" && p.parcelas > 1 ? Math.round(p.valor / p.parcelas) : p.valor;
}

/** "ok" (igual, com tolerância), "menor" (não confirma) ou "maior" (confirma e avisa). */
export function conferirValorPago(p: { valor: number; forma: string; parcelas: number }, pagoCentavos: number) {
  const esperado = valorEsperado(p);
  const dif = pagoCentavos - esperado;
  const situacao: "ok" | "menor" | "maior" = Math.abs(dif) <= TOLERANCIA_CENTAVOS ? "ok" : dif < 0 ? "menor" : "maior";
  return { situacao, esperado, pago: pagoCentavos };
}
