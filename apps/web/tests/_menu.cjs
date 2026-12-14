// Auxiliar dos testes e2e para o MENU (decisão #430).
// Super Admin no PC: o menu é a aba "Menu" (lista de grupos + quadro ao lado). Demais perfis: barra lateral (aside).
// As funções abaixo funcionam nos dois casos, para o mesmo teste valer para qualquer perfil.

/** A barra lateral está visível? (no Super Admin, no PC, ela não aparece: o menu é a aba) */
const lateralVisivel = async (p) => {
  // espera a tela montar: aparece a barra lateral OU a aba Menu (evita ler cedo demais, ainda em carregamento)
  await p.waitForSelector('aside.menu-lateral, [data-testid=menu-aba-botao]', { state: 'visible', timeout: 15000 }).catch(() => {});
  return p.locator('aside.menu-lateral').first().isVisible().catch(() => false);
};

/** Abre o menu em aba passando o mouse sobre ela e espera a lista aparecer */
async function abrirAba(p) {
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

module.exports = { lateralVisivel, abrirAba, itensDaAba, contaNoMenu, clicarMenu, textoDoItemMenu };
