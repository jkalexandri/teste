// Memória do número (decisão #417): a nota vem do histórico do telefone e o popup mostra o que aconteceu (PC e 320 px).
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
  const limpar = () => { sql(`delete from \\"MemoriaNumero\\" where telefone like '55119994180%'`); sql(`delete from \\"WhatsappSessao\\" where id like 't141-%'`); if (principalAntes === '0') sql(`delete from \\"WhatsappSessao\\" where id='${uid}'`); sql(`update \\"Empresa\\" set \\"whatsappsExtras\\"=${extrasAntes} where id='${EMP}'`); };
  limpar();
  sql(`update \\"Empresa\\" set \\"whatsappsExtras\\"=2 where id='${EMP}'`);
  if (principalAntes === '0') sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,apelido,status,\\"atualizadoEm\\",ordem) values ('${uid}','${uid}','5511932849999','','CONECTADO',now(),0)`);
  sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,\\"ultimoNumero\\",apelido,status,\\"atualizadoEm\\",ordem) values ('t141-a','${uid}','5511999418001','5511999418001','Vendas','CONECTADO',now(),1),('t141-b','${uid}','5511999418002','5511999418002','Novo','CONECTADO',now(),2)`);
  const mes = new Date().toISOString().slice(0, 7);
  const agora = new Date().toISOString(), antes = new Date(Date.now() - 2 * 86400000).toISOString();
  // Número antigo, 400 enviados, 10% de falhas e 1 bloqueio há 2 dias; outro usuário usou antes (não aparece para o usuário comum)
  const meses = JSON.stringify({ [mes]: { 't141-a': { u: uid, env: 400, fal: 44, sem: 0, resp: 60, sair: 0, que: 2, blo: 1 }, 'outro': { u: 'outro-usuario', env: 100, fal: 0, sem: 0, resp: 10, sair: 0, que: 0, blo: 0 } } });
  const eventos = JSON.stringify([{ em: antes, t: 'BLOQUEIO', c: 403, u: uid }, { em: antes, t: 'QUEDA', c: 428, u: 'outro-usuario' }, { em: agora, t: 'TROCA', u: uid, x: 'Individual' }]);
  const usos = JSON.stringify([{ u: uid, tipo: 'Individual', em: agora }, { u: 'outro-usuario', tipo: 'SDR', em: antes }]);
  require('fs').writeFileSync('/var/tmp/t141.sql', `insert into "MemoriaNumero"(telefone,"primeiraConexaoEm",meses,eventos,usos,"atualizadoEm") values ('5511999418001', now() - interval '60 days', '${meses}'::jsonb, '${eventos}'::jsonb, '${usos}'::jsonb, now());`);
  execSync('psql -h /var/tmp -p 5433 -U postgres -d filapro -q -f /var/tmp/t141.sql');
  const b = await chromium.launch();
  const entrar = async (c, w) => { const p = await c.newPage(); await p.goto('http://localhost:3005/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual'); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard', { timeout: 30000 }); await p.goto('http://localhost:3005/whatsapp', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500); return p; };
  try {
    const c = await b.newContext({ viewport: { width: 1366, height: 1000 } }); const p = await entrar(c);
    const linhas = await p.locator('[data-testid=saude-numero]').allInnerTexts();
    const l = linhas.find((t) => /histórico/.test(t) && /Ruim/.test(t)) || '';
    ok('nota vem do histórico (bloqueio recente = Ruim) e diz "no histórico"', !!l);
    const gatilhos = p.locator('[data-testid=abrir-historico-numero]');
    await gatilhos.first().click(); await p.waitForTimeout(1800);
    // abre o cartão do número com memória (o 1º gatilho pode ser o principal, sem memória)
    let txt = await p.locator('[data-testid=popup-historico-numero]').innerText();
    if (!/9\.?8001|5511999418001/.test(txt)) { await p.click('[data-testid=historico-fechar]'); await gatilhos.nth(1).click(); await p.waitForTimeout(1800); txt = await p.locator('[data-testid=popup-historico-numero]').innerText(); }
    ok('popup mostra o telefone', /5511999418001/.test(txt));
    ok('popup mostra limite por dia reduzido pelo bloqueio (20)', /Limite por dia agora\s*20/.test(txt.replace(/\n/g, ' ')));
    ok('popup mostra bloqueio e queda do próprio uso', /Bloqueio pelo WhatsApp/.test(txt) && /Queda de conexão/.test(txt) === false);
    ok('usuário comum não vê o nome de outros nem o uso de SDR', !/SDR/.test(txt) && /Individual/.test(txt));
    ok('sem estouro com o popup aberto (1366 px)', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.click('[data-testid=historico-fechar]');
    ok('Fechar esconde o popup', (await p.locator('[data-testid=popup-historico-numero]').count()) === 0);
    await c.close();
    const m = await b.newContext({ viewport: { width: 320, height: 800 }, userAgent: devices['Pixel 7'].userAgent, hasTouch: true, isMobile: true }); const q = await entrar(m);
    await q.locator('[data-testid=abrir-historico-numero]').nth(1).click(); await q.waitForTimeout(1800);
    ok('celular 320 px: popup aberto sem estouro', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const caixa = await q.locator('[data-testid=historico-fechar]').boundingBox();
    ok('botão Fechar com 48 px ou mais', !!caixa && caixa.height >= 47.5);
    await m.close();
    // Frota do Super Admin: a nota do número vem da memória (Ruim por bloqueio recente), mesmo sem envios nos 7 dias
    const sc = await b.newContext({ viewport: { width: 1366, height: 1000 } }); const sp = await sc.newPage();
    await sp.goto('http://localhost:3005/login', { waitUntil: 'networkidle' }); await sp.fill('#email', 'superadmin@disparopro.com.br'); await sp.fill('#senha', 'Super@12345678'); await sp.click('button[type=submit]'); await sp.waitForURL('**/dashboard', { timeout: 30000 }); await sp.goto('http://localhost:3005/dashboard?visao=sala', { waitUntil: 'networkidle' }); await sp.waitForSelector('[data-testid=frota]', { timeout: 60000 });
    const fr = (await sp.locator('[data-testid=frota]').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    const mm = /Aten[çc]ão \/ Ruim (\d+) \/ (\d+)/.exec(fr) || /Ruim (\d+)/.exec(fr);
    ok('frota do Super Admin conta o número Ruim pela memória', !!mm && Number(mm[mm.length - 1]) >= 1);
    await sc.close();
  } finally { limpar(); await b.close(); }
  console.log(falhas ? `${falhas} falha(s)` : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})();
