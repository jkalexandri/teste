// Teste da decisão #254: opção "Usar o nome do lead nas respostas" em Empresa | IA (padrão 1 vez por dia, salva e volta).
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa81-uso-nome-lead.e2e.cjs [pasta-prints]
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2];
(async () => {
  const USU = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
  const antes = sql(`select "usoNomeLead" from "FichaEmpresa" where "empresaId"=(select "empresaId" from "Usuario" where id='${USU}')`);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1440, height: 1100 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
  await p.goto(BASE + '/atendimento-ia/dados', { waitUntil: 'networkidle' });
  await p.locator('button:has-text("Editar dados")').click(); await p.waitForTimeout(600);
  const sel = p.locator('#ei-uso-nome');
  ok('Campo aparece com o padrão "1 vez por dia"', (await sel.count()) === 1 && (await sel.inputValue()) === 'DIA');
  ok('Três opções', (await sel.locator('option').count()) === 3);
  if (OUT) await sel.scrollIntoViewIfNeeded().then(() => p.screenshot({ path: OUT + '/uso-nome-lead.png' }));
  if (!(await p.locator('input[name=nome]').inputValue())) await p.locator('input[name=nome]').fill('Empresa Teste');
  await sel.selectOption('NUNCA');
  await p.locator('button:has-text("Salvar dados")').first().click(); await p.waitForTimeout(2500);
  ok('Salvou "Nunca" no banco', sql(`select "usoNomeLead" from "FichaEmpresa" where "empresaId"=(select "empresaId" from "Usuario" where id='${USU}')`) === 'NUNCA');
  await p.reload({ waitUntil: 'networkidle' }); await p.locator('button:has-text("Editar dados")').click(); await p.waitForTimeout(600);
  ok('Ao reabrir, continua "Nunca"', (await p.locator('#ei-uso-nome').inputValue()) === 'NUNCA');
  sql(`update "FichaEmpresa" set "usoNomeLead"='${antes || 'DIA'}' where "empresaId"=(select "empresaId" from "Usuario" where id='${USU}')`);
  await b.close(); console.log(res.join('\n')); process.exit(res.some((l) => l.startsWith('FALHOU')) ? 1 : 0);
})().catch((e) => { console.error(e); console.log(res.join('\n')); process.exit(1); });
