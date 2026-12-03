// SDR Etapa 4C: Roleta SDR (participantes, fila, contador no Dashboard).
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa91-sdr-roleta.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const sdrAntes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
const permAntes = sql(`select array_to_string(permissoes, ',') from "Usuario" where id='${ANA}'`);
async function entrar(b, email, senha, modulo = 'Módulo Business') {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click(`text=${modulo}`); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
(async () => {
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`update "Usuario" set permissoes = array_remove(permissoes,'sdr'), "naRoletaSdr"=false where id='${ANA}'`);
  const b = await chromium.launch();
  try {
    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    await ana.goto(BASE + '/sdr/roleta').catch(() => null); await espera(1200);
    ok('Equipe não abre /sdr/roleta', !ana.url().endsWith('/sdr/roleta'), ana.url());

    const p = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await p.goto(BASE + '/sdr/roleta'); await espera(1500);
    ok('Admin abre a Roleta SDR', (await p.locator('[data-testid=participantes-sdr]').count()) === 1, p.url());
    ok('Sem permissão SDR a pessoa não pode ser marcada', await p.locator(`[data-testid=participa-sdr-${ANA}]`).isDisabled());
    sql(`update "Usuario" set permissoes = array_append(permissoes,'sdr') where id='${ANA}'`);
    await p.reload(); await espera(1500);
    await p.locator(`[data-testid=participa-sdr-${ANA}]`).check();
    await p.click('[data-testid=salvar-participantes-sdr]'); await espera(1500);
    ok('Salvar grava o participante', sql(`select "naRoletaSdr" from "Usuario" where id='${ANA}'`) === 't');
    await p.screenshot({ path: OUT + '/sdr-roleta.png' });
    await p.goto(BASE + '/sdr'); await espera(1200);
    ok('Dashboard SDR mostra "Leads interessados com você"', (await p.locator('[data-testid=sdr-meus-interessados]').count()) === 1);
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    sql(`update "Usuario" set "naRoletaSdr"=false, permissoes=string_to_array('${permAntes}', ',') where id='${ANA}'`);
    sql(sdrAntes ? `update "Empresa" set "sdrAte"='${sdrAntes}' where id='${EMP}'` : `update "Empresa" set "sdrAte"=null where id='${EMP}'`);
    await b.close();
  }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
