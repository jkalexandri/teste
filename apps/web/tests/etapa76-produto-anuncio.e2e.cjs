// Teste da decisão #248: lead de anúncio com o campo "Campanha" (nome do produto) — guardado e mostrado em Leads de anúncios.
// Requer: site em :3005 e Postgres com seed. (A ligação ao produto e o atendimento são testados no serviço 24/7.)
// Uso: node apps/web/tests/etapa76-produto-anuncio.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const USU = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const EMP = sql(`select "empresaId" from "Usuario" where id='${USU}'`);
sql(`insert into "FichaEmpresa"(id,"empresaId",nome,"atualizadoEm") values ('t76ficha','${EMP}','',now()) on conflict ("empresaId") do nothing`);
const FICHA = sql(`select id from "FichaEmpresa" where "empresaId"='${EMP}'`);
const limpar = () => { sql(`delete from "LeadAnuncio" where telefone like '5511900076%' or nome like 'T76 %'`); sql(`delete from "Lead" where telefone like '5511900076%'`); sql(`delete from "Produto" where nome like 'T76 %'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const antes = sql(`select "leadsAnuncios" from "Empresa" where id='${EMP}'`);
  const tokenAntes = sql(`select coalesce("tokenAnuncios",'') from "Usuario" where id='${USU}'`);
  sql(`update "Empresa" set "leadsAnuncios"=true where id='${EMP}'`);
  const TOKEN = 'token-t76-produto-anuncio-123456';
  sql(`update "Usuario" set "tokenAnuncios"='${TOKEN}' where id='${USU}'`);
  sql(`insert into "Produto"(id,"fichaId",nome) values ('t76prod','${FICHA}','T76 VM268 Vila Mariana')`);
  const b = await chromium.launch();
  try {
    const r = await fetch(`${BASE}/api/anuncios/${TOKEN}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: 'T76 Maria', telefone: '11900076001', campanha: 'T76 VM268', assunto: 'Quero saber o preço' }) });
    ok('O endereço do anúncio aceita o formulário com o campo campanha', r.status === 200);
    ok('O nome do produto fica guardado no lead de anúncio', sql(`select produto from "LeadAnuncio" where telefone='5511900076001'`) === 'T76 VM268');
    ok('O assunto do formulário continua igual', sql(`select assunto from "LeadAnuncio" where telefone='5511900076001'`) === 'Quero saber o preço');
    // Linhas já atendidas: uma ligada a um produto e outra com nome que não casou
    sql(`insert into "LeadAnuncio"(id,"usuarioId",origem,nome,telefone,assunto,produto,"produtoId",status,"recebidoEm") values ('t76a1','${USU}','facebook','T76 Ligado','5511900076002','Quero o preço','T76 VM268','t76prod','ATENDIDO',now()), ('t76a2','${USU}','facebook','T76 Nao achado','5511900076003','Quero o preço','Lançamento Fantasma',null,'ATENDIDO',now())`);
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/leads-anuncios'); await espera(1200);
    const linha = (nome) => p.locator('tr', { hasText: nome });
    ok('A lista mostra "Produto: nome" para o lead ligado a um produto', /Produto: T76 VM268 Vila Mariana/.test(await linha('T76 Ligado').innerText()));
    ok('Lead ainda não atendido mostra "Produto informado" (a ligação acontece no atendimento)', /Produto informado: T76 VM268/.test(await linha('T76 Maria').innerText()));
    ok('Lead atendido com nome que não casou mostra o aviso de que a IA vai perguntar', /Produto “Lançamento Fantasma” não encontrado/.test(await linha('T76 Nao achado').innerText()) && /vai perguntar/.test(await linha('T76 Nao achado').innerText()));
    ok('As instruções explicam o campo campanha com o nome do produto', (await p.locator('[data-testid=ajuda-campo-campanha]').count()) >= 1 || /campo campanha/i.test(await p.locator('body').innerText()));
    await p.screenshot({ path: `${OUT}/etapa76-anuncios.png`, fullPage: true });
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); sql(`update "Empresa" set "leadsAnuncios"=${antes === 't' ? 'true' : 'false'} where id='${EMP}'`); sql(`update "Usuario" set "tokenAnuncios"=${tokenAntes ? `'${tokenAntes}'` : 'null'} where id='${USU}'`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
