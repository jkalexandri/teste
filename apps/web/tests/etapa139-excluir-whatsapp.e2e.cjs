// Excluir WhatsApp da campanha (decisão #415): na hora, mesmo em andamento; fica no histórico como "excluído"; sempre sobra 1.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -qAtc "${q}"`).toString().trim();
let falhas = 0;
const ok = (n, c) => { console.log((c ? 'PASSOU' : 'FALHOU') + ' — ' + n); if (!c) falhas++; };
const entrar = async (p) => { await p.goto('http://localhost:3005/login'); await p.fill('input[type=email]', 'usuario@disparopro.com.br'); await p.fill('input[type=password]', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForTimeout(5000); };
(async () => {
  const uid = sql(`select id from \\"Usuario\\" where email='usuario@disparopro.com.br'`);
  const limpar = () => { sql(`delete from \\"Campanha\\" where id like 't-ex%'`); sql(`delete from \\"WhatsappSessao\\" where id like 't123-%'`); };
  limpar();
  sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,\\"ultimoNumero\\",apelido,status,\\"atualizadoEm\\",ordem) values ('t123-a','${uid}','5511971550411','5511971550411','A','CONECTADO',now(),1),('t123-b','${uid}','5511971550412','5511971550412','B','CONECTADO',now(),2),('t123-c','${uid}',null,'5511971550413','C','DESCONECTADO',now(),3)`);
  sql(`insert into \\"Campanha\\"(id,\\"usuarioId\\",\\"empresaId\\",assunto,mensagem,status,\\"totalLeads\\",sessoes,\\"atualizadoEm\\") values ('t-ex1','${uid}','teste-conta-individual','Excluir pausada','oi','PAUSADA',10,ARRAY['t123-a','t123-b','t123-c'],now()),('t-ex2','${uid}','teste-conta-individual','Excluir andamento','oi','EM_ANDAMENTO',10,ARRAY['t123-a','t123-b'],now())`);
  const b = await chromium.launch();
  try {
    // ===== PC, campanha pausada =====
    const c = await b.newContext({ viewport: { width: 1366, height: 900 } }); const p = await c.newPage(); 
    await entrar(p);
    await p.goto('http://localhost:3005/campanhas?aba=pausada', { waitUntil: 'networkidle' });
    const cartao = p.locator('article[data-campanha="Excluir pausada"]');
    await cartao.locator('text=Trocar WhatsApp').click(); await p.waitForSelector('[data-testid=lista-troca]');
    ok('Não há mais botão Excluir nem Desistir', (await p.locator('[data-testid^=troca-excluir-], [data-testid=troca-desistir]').count()) === 0);
    ok('Salvar começa desativado (nada mudou)', await p.locator('[data-testid=troca-confirmar]').isDisabled());
    await p.click('[data-testid="troca-numero-t123-c"]'); // desmarca
    ok('Salvar ativa depois de desmarcar', await p.locator('[data-testid=troca-confirmar]').isEnabled());
    await p.click('[data-testid=troca-confirmar]'); await p.waitForTimeout(2000);
    ok('Desmarcar e salvar tira o número da campanha', sql(`select array_to_string(sessoes,',') from \\"Campanha\\" where id='t-ex1'`) === 't123-a,t123-b');
    ok('Histórico guarda o número como excluído (mesmo desconectado)', sql(`select (\\"numerosAnteriores\\"->0->>'numero')||':'||(\\"numerosAnteriores\\"->0->>'tipo') from \\"Campanha\\" where id='t-ex1'`) === '5511971550413:excluido');
    ok('Pausada: sem espera de 2 minutos', sql(`select \\"trocaConfirmada\\"::text from \\"Campanha\\" where id='t-ex1'`) === 'false');
    await p.goto('http://localhost:3005/campanhas?aba=pausada', { waitUntil: 'networkidle' });
    const txt = await p.locator('article[data-campanha="Excluir pausada"]').innerText();
    ok('Cartão mostra "Usados antes" com o número e "excluído em"', /Usados antes: .*9\.7155-0413 \(excluído em \d\d\/\d\d/.test(txt));
    // Excluir até sobrar 1; o último não sai
    await p.locator('article[data-campanha="Excluir pausada"]').locator('text=Trocar WhatsApp').click(); await p.waitForSelector('[data-testid=lista-troca]');
    await p.click('[data-testid="troca-numero-t123-b"]'); await p.click('[data-testid=troca-confirmar]'); await p.waitForTimeout(2000);
    ok('Desmarcou o segundo; sobra 1', sql(`select array_to_string(sessoes,',') from \\"Campanha\\" where id='t-ex1'`) === 't123-a');
    await p.locator('article[data-campanha="Excluir pausada"]').locator('text=Trocar WhatsApp').click(); await p.waitForSelector('[data-testid=lista-troca]');
    await p.click('[data-testid="troca-numero-t123-a"]'); await p.waitForTimeout(500);
    ok('Com tudo desmarcado o Salvar fica desativado', await p.locator('[data-testid=troca-confirmar]').isDisabled());
    ok('O último WhatsApp NÃO pode ser excluído', sql(`select array_to_string(sessoes,',') from \\"Campanha\\" where id='t-ex1'`) === 't123-a');
    await c.close();
    // ===== Celular 320 px, campanha em andamento =====
    const m = await b.newContext({ viewport: { width: 320, height: 800 }, userAgent: devices['Pixel 7'].userAgent, hasTouch: true, isMobile: true }); const q = await m.newPage(); 
    await entrar(q);
    await q.goto('http://localhost:3005/campanhas', { waitUntil: 'networkidle' });
    await q.click('[data-testid=cartao-campanha]:has-text("Excluir andamento")');
    await q.click('[data-testid=trocar-whatsapp-cel]'); await q.waitForSelector('[data-testid=lista-troca]'); await q.waitForSelector('[data-testid^=troca-numero-]');
    await q.screenshot({ path: (process.env.SAIDA || '/tmp') + '/excluir-cel.png' });
    ok('Celular 320 px: popup sem estouro', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await q.click('[data-testid="troca-numero-t123-b"]'); await q.click('[data-testid=troca-confirmar]'); await q.waitForTimeout(2500);
    ok('Em andamento: desmarca, salva e a campanha continua EM_ANDAMENTO com a espera de 2 min', sql(`select status||':'||array_to_string(sessoes,',')||':'||\\"trocaConfirmada\\"::text from \\"Campanha\\" where id='t-ex2'`) === 'EM_ANDAMENTO:t123-a:true');
    ok('Em andamento: o histórico guarda como excluído', sql(`select \\"numerosAnteriores\\"->0->>'tipo' from \\"Campanha\\" where id='t-ex2'`) === 'excluido');
    await m.close();
  } finally { limpar(); await b.close(); }
  console.log(falhas ? `${falhas} falha(s)` : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})();
