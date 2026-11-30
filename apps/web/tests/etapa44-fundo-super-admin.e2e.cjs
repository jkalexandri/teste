// Teste de ponta a ponta da decisão #199: fundo animado do login nas telas Principal e Sistema do Super Admin (e só nele).
// Uso: node apps/web/tests/etapa44-fundo-super-admin.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  const entrar = async (p, email, senha, modulo) => { await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`text=${modulo}`); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard'); };
  try {
    for (const tema of ['light', 'dark']) {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
      await p.addInitScript((t) => { try { localStorage.setItem('filapro-theme', t); } catch (e) { /* sem armazenamento */ } }, tema);
      await entrar(p, 'superadmin@disparopro.com.br', 'Super@12345678');
      for (const r of ['dashboard', 'online', 'atendimento', 'comunicados', 'logs', 'seguranca', 'ajuda']) {
        await p.goto(BASE + '/' + r); await espera(900);
        ok(`${tema}: /${r} tem o fundo animado`, (await p.locator('[data-testid=fundo-circuitos]').count()) === 1);
      }
      for (const r of ['pedidos', 'empresas', 'campanhas', 'leads']) {
        await p.goto(BASE + '/' + r); await espera(700);
        ok(`${tema}: /${r} (fora de Principal e Sistema) não tem o fundo`, (await p.locator('[data-testid=fundo-circuitos]').count()) === 0);
      }
      if (tema === 'light') {
        await p.goto(BASE + '/dashboard'); await espera(1200);
        ok('O fundo é animado: tem os circuitos e os feixes de luz do login', (await p.locator('[data-testid=fundo-circuitos] svg.login-circuit').count()) === 1 && (await p.locator('[data-testid=fundo-circuitos] .light-beams, [data-testid=fundo-circuitos] [class*=beam]').count()) >= 1);
        ok('O fundo está atrás do conteúdo e não bloqueia cliques', await p.evaluate(() => { const f = document.querySelector('[data-testid=fundo-circuitos]'); const z = getComputedStyle(f); const m = document.querySelector('main').getBoundingClientRect(); const el = document.elementFromPoint(m.left + 40, m.top + 40); return z.position === 'fixed' && z.pointerEvents === 'none' && !f.contains(el); }));
        await p.click('aside >> text=Online'); await p.waitForURL('**/online'); await espera(500);
        ok('Navegar pelo menu continua funcionando com o fundo', p.url().includes('/online'));
        await p.screenshot({ path: OUT + '/fundo-claro-online.png' });
      } else { await p.goto(BASE + '/dashboard'); await espera(1200); await p.screenshot({ path: OUT + '/fundo-escuro-dashboard.png' }); }
      await c.close();
    }
    // Admin da Empresa e Usuário nunca têm o fundo
    const [a, u] = [await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()];
    await entrar(a, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business'); await espera(800);
    ok('Admin da Empresa não tem o fundo animado', (await a.locator('[data-testid=fundo-circuitos]').count()) === 0);
    await entrar(u, 'ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business'); await espera(800);
    ok('Usuário não tem o fundo animado', (await u.locator('[data-testid=fundo-circuitos]').count()) === 0);
    // Reduzir movimento: os feixes ficam desligados
    const cr = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }); const pr = await cr.newPage();
    await entrar(pr, 'superadmin@disparopro.com.br', 'Super@12345678'); await espera(1000);
    ok('Com "reduzir movimento" os feixes de luz ficam desligados', await pr.evaluate(() => { const l = document.querySelector('[data-testid=fundo-circuitos] .light-beams'); return !l || getComputedStyle(l).display === 'none'; }));
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally { await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
