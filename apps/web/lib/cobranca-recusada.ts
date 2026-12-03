// Cobrança automática no cartão que não foi paga (Módulo 3, item A1): eventos do Asaas e texto do aviso ao cliente.
// Só funções puras (sem banco), para testar fácil.

/** Eventos do Asaas em que o cartão não foi cobrado: recusa, reprovação na análise de risco e atraso da cobrança. */
export const EVENTOS_COBRANCA_RECUSADA = ["PAYMENT_CREDIT_CARD_CAPTURE_REFUSED", "PAYMENT_REPROVED_BY_RISK_ANALYSIS", "PAYMENT_OVERDUE"];

/** Motivo que aparece no aviso ao Super Admin e no log. */
export function motivoDaRecusa(evento: string) {
  if (evento === "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED") return "cartão recusado";
  if (evento === "PAYMENT_REPROVED_BY_RISK_ANALYSIS") return "reprovada na análise de risco";
  return "cobrança em atraso";
}

/** E-mail ao dono da conta: o cartão não foi cobrado; o acesso continua até o vencimento e ele pode renovar pelo link. */
export function emailCobrancaRecusada(o: { nome: string; empresa: string; valor: string; vencimento: string; link: string }) {
  const assunto = "Não conseguimos cobrar seu cartão — FilaPro Leads";
  const texto =
    `Olá, ${o.nome}.\n\nA cobrança automática de ${o.valor} do plano de ${o.empresa} não foi aprovada no cartão.\n` +
    `Seu acesso continua até ${o.vencimento}.\n\nPara não perder o acesso, renove pelo link abaixo (PIX, boleto ou outro cartão):\n${o.link}\n\n` +
    `O Asaas pode tentar cobrar de novo o mesmo cartão.`;
  const html =
    `<p>Olá, ${o.nome}.</p><p>A cobrança automática de <b>${o.valor}</b> do plano de <b>${o.empresa}</b> não foi aprovada no cartão.</p>` +
    `<p>Seu acesso continua até <b>${o.vencimento}</b>.</p>` +
    `<p>Para não perder o acesso, renove pelo link abaixo (PIX, boleto ou outro cartão):</p>` +
    `<p><a href="${o.link}" style="display:inline-block;background:#0e9f5a;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:700">Renovar agora</a></p>` +
    `<p>O Asaas pode tentar cobrar de novo o mesmo cartão.</p>`;
  return { assunto, texto, html };
}
