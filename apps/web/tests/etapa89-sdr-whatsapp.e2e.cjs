// SDR Etapa 4A: WhatsApp do SDR (número dedicado, separado dos números do FilaPro).
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa89-sdr-whatsapp.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const SDR_ID = `sdr-${EMP}`;
const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const sdrAntes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
async function entrar(b, email, senha, modulo = 'Módulo Business') {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click(`text=${modulo}`); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
(async () => {
  sql(`delete from "WhatsappSessao" where id='${SDR_ID}'`);
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,sdr,"conectadoEm","atualizadoEm") values ('${SDR_ID}','${ADM}','CONECTADO','5511940000099',true,now(),now())`);
  const b = await chromium.launch();
  try {
    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    await ana.goto(BASE + '/sdr/whatsapp').catch(() => null); await espera(1200);
    ok('Equipe não abre /sdr/whatsapp', !ana.url().endsWith('/sdr/whatsapp'), ana.url());
    await ana.goto(BASE + '/ajuda'); await espera(800);
    const api = await ana.evaluate(async () => (await fetch('/api/whatsapp/sdr')).status);
    ok('Equipe não lê o estado do número do SDR pela API', api === 403, String(api));

    const p = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await p.goto(BASE + '/sdr'); await espera(800);
    ok('Item "WhatsApp do SDR" no menu do dono', (await p.locator('a[href="/sdr/whatsapp"]').count()) > 0);
    await p.goto(BASE + '/sdr/whatsapp'); await espera(2500);
    const t = await p.locator('[data-testid=conexao-sdr]').innerText();
    ok('Mostra Conectado e o número', /Conectado/.test(t) && /94000-0099/.test(t), t.replace(/\n/g, ' ').slice(0, 120));
    await p.screenshot({ path: OUT + '/sdr-whatsapp.png' });
    const api2 = await p.evaluate(async () => { const r = await fetch('/api/whatsapp/sdr'); return [r.status, (await r.json()).numero]; });
    ok('API devolve o estado do número do SDR ao dono', api2[0] === 200 && api2[1] === '5511940000099', JSON.stringify(api2));
    // O número do SDR não aparece entre os números do FilaPro
    ok('Número do SDR marcado como sdr no banco', sql(`select sdr from "WhatsappSessao" where id='${SDR_ID}'`) === 't');
    // Usuário Individual dono: acesso (precisa do SDR liberado na conta dele)
    const IND = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
    const indAntes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${IND}'`);
    sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${IND}'`);
    const IDU = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
    sql(`delete from "WhatsappSessao" where id='sdr-${IND}'`);
    sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,sdr,"atualizadoEm") values ('sdr-${IND}','${IDU}','DESCONECTADO',null,true,now())`);
    const u = await entrar(b, 'usuario@disparopro.com.br', 'User@12345678', 'Módulo Individual');
    await u.goto(BASE + '/sdr/whatsapp'); await espera(2000);
    ok('Usuário Individual (dono) abre a tela do WhatsApp do SDR', (await u.locator('[data-testid=conexao-sdr]').count()) === 1, u.url() + ' ' + (await u.locator('body').innerText()).slice(0, 80).replace(/\n/g, ' '));
    await u.goto(BASE + '/whatsapp'); await espera(1500);
    ok('Tela WhatsApp do FilaPro não lista o número do SDR', (await u.locator('text=WhatsApp do SDR').count()) === 0);
    sql(`delete from "WhatsappSessao" where id='sdr-${IND}'`);
    sql(indAntes ? `update "Empresa" set "sdrAte"='${indAntes}' where id='${IND}'` : `update "Empresa" set "sdrAte"=null where id='${IND}'`);
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    sql(`delete from "WhatsappSessao" where id='${SDR_ID}'`);
    sql(sdrAntes ? `update "Empresa" set "sdrAte"='${sdrAntes}' where id='${EMP}'` : `update "Empresa" set "sdrAte"=null where id='${EMP}'`);
    await b.close();
  }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
