// Teste de ponta a ponta da decisão #212: o Dashboard (todos os perfis) atualiza os números sozinho, sem recarregar a página.
// Uso: node apps/web/tests/etapa49-dashboard-tempo-real.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 14000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await espera(300); } return false; };
(async () => {
  const USU = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
  sql(`delete from "Lead" where nome like 'T49 %'`);
  const b = await chromium.launch();
  try {
    // Super Admin: o cartão "Leads (total)" sobe sozinho quando entra um lead
    const c = await b.newContext({ viewport: { width: 1400, height: 900 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard'); await espera(1500);
    // O Dashboard do Super Admin virou o Monitoramento (#325): a linha é <span>Leads (total) • hoje</span><b>total • hoje</b>; lê o 1º número (total)
    const valor = async (titulo) => Number((await p.locator(`xpath=//span[contains(normalize-space(.), "${titulo}")]/following-sibling::b`).first().innerText()).split('•')[0].replace(/\D/g, ''));
    const antes = await valor('Leads (total)');
    sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","atualizadoEm") values ('t49-1','T49L1','T49 Novo','5511900049991','${USU}','T49U',now()),('t49-2','T49L2','T49 Novo 2','5511900049992','${USU}','T49U',now())`);
    ok('Super Admin: "Leads (total)" sobe sozinho, sem recarregar a página', await ate(async () => (await valor('Leads (total)')) === antes + 2), `${antes} → ${await valor('Leads (total)')}`);
    sql(`delete from "Lead" where nome like 'T49 %'`);
    ok('Super Admin: ao sumir o lead, o número volta sozinho', await ate(async () => (await valor('Leads (total)')) === antes));
    await c.close();
    // Usuário: o Dashboard também se atualiza
    const c2 = await b.newContext({ viewport: { width: 1400, height: 900 } }); const p2 = await c2.newPage();
    await p2.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p2.fill('#email', 'usuario@disparopro.com.br'); await p2.fill('#senha', 'User@12345678'); await p2.click('button[type=submit]'); await p2.waitForURL('**/dashboard'); await espera(1500);
    let requisicoes = 0; p2.on('request', (r) => { if (r.url().includes('/dashboard') && r.headers()['rsc']) requisicoes++; });
    await espera(12000);
    ok('Usuário: o Dashboard pede dados novos sozinho (a cada 5 s)', requisicoes >= 2, `${requisicoes} atualizações em 12 s`);
    await c2.close();
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally { sql(`delete from "Lead" where nome like 'T49 %'`); await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
