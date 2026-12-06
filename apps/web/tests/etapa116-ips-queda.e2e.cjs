// IPs dos WhatsApp (etapa 3, v1.140.0, decisão #322): tela mostra IP em queda e números aguardando a troca.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa116-ips-queda.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
(async () => {
  const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
  sql(`delete from "WhatsappSessao" where id like 't116-%'`); sql(`delete from "IpWhatsapp"`);
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 1440, height: 1100 } }); const a = await c.newPage();
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await a.fill('#email', 'superadmin@disparopro.com.br'); await a.fill('#senha', 'Super@12345678'); await a.click('button[type=submit]'); await a.waitForURL('**/dashboard');
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    ok('Sem queda: faixa de queda não aparece', (await a.locator('[data-testid=aviso-queda]').count()) === 0);

    sql(`insert into "IpWhatsapp"(id,endereco,porta,tipo,vagas,estado,"quedaEm","atualizadoEm") values ('t116-ip1','10.116.0.1',8000,'INDIVIDUAL',2,'FALHA',now(),now())`);
    sql(`insert into "WhatsappSessao"(id,"usuarioId","ipId","atualizadoEm") values ('t116-a','${U}','t116-ip1',now())`);
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    const t1 = await a.locator('[data-testid=aviso-queda]').innerText();
    ok('Queda ainda não confirmada: mostra "confirmando"', /confirmando por 5 min/.test(t1), t1.slice(0, 90));
    ok('Ainda sem números em troca', (await a.locator('[data-testid=em-troca]').count()) === 0);

    sql(`update "IpWhatsapp" set "quedaConfirmadaEm"=now() where id='t116-ip1'`);
    sql(`update "WhatsappSessao" set "trocaIp"=true where id='t116-a'`);
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    ok('Queda confirmada aparece', /caiu \(queda confirmada\)/.test(await a.locator('[data-testid=aviso-queda]').innerText()));
    ok('Mostra 1 número aguardando a troca', /1 número aguarda a troca de IP/.test(await a.locator('[data-testid=em-troca]').innerText()));
    ok('Selo "Caiu" no IP', /Caiu/.test(await a.locator('[data-testid="ip-10.116.0.1"]').innerText()));
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally { sql(`delete from "WhatsappSessao" where id like 't116-%'`); sql(`delete from "IpWhatsapp"`); await b.close(); }
  console.log(res.join('\n'));
})();
