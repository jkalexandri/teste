// Aparência (decisão #395): cor de cada usuário, cor padrão da plataforma e variação do login (Super Admin).
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa114-aparencia.e2e.cjs  (SAIDA define onde salvar capturas)
const { chromium } = require('playwright');
const { clicarMenu, contaNoMenu } = require('./_menu.cjs');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005'; const OUT = process.env.SAIDA || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const resetar = () => sql(`update "Usuario" set paleta=null where email in ('usuario@disparopro.com.br','superadmin@disparopro.com.br','admin-empresa@empresaexemplo.com.br'); update "ConfigVenda" set "paletaPadrao"='azulescuro', "loginVariacao"='verde'`);
(async () => {
  resetar();
  const b = await chromium.launch();
  const entrar = async (c, email, senha) => { const p = await c.newPage(); p.on('dialog', (d) => d.accept()); await p.goto(BASE + '/login'); await p.fill('input[type=email]', email); await p.fill('input[type=password]', senha); await p.click('button[type=submit]'); await p.waitForURL(/dashboard/, { timeout: 60000 }); return p; };
  const attr = (p) => p.evaluate(() => document.documentElement.getAttribute('data-paleta'));
  const limpa = (p) => p.evaluate(() => document.querySelectorAll('[data-testid=popup-sem-conexao],nextjs-portal').forEach((e) => e.remove()));
  try {
    // ===== Usuário =====
    const cu = await b.newContext({ viewport: { width: 1360, height: 800 }, colorScheme: 'light' }); const u = await entrar(cu, 'usuario@disparopro.com.br', 'User@12345678');
    ok('Menu do Usuário tem "Aparência"', (await contaNoMenu(u, 'Aparência')) === 1);
    ok('Sem escolha, a cor é a padrão (azul escuro)', (await attr(u)) === 'azulescuro');
    await u.goto(BASE + '/aparencia'); await u.waitForSelector('[data-testid=aparencia]'); await limpa(u);
    ok('Usuário vê o cartão "Padrão da plataforma" marcado', (await u.locator('[data-testid=minha-padrao]').getAttribute('aria-checked')) === 'true');
    ok('Usuário vê as 11 opções (10 cores + Clássico; #442 incluiu "Azul escuro + branco")', (await u.locator('[data-testid^=minha-]:not([data-testid=minha-padrao])').count()) === 11);
    ok('Usuário não vê o painel do padrão da plataforma nem o do login', (await u.locator('[data-testid^=padrao-]').count()) === 0 && (await u.locator('[data-testid^=login-]').count()) === 0);
    await u.click('[data-testid=minha-azul]'); await espera(1200);
    ok('Escolher Azul muda a plataforma na hora', (await attr(u)) === 'azul');
    ok('A escolha fica salva no cadastro', sql(`select paleta from "Usuario" where email='usuario@disparopro.com.br'`) === 'azul');
    await u.reload({ waitUntil: 'networkidle' }); await espera(500);
    ok('Ao recarregar continua azul', (await attr(u)) === 'azul');
    await u.screenshot({ path: OUT + '/aparencia-usuario.png' });
    await u.goto(BASE + '/dashboard'); await espera(800);
    ok('Em outra tela também é azul', (await attr(u)) === 'azul');

    // ===== Super Admin =====
    const cs = await b.newContext({ viewport: { width: 1360, height: 800 } }); const s = await entrar(cs, 'superadmin@disparopro.com.br', 'Super@12345678');
    ok('Menu do Super Admin tem "Aparência" (paridade)', (await contaNoMenu(s, 'Aparência')) === 1);
    await s.goto(BASE + '/aparencia'); await s.waitForSelector('[data-testid=aparencia]'); await limpa(s);
    ok('Super Admin vê os 3 painéis', (await s.locator('[data-testid^=minha-]').count()) === 12 && (await s.locator('[data-testid^=padrao-]').count()) === 11 && (await s.locator('[data-testid^=login-]').count()) === 4);
    await s.click('[data-testid=padrao-roxo]'); await espera(1200);
    ok('Padrão da plataforma salvo (roxo)', sql(`select "paletaPadrao" from "ConfigVenda"`) === 'roxo');
    ok('O Super Admin, que segue o padrão, vê roxo na hora', (await attr(s)) === 'roxo');
    await s.screenshot({ path: OUT + '/aparencia-superadmin.png' });
    // quem personalizou mantém; quem não personalizou muda
    await u.reload({ waitUntil: 'networkidle' }); await espera(500);
    ok('Usuário que escolheu Azul mantém o azul', (await attr(u)) === 'azul');
    await u.goto(BASE + '/aparencia'); await u.waitForSelector('[data-testid=aparencia]'); await limpa(u);
    await u.click('[data-testid=minha-padrao]'); await espera(1200);
    ok('Voltar ao "Padrão da plataforma" passa a usar o roxo', (await attr(u)) === 'roxo' && sql(`select coalesce(paleta,'NULO') from "Usuario" where email='usuario@disparopro.com.br'`) === 'NULO');
    // usuário novo (sem escolha) = padrão
    const nov = sql(`select count(*) from "Usuario" where paleta is null`); ok('Quem não escolheu fica sem cor própria (segue o padrão)', Number(nov) > 0);

    // ===== Login (todos) =====
    await s.click('[data-testid=login-azul]'); await espera(1200);
    ok('Variação do login salva (azul)', sql(`select "loginVariacao" from "ConfigVenda"`) === 'azul');
    const anon = await (await b.newContext({ viewport: { width: 1360, height: 800 } })).newPage(); await anon.goto(BASE + '/login', { waitUntil: 'networkidle' }); await espera(800);
    ok('Qualquer visitante vê o login azul', (await anon.locator('.login-shell').getAttribute('data-variacao')) === 'azul');
    ok('O login não tem botão de tema', (await anon.locator('[aria-label^="Usar tema"]').count()) === 0);
    ok('O login não usa a cor escolhida (sem data-paleta)', (await attr(anon)) === null);

    // ===== Admin da Empresa =====
    const ca = await b.newContext({ viewport: { width: 1360, height: 800 } }); const a = await (async () => { const p = await ca.newPage(); await p.goto(BASE + '/login'); await p.click('button:has-text("Módulo Business")'); await p.fill('input[type=email]', 'admin-empresa@empresaexemplo.com.br'); await p.fill('input[type=password]', 'Admin@12345678'); await p.click('button[type=submit]'); await p.waitForURL(/dashboard/, { timeout: 60000 }); return p; })();
    ok('Menu do Admin da Empresa tem "Aparência"', (await contaNoMenu(a, 'Aparência')) === 1);
    await a.goto(BASE + '/aparencia'); await a.waitForSelector('[data-testid=aparencia]');
    ok('Admin da Empresa vê só o painel dele', (await a.locator('[data-testid^=padrao-]').count()) === 0);

    // ===== Celular =====
    const cm = await b.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, colorScheme: 'light' }); const m = await entrar(cm, 'usuario@disparopro.com.br', 'User@12345678');
    await m.goto(BASE + '/aparencia'); await m.waitForSelector('[data-testid=aparencia]'); await limpa(m);
    ok('Celular: sem rolagem lateral', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await m.screenshot({ path: OUT + '/aparencia-celular.png' });
  } finally {
    await b.close(); resetar();
  }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
