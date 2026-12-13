// Números no cartão da campanha (decisão #414): número mesmo desconectado, data de criação e "Usados antes" depois da troca.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -qAtc "${q}"`).toString().trim();
let falhas = 0;
const ok = (n, c) => { console.log((c ? 'PASSOU' : 'FALHOU') + ' — ' + n); if (!c) falhas++; };
const entrar = async (p) => { await p.goto('http://localhost:3005/login'); await p.fill('input[type=email]', 'usuario@disparopro.com.br'); await p.fill('input[type=password]', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForTimeout(5000); };
(async () => {
  const uid = sql(`select id from \\"Usuario\\" where email='usuario@disparopro.com.br'`);
  const limpar = () => { sql(`delete from \\"Campanha\\" where id like 't-nc%'`); sql(`delete from \\"WhatsappSessao\\" where id like 't122-%'`); };
  limpar();
  sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,\\"ultimoNumero\\",apelido,status,\\"atualizadoEm\\",ordem) values ('t122-a','${uid}','5511971550411','5511971550411','Vendas','CONECTADO',now(),1),('t122-b','${uid}',null,'5511971550412','Suporte','DESCONECTADO',now(),2),('t122-c','${uid}','5511971550413','5511971550413','Novo','CONECTADO',now(),3)`);
  sql(`insert into \\"Campanha\\"(id,\\"usuarioId\\",\\"empresaId\\",assunto,mensagem,status,\\"totalLeads\\",sessoes,motivo,\\"atualizadoEm\\") values ('t-nc1','${uid}','teste-conta-individual','Numeros teste ${'x'.repeat(70)}','oi','PAUSADA',10,ARRAY['t122-a','t122-b'],'Pausada automaticamente: WhatsApp desconectado. Volta sozinha quando reconectar.',now())`);
  const b = await chromium.launch();
  try {
    // ===== PC =====
    const c = await b.newContext({ viewport: { width: 1366, height: 900 } }); const p = await c.newPage();
    await entrar(p);
    await p.goto('http://localhost:3005/campanhas?aba=pausada', { waitUntil: 'networkidle' });
    const cartao = p.locator('article[data-campanha^="Numeros teste"]');
    const txt = await cartao.innerText();
    ok('PC: mostra o número do WhatsApp conectado', txt.includes('9.7155-0411'));
    ok('PC: mostra o número do WhatsApp DESCONECTADO (não o texto genérico)', txt.includes('9.7155-0412') && !txt.includes('WhatsApp principal'));
    ok('PC: o desconectado vem marcado "desconectado" e o conectado não', (await cartao.locator('[data-desconectado="1"]').count()) === 1 && (await cartao.locator('[data-desconectado="0"]').count()) === 1);
    ok('PC: mostra a data de criação', (await cartao.locator('[data-testid=campanha-criada]').innerText()).startsWith('Criada em'));
    ok('PC: ainda não há "Usados antes"', (await cartao.locator('[data-testid=campanha-anteriores]').count()) === 0);
    // Troca: sai t122-a, entra t122-c
    await cartao.locator('text=Trocar WhatsApp').click(); await p.waitForSelector('[data-testid=lista-troca]');
    await p.click('[data-testid="troca-numero-t122-a"]'); await p.click('[data-testid="troca-numero-t122-c"]');
    await p.click('[data-testid=troca-confirmar]'); await p.waitForTimeout(2500);
    ok('Troca grava o número que saiu no histórico', sql(`select \\"numerosAnteriores\\"->0->>'numero' from \\"Campanha\\" where id='t-nc1'`) === '5511971550411');
    await p.goto('http://localhost:3005/campanhas?aba=pausada', { waitUntil: 'networkidle' });
    const depois = await p.locator('article[data-campanha^="Numeros teste"]').innerText();
    ok('PC: "Usados antes" mostra o número que saiu e quando', /Usados antes: .*9\.7155-0411 \(excluído em \d\d\/\d\d/.test(depois));
    ok('PC: o número novo aparece como atual', depois.includes('9.7155-0413'));
    // Voltar com o mesmo número: some do "Usados antes"
    sql(`update \\"Campanha\\" set sessoes=ARRAY['t122-a','t122-c'] where id='t-nc1'`);
    await p.goto('http://localhost:3005/campanhas?aba=pausada', { waitUntil: 'networkidle' });
    ok('PC: número que voltou para a campanha não aparece em "Usados antes"', (await p.locator('article[data-campanha^="Numeros teste"] [data-testid=campanha-anteriores]').count()) === 0);
    sql(`update \\"Campanha\\" set sessoes=ARRAY['t122-b','t122-c'] where id='t-nc1'`);
    ok('PC: sem estouro', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.screenshot({ path: (process.env.SAIDA || '/tmp') + '/numeros-campanha-pc.png' });
    await c.close();
    // ===== Celular 320 px =====
    const m = await b.newContext({ viewport: { width: 320, height: 800 }, userAgent: devices['Pixel 7'].userAgent, hasTouch: true, isMobile: true }); const q = await m.newPage();
    await entrar(q);
    await q.goto('http://localhost:3005/campanhas', { waitUntil: 'networkidle' });
    await q.click('[data-testid=cartao-campanha]:has-text("Numeros teste")'); await q.waitForTimeout(800);
    const det = await q.locator('[data-testid=campanha-numeros]').first().innerText();
    ok('Celular: detalhe mostra o número do WhatsApp desconectado', det.includes('9.7155-0412') && det.includes('desconectado'));
    ok('Celular: "Usados antes" aparece no detalhe', (await q.locator('[data-testid=campanha-anteriores]').count()) >= 1);
    ok('Celular 320 px: sem estouro', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await q.screenshot({ path: (process.env.SAIDA || '/tmp') + '/numeros-campanha-cel.png' });
    await m.close();
  } finally { limpar(); await b.close(); }
  console.log(falhas ? `${falhas} falha(s)` : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})();
