// Teste da decisão #239: Camada 7 — variável {origem} (Facebook ou Google só para lead de anúncio; o trecho some nos demais).
// Requer: site em http://localhost:3005 e Postgres com seed.
// Uso: node apps/web/tests/etapa69-origem.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T69 %'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const tinha = sql(`select count(*) from "WhatsappSessao" where id='${ANA}'`) === '1';
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511999990000', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T69 Origem'); await p.selectOption('#produto-campanha', '__sem_vinculo');
    await p.fill('#msg', 'Oi {nome}, vi que você veio pelo {origem}. Posso te ajudar com os detalhes?');
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    const c7 = p.locator('[data-testid=camada][data-camada="7"]');
    ok('O painel da Camada 7 explica a variável {origem} e que o trecho some sem anúncio', /\{origem\}/.test(await c7.innerText()) && /veio de anúncio|vindo de anúncio|de anúncio/.test(await c7.innerText()));
    const baloes = p.locator('[data-testid=previa-real-balao]');
    const t1 = await baloes.nth(0).innerText(); const t2 = await baloes.nth(1).innerText();
    ok('Prévia real: o 1º exemplo (lead de anúncio) mostra Facebook no lugar de {origem}', /pelo Facebook/.test(t1) && !/\{origem\}/.test(t1), t1.replace(/\n/g, ' ').slice(0, 160));
    ok('Prévia real: o 2º exemplo (sem anúncio) não mostra {origem} nem Facebook', !/\{origem\}/.test(t2) && !/Facebook/.test(t2.replace(/lead vindo de anúncio do Facebook/, '')), t2.replace(/\n/g, ' ').slice(0, 160));
    await p.screenshot({ path: `${OUT}/etapa69-origem.png`, fullPage: true });
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); if (!tinha) sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
