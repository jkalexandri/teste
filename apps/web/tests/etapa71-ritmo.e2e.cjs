// Teste da decisão #241: Camada 3 (curva e pausa longa) e Camada 9 (início variável e pausa de almoço opcional) no passo Antibloqueio.
// Requer: site em http://localhost:3005 e Postgres com seed.
// Uso: node apps/web/tests/etapa71-ritmo.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T71 %'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const tinha = sql(`select count(*) from "WhatsappSessao" where id='${ANA}'`) === '1';
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511999990000', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T71 Ritmo'); await p.selectOption('#produto-campanha', '__sem_vinculo');
    await p.fill('#msg', 'Oi {nome}, tudo bem? Temos uma novidade para você.');
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    const dbc = (q) => sql(`select ${q} from "Campanha" where assunto='T71 Ritmo'`);
    const c3 = p.locator('[data-testid=camada][data-camada="3"]'); const c9 = p.locator('[data-testid=camada][data-camada="9"]');

    ok('Camada 3 descreve a curva: intervalo nunca igual ao anterior e pausa longa a cada 100 envios', /nunca é igual ao do envio anterior/.test(await c3.innerText()) && /15 a 30 minutos a cada 100 envios/.test(await c3.innerText()) && !/Em breve: curva/.test(await c3.innerText()));
    ok('O resumo das regras também mostra a pausa longa', /pausa longa de 15 a 30 minutos a cada 100 envios/.test(await p.locator('[data-testid=resumo-regras]').innerText()));
    ok('Camada 9 explica o início variável (0 a 30 minutos por dia)', /0 a 30 minutos/.test(await c9.innerText()));
    const alm = p.locator('[data-testid=pausa-almoco]');
    ok('A pausa de almoço vem desligada por padrão', !(await alm.isChecked()) && /desativada/.test(await c9.innerText()));
    await alm.check(); await espera(400);
    ok('Ligar a pausa de almoço muda o texto e é salvo no rascunho', /ativada/.test(await c9.innerText()) && await ate(() => dbc(`"pausaAlmoco"::text`) === 'true'));
    await p.screenshot({ path: `${OUT}/etapa71-camada9.png`, fullPage: true });
    await p.reload({ waitUntil: 'networkidle' }); await espera(800);
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    ok('Depois de recarregar a pausa de almoço continua ligada', await p.locator('[data-testid=pausa-almoco]').isChecked());
    await p.locator('[data-testid=pausa-almoco]').uncheck();
    ok('Desligar volta ao padrão e é salvo', await ate(() => dbc(`"pausaAlmoco"::text`) === 'false'));
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); if (!tinha) sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
