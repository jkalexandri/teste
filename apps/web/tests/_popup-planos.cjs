// Ajudantes dos testes para o popup "Planos" do login (visual futurista: um cartão por plano, com quantidade e botão dentro dele).
const raiz = '[aria-label="Planos"]';
const cartao = (p, nome) => p.locator(`${raiz} article:has-text("${nome}")`).first();
/** Escolhe a quantidade (opcional) e aperta o botão do cartão do plano pelo nome. */
exports.escolherPlano = async (p, nome, qtd) => {
  const c = cartao(p, nome);
  await c.waitFor({ timeout: 60000 });
  if (qtd) await c.locator(`[data-testid=qtd-${qtd}]`).click();
  await c.locator('[data-testid=continuar-plano]').click();
};
/** Devolve o cartão do plano (para conferir total, quantidade e botão). */
exports.painelDoPlano = async (p, nome) => {
  const c = cartao(p, nome);
  await c.waitFor({ timeout: 60000 });
  return c;
};
