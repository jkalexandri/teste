// Conversas IA: só aparece a aba do WhatsApp que tem conversa; campanhas: só números conectados (decisão #405).
const { chromium } = require('playwright'); const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -qAtc "${q}"`).toString().trim();
let falhas = 0; const ok = (n, c) => { console.log((c ? 'PASSOU' : 'FALHOU') + ' — ' + n); if (!c) falhas++; };
(async () => {
  const uid = sql(`select id from \\"Usuario\\" where email='usuario@disparopro.com.br'`);
  const limpar = () => { sql(`delete from \\"Lead\\" where id like 't118-%'`); sql(`delete from \\"WhatsappSessao\\" where id like 't118-%'`); };
  const temPrincipal = sql(`select count(*) from \\"WhatsappSessao\\" where id='${uid}'`) === '1';
  limpar();
  if (!temPrincipal) sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,apelido,status,\\"atualizadoEm\\") values ('${uid}','${uid}','5511932849999','','CONECTADO',now())`);
  const ses = (i, st) => sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,apelido,status,\\"atualizadoEm\\",ordem) values ('t118-${i}','${uid}','551197155040${i}','','${st}',now(),${i})`);
  ses(1, 'CONECTADO'); ses(2, 'CONECTADO'); ses(5, 'DESCONECTADO');
  const lead = (id, sessao) => {
    sql(`insert into \\"Lead\\"(id,codigo,nome,telefone,\\"usuarioId\\",\\"codigoUsuario\\",\\"ultimaMensagemEm\\",\\"naoLidas\\",\\"sessaoId\\",\\"atualizadoEm\\") values ('${id}','${id.toUpperCase()}','Lead ${id}','5511911110${id.slice(-3)}','${uid}','U',now(),1,'${sessao}',now())`);
  };
  lead('t118-l01', 't118-1'); // só o WhatsApp 2 tem conversa; o 3 (t118-2) não tem
  lead('t118-l02', uid);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  try {
    await p.goto('http://localhost:3005/login'); await p.fill('input[type=email]', 'usuario@disparopro.com.br'); await p.fill('input[type=password]', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForTimeout(5000);
    await p.goto('http://localhost:3005/conversas', { waitUntil: 'networkidle' });
    const abas = await p.$$eval('[data-testid=aba-chip]', (e) => e.map((x) => x.getAttribute('data-chip')));
    ok('Aba do WhatsApp com conversa aparece', abas.includes('t118-1') && abas.includes(uid));
    ok('Aba do WhatsApp sem conversa NÃO aparece', !abas.includes('t118-2') && !abas.includes('t118-5'));
    // Campanha: só conectados na escolha
    await p.goto('http://localhost:3005/campanhas?aba=nova', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
    await p.click('[role=tab]:has-text("Antibloqueio")').catch(() => undefined); await p.waitForTimeout(800);
    const txt = await p.locator('[data-testid=numeros-campanha]').innerText().catch(() => '');
    ok('Campanha: o conectado aparece e o desconectado (5º) não', /WhatsApp 3/.test(txt) && !/WhatsApp 6|WhatsApp 5/.test(txt));
  } catch (e) { ok('erro inesperado ' + String(e).slice(0, 200), false); }
  limpar(); if (!temPrincipal) sql(`delete from \\"WhatsappSessao\\" where id='${uid}'`);
  await b.close(); process.exit(falhas ? 1 : 0);
})();
