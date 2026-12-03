// Escolha dos números da campanha: só números conectados podem ser marcados.
// Uso: node apps/web/tests/etapa86-numeros-conectados.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const antes = sql(`select status from "WhatsappSessao" where id='${ANA}'`);
(async () => {
  sql(`delete from "WhatsappSessao" where id like 't86-%'`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511940958380', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', numero='5511940958380', "atualizadoEm"=now()`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,"primeiraConexaoEm",ordem,"atualizadoEm") values ('t86-b','${ANA}','DESCONECTADO', now(), 1, now()), ('t86-c','${ANA}','CONECTADO', now(), 2, now())`);
  sql(`update "WhatsappSessao" set numero='5511937060513' where id='t86-c'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    const abrir = async () => { await p.goto(BASE + '/campanhas?aba=nova'); await espera(1200); await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(800); };
    await abrir();
    const cartoes = p.locator('[data-testid=cartao-numero]');
    const marcado = (c) => c.locator('input[type=checkbox]').isChecked();
    const desab = (c) => c.locator('input[type=checkbox]').isDisabled();
    const principal = cartoes.filter({ hasText: 'WhatsApp principal' }), desc = cartoes.filter({ hasText: 'desconectado' }), conec = cartoes.filter({ hasText: '93706-0513' });
    ok('Número conectado vem marcado e habilitado', (await marcado(principal)) && !(await desab(principal)));
    ok('Outro conectado vem marcado', await marcado(conec));
    ok('Número desconectado: desabilitado e desmarcado', (await desab(desc)) && !(await marcado(desc)));
    ok('Desconectado mostra "Conecte para usar"', /Conecte para usar/.test(await desc.innerText()));
    await p.screenshot({ path: OUT + '/numeros-conectados.png' });
    // Nenhum conectado: o principal continua marcado (dá para montar e agendar) e os outros ficam travados
    sql(`update "WhatsappSessao" set status='DESCONECTADO' where "usuarioId"='${ANA}'`);
    await abrir();
    ok('Nenhum conectado: só o principal fica marcado', (await marcado(principal)) && !(await marcado(conec)) && (await desab(conec)));
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 250)); }
  finally {
    sql(`delete from "WhatsappSessao" where id like 't86-%'`);
    sql(`update "WhatsappSessao" set status='${antes || 'DESCONECTADO'}' where id='${ANA}'`);
    await b.close();
  }
  console.log(res.join('\n')); process.exit(res.some((l) => l.startsWith('FALHOU')) ? 1 : 0);
})();
