// Limite de respostas da IA do SDR por lead por dia, configurável (v1.176.0, decisão #360).
// Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const antes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
const limite = () => sql(`select "limiteIaDia" from "FichaEmpresa" where "sdrEmpresaId"='${EMP}'`);
(async () => {
  sql(`delete from "FichaEmpresa" where "sdrEmpresaId"='${EMP}'`);
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1400, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'admin-empresa@empresaexemplo.com.br'); await p.fill('#senha', 'Admin@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/sdr/treinamento', { waitUntil: 'networkidle' }); await espera(500);
    ok('O Treinamento do SDR tem o campo do limite', (await p.locator('[data-testid=limite-sdr-valor]').count()) === 1);
    ok('A ficha do SDR nasce com o padrão de 50', limite() === '50', limite());
    ok('O campo mostra 50', (await p.locator('[data-testid=limite-sdr-valor]').inputValue()) === '50');
    await p.fill('[data-testid=limite-sdr-valor]', '80'); await p.click('[data-testid=limite-sdr-salvar]'); await espera(1500);
    ok('Salvar 80 grava na ficha do SDR', limite() === '80', limite());
    await p.fill('[data-testid=limite-sdr-valor]', '5'); await p.click('[data-testid=limite-sdr-salvar]'); await espera(1500);
    ok('Valor fora de 10 a 200 é recusado e não grava', limite() === '80', limite());
    await p.fill('[data-testid=limite-sdr-valor]', '250'); await p.click('[data-testid=limite-sdr-salvar]'); await espera(1500);
    ok('250 também é recusado', limite() === '80', limite());
    await p.goto(BASE + '/sdr/treinamento', { waitUntil: 'networkidle' }); await espera(500);
    ok('Ao reabrir, o campo mostra o valor salvo', (await p.locator('[data-testid=limite-sdr-valor]').inputValue()) === '80');
    ok('O limite do FilaPro Leads (Empresa | IA) não mudou', sql(`select count(*) from "FichaEmpresa" where "empresaId"='${EMP}' and "limiteIaDia"=80`) === '0');
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    sql(`delete from "FichaEmpresa" where "sdrEmpresaId"='${EMP}'`);
    sql(`update "Empresa" set "sdrAte"=${antes ? `'${antes}'` : 'null'} where id='${EMP}'`); await b.close();
  }
  console.log(res.join('\n')); console.log(`\nResultado: ${res.filter((r) => r.startsWith('PASSOU')).length} passaram, ${res.filter((r) => r.startsWith('FALHOU')).length} falharam`);
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
