// Texto do aviso de renovação (Módulo 3, item M4; decisão #277). Puro (sem banco), para testar.
/** Não diz mais "o pagamento é por PIX" — a forma (PIX, boleto ou cartão) é escolhida na página do link. */
export function montarAvisoRenovacao(d: { nome: string; empresa: string; pacote: string; quando: string; link: string }) {
  const texto =
    `Olá, ${d.nome}.\n\nO acesso de ${d.empresa} ao FilaPro Leads (plano ${d.pacote}) ${d.quando}.\n\n` +
    `Para renovar — e, se quiser, trocar de plano — acesse:\n${d.link}\n\nNa página você escolhe a forma de pagamento.`;
  const html =
    `<p>Olá, ${d.nome}.</p><p>O acesso de <b>${d.empresa}</b> ao <b>FilaPro Leads</b> (plano ${d.pacote}) <b>${d.quando}</b>.</p>` +
    `<p><a href="${d.link}" style="display:inline-block;background:#0e9f5a;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:700">Renovar agora</a></p>` +
    `<p>Se quiser, você pode trocar de plano na renovação. Na página você escolhe a forma de pagamento.</p>`;
  return { texto, html };
}
