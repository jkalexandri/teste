// Ajudantes dos testes para a tela Planos do Super Admin (layout B): o menu abre a lista de planos,
// o plano escolhido aparece numa linha com "Editar", e o formulário abre num card com "Salvar" fora dele.
/** Abre a categoria que tem o plano e o escolhe no menu (nome exato). */
exports.selecionarPlano = async (p, nome) => {
  const alvo = new RegExp('^\\s*' + nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');
  const grupos = await p.locator('[data-testid^=grupo-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  for (const g of grupos) {
    await p.click(`[data-testid=${g}]`); await p.waitForTimeout(250);
    const item = p.locator('[data-testid=menu-plano]').filter({ hasText: alvo });
    if (await item.count()) { await item.first().click(); await p.waitForTimeout(250); return; }
  }
  throw new Error('Plano não encontrado no menu: ' + nome);
};
/** Escolhe o plano e abre o card de edição. */
exports.editarPlano = async (p, nome) => { await exports.selecionarPlano(p, nome); await p.click('[data-testid=editar-plano]'); await p.waitForTimeout(300); };
/** Botão "Salvar" (fica fora do card). */
exports.SALVAR = 'form[role=dialog] button[type=submit]';
