// Auxiliar dos testes e2e para o MENU (decisão #430).
// Super Admin no PC: o menu é a aba "Menu" (lista de grupos + quadro ao lado). Demais perfis no PC: menu suspenso (aba "MENU" embaixo de
// "FilaPro Leads"; o menu de antes, aside.menu-lateral, desce ao passar o mouse — pedido do dono, 15/12/2026).
// As funções abaixo funcionam nos dois casos, para o mesmo teste valer para qualquer perfil.

/** Abre o menu suspenso (passa o mouse na aba "MENU") e espera ele descer. Sem a aba (celular, Super Admin), não faz nada. */
async function abrirMenuSuspenso(p) {
  await p.waitForSelector('[data-testid=menu-suspenso-botao], [data-testid=menu-aba-botao], aside.menu-lateral', { state: 'attached', timeout: 15000 }).catch(() => {});
  const aba = p.locator('[data-testid=menu-suspenso-botao]').first();
  if (!(await aba.isVisible().catch(() => false))) return;
  // já aberto (o menu desce por cima da aba): não passa o mouse de novo
  if (await p.locator('aside.menu-lateral[data-aberto="1"]').first().isVisible().catch(() => false)) return;
  await aba.hover();
  await p.waitForSelector('aside.menu-lateral[data-aberto="1"]', { state: 'visible', timeout: 5000 });
  await p.waitForTimeout(250); // fim da animação de descer
}

/** O menu de lista (aside) está à mão? Abre o menu suspenso antes (no Super Admin, no PC, não existe: o menu é a aba em grupos) */
const lateralVisivel = async (p) => {
  // espera a tela montar: aparece a aba MENU, a aba do Super Admin ou o menu (evita ler cedo demais, ainda em carregamento)
  await p.waitForSelector('[data-testid=menu-suspenso-botao], aside.menu-lateral, [data-testid=menu-aba-botao]', { state: 'visible', timeout: 15000 }).catch(() => {});
  await abrirMenuSuspenso(p);
  return p.locator('aside.menu-lateral').first().isVisible().catch(() => false);
};

/** Abre o menu em aba passando o mouse sobre ela e espera a lista aparecer */
async function abrirAba(p) {
  // Já aberto: o painel cobre a aba, então não passa o mouse de novo
  if (await p.locator('[data-testid=menu-aba-painel][data-aberto="1"]').count()) return;
  await p.hover('[data-testid=menu-aba-botao]');
  await p.waitForSelector('[data-testid=menu-aba-painel][data-aberto="1"]', { timeout: 5000 });
  await p.waitForTimeout(250); // fim da animação de descer
}

/** Textos de todos os itens da aba, passando o mouse grupo a grupo (o quadro só existe com o grupo aberto) */
async function itensDaAba(p) {
  await abrirAba(p);
  const out = [...(await p.locator('[data-testid=menu-aba-dashboard]').allInnerTexts())];
  const grupos = p.locator('[data-testid^=menu-aba-grupo-]');
  const n = await grupos.count();
  for (let i = 0; i < n; i++) {
    await grupos.nth(i).hover();
    await p.waitForSelector('[data-testid=menu-aba-quadro]', { timeout: 5000 });
    out.push(...(await p.locator('[data-testid=menu-aba-quadro] a').allInnerTexts()));
  }
  return out.map((s) => s.replace(/\s+/g, ' ').trim());
}

/** Quantos itens do menu têm esse texto (barra lateral ou aba) */
async function contaNoMenu(p, texto) {
  if (await lateralVisivel(p)) return p.locator(`aside nav >> text=${texto}`).count();
  return (await itensDaAba(p)).filter((t) => t.includes(texto)).length;
}

/** Clica no item do menu pelo nome exato (barra lateral ou aba) */
async function clicarMenu(p, texto) {
  if (await lateralVisivel(p)) { await p.click(`aside nav >> text=${texto}`); return; }
  await abrirAba(p);
  if (texto === 'Dashboard') { await p.click('[data-testid=menu-aba-dashboard]'); return; }
  const grupos = p.locator('[data-testid^=menu-aba-grupo-]');
  const n = await grupos.count();
  for (let i = 0; i < n; i++) {
    await grupos.nth(i).hover();
    await p.waitForSelector('[data-testid=menu-aba-quadro]', { timeout: 5000 });
    const alvo = p.locator('[data-testid=menu-aba-quadro] a').filter({ has: p.locator(`span:text-is("${texto}")`) });
    if (await alvo.count()) { await alvo.first().click(); return; }
  }
  throw new Error(`Item "${texto}" não encontrado no menu em aba`);
}

/** Texto do item do menu pelo endereço (ex.: para ler o contador do Atendimento) */
async function textoDoItemMenu(p, href) {
  if (await lateralVisivel(p)) return p.locator(`aside nav a[href="${href}"]`).innerText();
  await abrirAba(p);
  const grupos = p.locator('[data-testid^=menu-aba-grupo-]');
  const n = await grupos.count();
  for (let i = 0; i < n; i++) {
    await grupos.nth(i).hover();
    await p.waitForSelector('[data-testid=menu-aba-quadro]', { timeout: 5000 });
    const alvo = p.locator(`[data-testid=menu-aba-quadro] a[href="${href}"]`);
    if (await alvo.count()) return alvo.first().innerText();
  }
  throw new Error(`Item ${href} não encontrado no menu em aba`);
}

/** Nomes dos grupos da aba (Vendas, Configurações…); o Dashboard fica fora, é atalho direto (decisão #446) */
async function gruposDaAba(p) {
  await abrirAba(p);
  return (await p.locator('[data-testid^=menu-aba-grupo-]').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim());
}

/** Abre o grupo que tem o item com esse endereço e devolve o item (link ou botão com cadeado) dentro do quadro; null se não achar */
async function itemDoMenu(p, href) {
  await abrirAba(p);
  const grupos = p.locator('[data-testid^=menu-aba-grupo-]');
  const n = await grupos.count();
  for (let i = 0; i < n; i++) {
    await grupos.nth(i).hover();
    await p.waitForSelector('[data-testid=menu-aba-quadro]', { timeout: 5000 });
    const alvo = p.locator(`[data-testid=menu-aba-quadro] a[href="${href}"], [data-testid=menu-aba-quadro] button[data-href="${href}"]`);
    if (await alvo.count()) return alvo.first();
  }
  return null;
}

/** Quantos itens com cadeado há no menu, somando os quadros de todos os grupos */
async function contaBloqueados(p) {
  await abrirAba(p);
  const grupos = p.locator('[data-testid^=menu-aba-grupo-]');
  const n = await grupos.count(); let total = 0;
  for (let i = 0; i < n; i++) {
    await grupos.nth(i).hover();
    await p.waitForSelector('[data-testid=menu-aba-quadro]', { timeout: 5000 });
    total += await p.locator('[data-testid=menu-aba-quadro] [data-bloqueado="1"]').count();
  }
  return total;
}

/** Clica no primeiro item com cadeado que é botão (não abre a tela: abre os planos) */
async function clicarPrimeiroBloqueado(p) {
  await abrirAba(p);
  const grupos = p.locator('[data-testid^=menu-aba-grupo-]');
  const n = await grupos.count();
  for (let i = 0; i < n; i++) {
    await grupos.nth(i).hover();
    await p.waitForSelector('[data-testid=menu-aba-quadro]', { timeout: 5000 });
    const alvo = p.locator('[data-testid=menu-aba-quadro] button[data-bloqueado="1"]');
    if (await alvo.count()) { await alvo.first().click(); return true; }
  }
  return false;
}

module.exports = { abrirMenuSuspenso, lateralVisivel, abrirAba, itensDaAba, contaNoMenu, clicarMenu, textoDoItemMenu, gruposDaAba, itemDoMenu, contaBloqueados, clicarPrimeiroBloqueado };
