// Usuário altera o próprio nome (Segurança).
// Uso: node apps/web/tests/etapa85-nome.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
(async () => {
  const nomeAntes = sql(`select nome from "Usuario" where email='usuario@disparopro.com.br'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual').catch(() => {});
    await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/seguranca'); await p.waitForTimeout(1500);
    ok('Segurança tem o campo Seu nome', (await p.locator('[data-testid=meu-nome]').count()) === 1);
    await p.fill('#meu-nome-campo', 'Ab'); await p.click('[data-testid=meu-nome] button[type=submit]'); await p.waitForTimeout(1000);
    ok('Nome curto demais é recusado', sql(`select nome from "Usuario" where email='usuario@disparopro.com.br'`) === nomeAntes);
    await p.fill('#meu-nome-campo', '  Maria   Teste da Silva '); await p.click('[data-testid=meu-nome] button[type=submit]'); await p.waitForTimeout(1500);
    ok('Nome alterado (espaços arrumados)', sql(`select nome from "Usuario" where email='usuario@disparopro.com.br'`) === 'Maria Teste da Silva');
    ok('O topo mostra o novo nome', /Maria Teste da Silva/.test(await p.locator('header').innerText()));
    await p.screenshot({ path: OUT + '/nome-seguranca.png' });
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 250)); }
  finally { sql(`update "Usuario" set nome='${nomeAntes.replace(/'/g, "''")}' where email='usuario@disparopro.com.br'`); await b.close(); }
  console.log(res.join('\n')); process.exit(res.some((l) => l.startsWith('FALHOU')) ? 1 : 0);
})();
