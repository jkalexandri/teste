// Teste de ponta a ponta da decisão #208: "Selecionar todos" e "Limpar selecionados" na escolha de leads da campanha.
// Uso: node apps/web/tests/etapa46-selecionar-leads.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const USU = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
  const EMP = sql(`select "empresaId" from "Usuario" where id='${USU}'`);
  sql(`delete from "Lead" where nome like 'T46 %'`);
  for (let i = 1; i <= 6; i++) sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","empresaId","codigoUsuario","atualizadoEm") values ('t46-${i}','T46L${i}','T46 ${i <= 3 ? 'Maria' : 'Pedro'} ${i}','55119900000${i}0','${USU}','${EMP}','T46U',now())`);
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 1300, height: 1000 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas'); await espera(1200);
    await p.click('[role=tab]:has-text("Leads")'); await espera(800);
    // (decisão #357: os leads avulsos ficam sempre visíveis no passo Leads, junto dos pacotes)
    const busca = p.locator('[aria-label="Buscar leads para a campanha"]');
    await busca.fill('T46'); await espera(900);
    const escolhidos = async () => Number((await p.locator('[data-testid=contagem-leads-escolhidos]').innerText()).match(/\d+/)[0]);
    ok('Mostra os botões "Selecionar todos" e "Limpar selecionados"', (await p.locator('[data-testid=selecionar-todos-leads]').count()) === 1 && (await p.locator('[data-testid=limpar-leads]').count()) === 1);
    ok('"Limpar selecionados" começa desabilitado (nada escolhido)', await p.locator('[data-testid=limpar-leads]').isDisabled());
    ok('O botão informa quantos leads da busca serão marcados', /Selecionar todos da busca \(6\)/.test(await p.locator('[data-testid=selecionar-todos-leads]').innerText()));
    await p.click('[data-testid=selecionar-todos-leads]'); await espera(500);
    ok('"Selecionar todos" marca todos os leads da lista', (await escolhidos()) === 6 && (await p.locator('label:has-text("T46 ") input[type=checkbox]:checked').count()) === 6);
    await p.locator('label:has-text("T46 Pedro 4") input[type=checkbox]').uncheck(); await espera(300);
    ok('Dá para desmarcar um a um depois', (await escolhidos()) === 5);
    await p.screenshot({ path: OUT + '/selecionar-leads.png' });
    await p.click('[data-testid=limpar-leads]'); await espera(500);
    ok('"Limpar selecionados" desmarca todos', (await escolhidos()) === 0 && (await p.locator('label:has-text("T46 ") input[type=checkbox]:checked').count()) === 0);
    // Com a busca: seleciona só os que aparecem e mantém os já escolhidos
    await busca.fill('Maria'); await espera(900);
    await p.click('[data-testid=selecionar-todos-leads]'); await espera(400);
    ok('Com a busca "Maria", "Selecionar todos da busca" marca só os 3 que aparecem', (await escolhidos()) === 3);
    await busca.fill('Pedro 5'); await espera(900);
    await p.click('[data-testid=selecionar-todos-leads]'); await espera(400);
    ok('Uma segunda busca soma ao que já estava escolhido (3 + 1)', (await escolhidos()) === 4);
    await busca.fill('T46'); await espera(900);
    ok('Voltando à lista completa, os escolhidos continuam marcados', (await p.locator('label:has-text("T46 ") input[type=checkbox]:checked').count()) === 4);
    await c.close();
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally { sql(`delete from "Lead" where nome like 'T46 %'`); await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
