// Menu do SDR some/aparece (v1.130.7): o menu deve seguir o endereço mesmo navegando sem recarregar a página.
// Requer: app em :3005 e Postgres com seed (conta Individual com SDR liberado).
const { chromium } = require('playwright');
const { abrirMenuSuspenso } = require('./_menu.cjs'); // menu suspenso do PC (15/12/2026)
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
(async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual');
    await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/dashboard', { waitUntil: 'networkidle' });
    const temSdr = async () => (await p.locator('aside a[href="/sdr/scripts"]').count()) > 0;
    const temFila = async () => (await p.locator('aside a[href="/campanhas"]').count()) > 0;
    ok('No Dashboard: menu do FilaPro (sem Scripts do SDR)', !(await temSdr()) && (await temFila()));
    for (let i = 1; i <= 3; i++) {
      await abrirMenuSuspenso(p); await p.locator('aside a[href="/sdr"]').first().click();
      await p.waitForURL('**/sdr', { timeout: 15000 }); await p.waitForTimeout(800);
      ok(`Volta ${i}: clicar em SDR (sem recarregar) mostra o menu do SDR`, await temSdr() && !(await temFila()));
      await abrirMenuSuspenso(p); await p.locator('aside a', { hasText: 'Voltar ao FilaPro' }).first().click();
      await p.waitForURL('**/dashboard', { timeout: 15000 }); await p.waitForTimeout(800);
      ok(`Volta ${i}: voltar ao FilaPro mostra o menu do FilaPro`, !(await temSdr()) && (await temFila()));
    }
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 200)); }
  finally { await b.close(); }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
