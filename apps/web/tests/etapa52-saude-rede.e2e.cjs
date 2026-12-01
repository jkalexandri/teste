// Teste de ponta a ponta da decisão #218: a tela Número da plataforma mostra o teste de conexão com o WhatsApp (IP da VPS e proxy).
// Uso: node apps/web/tests/etapa52-saude-rede.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  sql(`delete from "TentativaLogin"`);
  const antes = sql(`select count(*) from "SaudeRede"`);
  sql(`delete from "SaudeRede"`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    sql(`update "Sessao" set "plataformaAcessoAte"=now()+interval '20 minutes' where "usuarioId" in (select id from "Usuario" where cargo='SUPERADMIN')`);
    await p.goto(BASE + '/numero-plataforma'); await espera(900);
    ok('Sem testes ainda: mostra a explicação', /Ainda sem teste/.test(await p.locator('[data-testid=saude-rede]').innerText()));
    sql(`insert into "SaudeRede"(alvo,ok,tipo,detalhe,"falhasSeguidas","verificadoEm") values ('vps',true,'ok','101 Switching Protocols',0,now()), ('proxy:socks5://proxy.exemplo:1080',false,'recusado','HTTP 405',4,now())`);
    await p.goto(BASE + '/numero-plataforma'); await espera(900);
    const t = await p.locator('[data-testid=saude-rede]').innerText();
    ok('Mostra o IP da VPS como "Aceita"', /Aceita\s+IP da VPS/.test(t.replace(/\n/g, ' ')), t.slice(0, 120));
    ok('Mostra o proxy como "Recusada" com os testes seguidos', /Recusada/.test(t) && /Proxy socks5:\/\/proxy\.exemplo:1080/.test(t) && /4 testes seguidos/.test(t) && /HTTP 405/.test(t));
    await p.screenshot({ path: `${OUT}/etapa52-saude-rede.png`, fullPage: true });
  } finally {
    sql(`delete from "SaudeRede"`); sql(`update "Sessao" set "plataformaAcessoAte"=null where "usuarioId" in (select id from "Usuario" where cargo='SUPERADMIN')`);
    await b.close(); void antes;
  }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
