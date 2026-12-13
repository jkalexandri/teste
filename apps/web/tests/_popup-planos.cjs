// Ajudantes dos testes para o popup "Planos" do login (layout B): escolher o plano na lista e usar o painel "Seu plano".
const raiz = '[aria-label="Planos"]';
/** Clica no plano pelo nome, (opcional) escolhe a quantidade e aperta o único botão do painel. */
exports.escolherPlano = async (p, nome, qtd) => {
  await p.locator(`${raiz} article:has-text("${nome}")`).first().click();
  if (qtd) await p.locator(`${raiz} [data-testid=qtd-${qtd}]`).click();
  await p.locator(`${raiz} [data-testid=continuar-plano]`).click();
};
/** Só seleciona o plano na lista e devolve o painel "Seu plano" (para conferir total, quantidade e prazo). */
exports.painelDoPlano = async (p, nome) => {
  await p.locator(`${raiz} article:has-text("${nome}")`).first().click();
  return p.locator(`${raiz} [data-testid=painel-seu-plano]`);
};
