// Sala de controle — bloco "Operação detalhada" e atualização ao vivo (v1.146.0, decisão #329).
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa120-sala-operacao.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const esp = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  sql(`delete from "MedidaVps"`);
  sql(`insert into "MedidaVps"(id,cpu,ram,disco,"uptimeS") values ('t120a',33,50,40,90000)`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/dashboard', { waitUntil: 'networkidle' }); await p.waitForSelector('[data-testid=visao-monitoramento]', { timeout: 60000 });
    ok('Monitoramento não tem o bloco Operação detalhada', (await p.locator('[data-testid=bloco-operacao]').count()) === 0);
    await p.goto(BASE + '/dashboard?visao=sala', { waitUntil: 'networkidle' }); await p.waitForSelector('[data-testid=bloco-operacao]', { timeout: 60000 });
    for (const id of ['campanhas', 'respostas', 'ia', 'falhas', 'top-contas', 'contas', 'vps', 'disponibilidade']) ok(`Card ${id}`, (await p.locator(`[data-testid=op-${id}]`).count()) === 1);
    const txt = await p.locator('[data-testid=op-campanhas]').innerText();
    const and = sql(`select count(*) from "Campanha" where status='EM_ANDAMENTO'`);
    ok('Campanhas em andamento = banco', new RegExp(`^${and}\\s*\\n?\\s*em andamento`, 'm').test(txt.replace(/\n+/g, '\n')) || txt.includes(and), `banco=${and}`);
    ok('VPS mostra CPU 33%', /CPU\s*33%/.test((await p.locator('[data-testid=op-vps]').innerText()).replace(/\n/g, ' ')));
    ok('Disponibilidade tem 30 quadros', (await p.locator('[data-testid=op-disponibilidade] i').count()) === 30);
    // Ao vivo: muda o dado no banco e a tela se atualiza sozinha, sem recarregar
    sql(`insert into "MedidaVps"(id,cpu,ram,disco,"uptimeS",\"criadoEm\") values ('t120b',77,61,40,90100, now() + interval '1 second')`);
    await p.waitForFunction(() => /CPU\s*77%/.test((document.querySelector('[data-testid=op-vps]') || {}).innerText?.replace(/\n/g, ' ') || ''), null, { timeout: 25000 }).then(() => ok('Atualiza ao vivo (CPU 33% → 77%) sem recarregar', true), () => ok('Atualiza ao vivo (CPU 33% → 77%) sem recarregar', false));
    // Pílula da Sala no bloco principal também acompanha
    await p.waitForFunction(() => /CPU 77%/.test(document.querySelector('[data-testid=pilulas]')?.textContent || ''), null, { timeout: 15000 }).then(() => ok('Pílula VPS ao vivo (CPU 77%)', true), () => ok('Pílula VPS ao vivo (CPU 77%)', false));
    // Tema
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    const claro = await p.locator('[data-testid=op-campanhas]').evaluate((e) => getComputedStyle(e).backgroundColor.replace(/\s/g, ''));
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const escuro = await p.locator('[data-testid=op-campanhas]').evaluate((e) => getComputedStyle(e).backgroundColor.replace(/\s/g, ''));
    ok('Bloco segue o tema (claro e escuro)', claro === 'rgb(255,255,255)' && escuro === 'rgb(14,24,21)', `${claro} / ${escuro}`);
  } finally { sql(`delete from "MedidaVps"`); await b.close(); }
  console.log(res.join('\n')); process.exit(res.some((x) => x.startsWith('FALHOU')) ? 1 : 0);
})();
