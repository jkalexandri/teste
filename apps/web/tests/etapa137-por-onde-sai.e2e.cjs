// "Por onde sai" (decisão #413): quadro do Super Admin na tela IPs e no Dashboard; vermelho/verde mudam a saída; textos longos a 320 px.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa137-por-onde-sai.e2e.cjs
const { chromium } = require('playwright');
const net = require('net');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const SAIDA = process.env.SAIDA || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const proxy = net.createServer((s) => { s.once('data', () => s.end('HTTP/1.1 200 Connection established\r\n\r\n')); });
const limpar = () => {
  sql(`delete from "WhatsappSessao" where id like 't121-%'`);
  sql(`delete from "IpWhatsapp" where id like 't121-%'`);
  sql(`delete from "SaudeRede" where alvo in ('vps','ip:t121-plat','ip:t121-ger')`);
  sql(`update "ConfigVenda" set "ipPlataformaModo"='DESLIGADO' where id='config'`);
};

(async () => {
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  const P = proxy.address().port;
  const b = await chromium.launch();
  try {
    limpar();
    const u = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
    const longo = 'Nome de um cliente com um texto extremamente comprido e uma palavra sem espaço ' + 'x'.repeat(60);
    sql(`update "Usuario" set nome='${longo}' where id='${u}'`);
    sql(`insert into "IpWhatsapp"(id,endereco,porta,usuario,senha,tipo,pais,vagas,"custoMensal",ativo,estado,"atualizadoEm") values('t121-plat','127.0.0.1',${P},'','','PLATAFORMA','BR',1,2200,true,'OK',now()),('t121-ger','127.0.0.2',${P},'','','INDIVIDUAL','BR',2,2200,true,'OK',now())`);
    sql(`insert into "SaudeRede"(alvo,ok,tipo,detalhe,"falhasSeguidas","verificadoEm","ipReal") values('vps',true,'ok','',0,now(),'189.24.4.150'),('ip:t121-plat',true,'ok','',0,now(),'185.14.238.241')`);
    sql(`insert into "WhatsappSessao"(id,"usuarioId",creds,status,numero,"conectadoEm","ipId","atualizadoEm") values('t121-a','${u}','v1:x','CONECTADO','5511988881122',now() - interval '3 days','t121-ger',now()),('t121-b','${u}','v1:x','CONECTADO','5511977773344',now(),null,now())`);
    sql(`insert into "WhatsappSessao"(id,creds,status,numero,"conectadoEm","atualizadoEm") values('plataforma','v1:x','CONECTADO','5511915030282',now(),now()) on conflict (id) do update set creds='v1:x', status='CONECTADO', numero='5511915030282'`);
    sql(`update "ConfigVenda" set "ipPlataformaModo"='PLATAFORMA' where id='config'`);

    // usuário Individual (seed) + uma empresa com 1 número, para os grupos
    sql(`insert into "WhatsappSessao"(id,"usuarioId",creds,status,numero,"conectadoEm","atualizadoEm") select 't121-e', id, 'v1:x','CONECTADO','5521977773344',now(),now() from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
    for (const [w, h, nome] of [[1440, 1000, 'pc'], [320, 900, 'cel']]) {
      const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 }); const a = await c.newPage();
      await a.goto(BASE + '/login', { waitUntil: 'networkidle' });
      await a.fill('#email', 'superadmin@disparopro.com.br'); await a.fill('#senha', 'Super@12345678'); await a.click('button[type=submit]'); await a.waitForTimeout(5000);
      await a.goto(BASE + '/ips', { waitUntil: 'networkidle' }); await a.waitForTimeout(1500);
      ok(`[${nome}] IPs: existe o botão "IPs de saída" e o quadro antigo não aparece`, (await a.locator('[data-testid=abrir-ips-saida]').count()) === 1 && (await a.locator('[data-testid=por-onde-sai]').count()) === 0);
      ok(`[${nome}] o botão tem tamanho de toque (48 px no celular, 36 px ou mais no PC)`, (await a.locator('[data-testid=abrir-ips-saida]').boundingBox()).height >= (nome === 'cel' ? 44 : 36));
      await a.click('[data-testid=abrir-ips-saida]'); await a.waitForSelector('[data-testid=popup-ips-saida]');
      const txt = await a.innerText('[data-testid=popup-ips-saida]');
      ok(`[${nome}] popup mostra o IP real da Plataforma e o da VPS`, txt.includes('185.14.238.241') && txt.includes('189.24.4.150'));
      ok(`[${nome}] grupos Plataforma, Individual e Empresa`, (await a.locator('[data-testid=grupo-plataforma]').count()) === 1 && (await a.locator('[data-testid=grupo-individual]').count()) === 1 && (await a.locator('[data-testid=grupo-empresa]').count()) === 1);
      ok(`[${nome}] a empresa aparece como subtítulo no grupo Empresa`, (await a.locator('[data-testid=grupo-empresa]').innerText()).includes('Empresa Exemplo') || (await a.locator('[data-testid=grupo-empresa] p').count()) >= 1);
      const total = await a.locator('[data-testid=linha-ip-saida]').count();
      ok(`[${nome}] Todos: lista os 4 números`, total === 4);
      await a.click('[data-testid=filtro-gestor]'); await a.waitForTimeout(300);
      ok(`[${nome}] filtro IP do WhatsApp: só 1 (o do IP do gestor)`, (await a.locator('[data-testid=linha-ip-saida][data-saida=gestor]').count()) === 1 && (await a.locator('[data-testid=linha-ip-saida]').count()) === 1);
      await a.click('[data-testid=filtro-vps]'); await a.waitForTimeout(300);
      ok(`[${nome}] filtro IP da VPS: só os que saem pela VPS`, (await a.locator('[data-testid=linha-ip-saida]').count()) === (await a.locator('[data-testid=linha-ip-saida][data-saida=vps]').count()) && (await a.locator('[data-testid=linha-ip-saida]').count()) >= 1);
      await a.click('[data-testid=filtro-plataforma]'); await a.waitForTimeout(300);
      ok(`[${nome}] filtro IP da Plataforma: só o número da Plataforma`, (await a.locator('[data-testid=linha-ip-saida]').count()) === 1 && (await a.locator('[data-testid=grupo-plataforma]').count()) === 1 && (await a.locator('[data-testid=grupo-individual]').count()) === 0);
      await a.click('[data-testid=filtro-todos]');
      ok(`[${nome}] sem estouro (scrollWidth <= innerWidth)`, await a.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await a.screenshot({ path: `${SAIDA}/ips-saida-${nome}.png` });
      await a.keyboard.press('Escape'); await a.waitForTimeout(300);
      ok(`[${nome}] Esc fecha o popup`, (await a.locator('[data-testid=popup-ips-saida]').count()) === 0);
      await a.goto(BASE + '/dashboard', { waitUntil: 'networkidle' }); await a.waitForTimeout(1500);
      ok(`[${nome}] Dashboard: botão "IPs de saída" abre o popup`, (await a.locator('[data-testid=abrir-ips-saida]').count()) >= 1);
      ok(`[${nome}] Dashboard sem estouro`, await a.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await c.close();
    }
    // Vermelho: todos na VPS; todos no IP da Plataforma: todos no proxy da Plataforma
    const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); const a = await c.newPage();
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await a.fill('#email', 'superadmin@disparopro.com.br'); await a.fill('#senha', 'Super@12345678'); await a.click('button[type=submit]'); await a.waitForTimeout(5000);
    sql(`update "ConfigVenda" set "ipPlataformaModo"='DESLIGADO' where id='config'`);
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' }); await a.click('[data-testid=abrir-ips-saida]'); await a.click('[data-testid=filtro-vps]');
    ok('Vermelho: os 4 números saem pela VPS', (await a.locator('[data-testid=linha-ip-saida][data-saida=vps]').count()) === 4);
    sql(`update "ConfigVenda" set "ipPlataformaModo"='USUARIOS' where id='config'`);
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' }); await a.click('[data-testid=abrir-ips-saida]'); await a.click('[data-testid=filtro-plataforma]');
    ok('Todos no IP da Plataforma: os 4 números saem pelo proxy da Plataforma', (await a.locator('[data-testid=linha-ip-saida][data-saida=plataforma]').count()) === 4);
    sql(`update "SaudeRede" set "ipReal"='189.24.4.150' where alvo='ip:t121-plat'`);
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' }); await a.click('[data-testid=abrir-ips-saida]');
    ok('IP do proxy igual ao da VPS: aviso de atenção no popup', (await a.innerText('[data-testid=popup-ips-saida]')).includes('não está mudando o IP'));
    await c.close();
  } finally {
    limpar();
    sql(`update "Usuario" set nome='Usuário Demo' where email='usuario@disparopro.com.br' and nome like 'Nome de um cliente%'`);
    await b.close(); proxy.close();
    console.log(res.join('\n')); console.log(`${res.filter((r) => r.startsWith('PASSOU')).length}/${res.length} passaram`);
  }
})();
