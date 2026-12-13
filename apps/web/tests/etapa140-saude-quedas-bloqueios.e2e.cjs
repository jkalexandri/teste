// Saúde do número com quedas e bloqueios (decisão #416): 3+ quedas = Atenção, 8+ = Ruim, bloqueio (401/403) = Ruim, mesmo com poucos envios.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -qAtc "${q}"`).toString().trim();
let falhas = 0;
const ok = (n, c) => { console.log((c ? 'PASSOU' : 'FALHOU') + ' — ' + n); if (!c) falhas++; };
(async () => {
  const uid = sql(`select id from \\"Usuario\\" where email='usuario@disparopro.com.br'`);
  const EMP = sql(`select \\"empresaId\\" from \\"Usuario\\" where id='${uid}'`);
  const extrasAntes = sql(`select \\"whatsappsExtras\\" from \\"Empresa\\" where id='${EMP}'`);
  const principalAntes = sql(`select count(*) from \\"WhatsappSessao\\" where id='${uid}'`);
  const limpar = () => { sql(`delete from \\"EventoSessao\\" where \\"sessaoId\\" like 't124-%'`); sql(`delete from \\"WhatsappSessao\\" where id like 't124-%'`); if (principalAntes === '0') sql(`delete from \\"WhatsappSessao\\" where id='${uid}'`); sql(`update \\"Empresa\\" set \\"whatsappsExtras\\"=${extrasAntes} where id='${EMP}'`); };
  limpar();
  sql(`update \\"Empresa\\" set \\"whatsappsExtras\\"=4 where id='${EMP}'`);
  if (principalAntes === '0') sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,apelido,status,\\"atualizadoEm\\",ordem) values ('${uid}','${uid}','5511932849999','','CONECTADO',now(),0)`);
  sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,\\"ultimoNumero\\",apelido,status,\\"atualizadoEm\\",ordem) values ('t124-a','${uid}','5511971550411','5511971550411','A','CONECTADO',now(),1),('t124-b','${uid}','5511971550412','5511971550412','B','CONECTADO',now(),2),('t124-c','${uid}','5511971550413','5511971550413','C','CONECTADO',now(),3),('t124-d','${uid}','5511971550414','5511971550414','D','CONECTADO',now(),4)`);
  const ev = (s, tipo, n, dias = 1) => { for (let i = 0; i < n; i++) sql(`insert into \\"EventoSessao\\"(id,\\"sessaoId\\",tipo,codigo,em) values ('t124-e-${s}-${tipo}-${dias}-${i}','${s}','${tipo}',${tipo === 'QUEDA' ? 428 : 403},now() - interval '${dias} days')`); };
  ev('t124-a', 'QUEDA', 2);            // 2 quedas: ainda "Poucos dados"
  ev('t124-b', 'QUEDA', 3);            // 3 quedas: Atenção
  ev('t124-c', 'QUEDA', 8);            // 8 quedas: Ruim
  ev('t124-d', 'BLOQUEIO', 1);         // bloqueio: Ruim
  ev('t124-a', 'QUEDA', 5, 9);         // quedas com mais de 7 dias não contam
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 1366, height: 1000 } }); const p = await c.newPage();
    await p.goto('http://localhost:3005/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual'); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard', { timeout: 30000 });
    await p.goto('http://localhost:3005/whatsapp', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
    const linhas = await p.locator('[data-testid=saude-numero]').allInnerTexts();
    const achar = (tag) => linhas.find((t) => t.includes(tag)) || '';
    console.log(JSON.stringify(linhas));
    ok('2 quedas (e 5 antigas que não contam): continua "Poucos dados"', /Poucos dados/.test(linhas[1] || '') && /2 quedas/.test(linhas[1] || ''));
    ok('3 quedas: Atenção', /Atenção/.test(linhas[2] || '') && /3 quedas/.test(linhas[2] || ''));
    ok('8 quedas: Ruim', /Ruim/.test(linhas[3] || '') && /8 quedas/.test(linhas[3] || ''));
    ok('1 bloqueio: Ruim, mesmo com poucos envios', /Ruim/.test(linhas[4] || '') && /1 bloqueio/.test(linhas[4] || ''));
    ok('sem estouro (1366 px)', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await c.close();
    const m = await b.newContext({ viewport: { width: 320, height: 800 }, userAgent: devices['Pixel 7'].userAgent, hasTouch: true, isMobile: true }); const q = await m.newPage();
    await q.goto('http://localhost:3005/login', { waitUntil: 'networkidle' }); await q.click('text=Módulo Individual'); await q.fill('#email', 'usuario@disparopro.com.br'); await q.fill('#senha', 'User@12345678'); await q.click('button[type=submit]'); await q.waitForURL('**/dashboard', { timeout: 30000 });
    await q.goto('http://localhost:3005/whatsapp', { waitUntil: 'networkidle' }); await q.waitForTimeout(1500);
    ok('celular 320 px: sem estouro', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await m.close();
  } finally { limpar(); await b.close(); }
  console.log(falhas ? `${falhas} falha(s)` : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})();
