// CPU e RAM da VPS no dashboard (v1.144.0, decisão #326): o vigia manda "medidas"; o site guarda e mostra em %.
// Requer: app em :3005 com CRON_SECRET=segredo-teste e Postgres com seed. Uso: node apps/web/tests/etapa119-cpu-ram-vps.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const enviar = (corpo) => fetch(BASE + '/api/cron/vps', { method: 'POST', headers: { authorization: 'Bearer segredo-teste', 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
(async () => {
  sql(`delete from "MedidaVps"`); await new Promise((r) => setTimeout(r, 5000));
  // Sem medidas: o painel diz que não há dado (nunca inventa)
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1500, height: 1000 } }); const p = await ctx.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/dashboard', { waitUntil: 'networkidle' }); await p.waitForSelector('[data-testid=kpi-vps]', { timeout: 60000 });
    ok('Sem medidas: KPI não mostra % inventado', !/\d+% CPU/.test(await p.locator('[data-testid=kpi-vps]').innerText()));
    // Relatório com medidas
    const r = await enviar({ itens: [{ id: 'disco', nivel: 'ok', valor: 'disco em 44%' }], medidas: { cpu: 31, ram: 58, disco: 44, uptimeS: 90000 } });
    ok('Rota aceita o relatório com medidas', r.status === 200);
    ok('Medida gravada', sql(`select cpu||'|'||ram||'|'||disco from "MedidaVps"`) === '31|58|44');
    // Valores absurdos são ignorados; relatório antigo (sem medidas) continua valendo
    await enviar({ itens: [], medidas: { cpu: 500, ram: 'x', disco: -3 } });
    ok('Medidas inválidas são ignoradas', sql(`select count(*) from "MedidaVps"`) === '1');
    const r2 = await enviar({ itens: [] });
    ok('Vigia antigo (sem medidas) ainda funciona', r2.status === 200);
    await new Promise((r) => setTimeout(r, 5000)); // o painel guarda os dados por 4 s
    await p.goto(BASE + '/dashboard', { waitUntil: 'networkidle' }); await p.waitForSelector('[data-testid=kpi-vps]', { timeout: 60000 });
    const kpi = await p.locator('[data-testid=kpi-vps]').innerText();
    ok('Monitoramento mostra CPU 31% e RAM 58%', /31%\s*CPU/.test(kpi) && /RAM 58%/.test(kpi) && /disco 44%/.test(kpi), kpi.replace(/\n/g, ' '));
    await p.goto(BASE + '/dashboard?visao=sala', { waitUntil: 'networkidle' }); await p.waitForSelector('[data-testid=pilulas]', { timeout: 60000 });
    const pil = await p.locator('[data-testid=pilulas]').innerText();
    ok('Sala mostra CPU 31% • RAM 58% • disco 44%', /CPU 31% • RAM 58% • disco 44%/.test(pil));
    // Medida velha (mais de 40 min) some
    sql(`update "MedidaVps" set "criadoEm" = now() - interval '2 hours'`); await new Promise((r) => setTimeout(r, 5000)); // o painel guarda os dados por 4 s
    await p.goto(BASE + '/dashboard', { waitUntil: 'networkidle' }); await p.waitForSelector('[data-testid=kpi-vps]', { timeout: 60000 });
    ok('Medida velha (2 h) não aparece', !/\d+% CPU/.test(await p.locator('[data-testid=kpi-vps]').innerText()));
    // Sem autorização
    const nao = await fetch(BASE + '/api/cron/vps', { method: 'POST', body: '{}' });
    ok('Sem segredo: 401', nao.status === 401);
  } finally { sql(`delete from "MedidaVps"`); await b.close(); }
  console.log(res.join('\n')); process.exit(res.some((x) => x.startsWith('FALHOU')) ? 1 : 0);
})();
