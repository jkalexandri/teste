// Trocar o WhatsApp da campanha (decisão #403): espera sem pausar, popup, desistir e confirmar com 2 min.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -qAtc "${q}"`).toString().trim();
let falhas = 0;
const ok = (n, c) => { console.log((c ? 'PASSOU' : 'FALHOU') + ' — ' + n); if (!c) falhas++; };
(async () => {
  const uid = sql(`select id from \\"Usuario\\" where email='usuario@disparopro.com.br'`);
  const n1 = 't117-a', n2 = 't117-b';
  sql(`delete from \\"Campanha\\" where id like 't-tr%'`); sql(`delete from \\"WhatsappSessao\\" where id like 't117-%'`);
  sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,apelido,status,\\"atualizadoEm\\",ordem) values ('${n1}','${uid}','5511971550411','Vendas','CONECTADO',now(),1),('${n2}','${uid}','5511971550412','Suporte','CONECTADO',now(),2)`);
  sql(`insert into \\"Campanha\\"(id,\\"usuarioId\\",\\"empresaId\\",assunto,mensagem,status,\\"totalLeads\\",sessoes,\\"atualizadoEm\\") values ('t-tr1','${uid}','teste-conta-individual','Troca teste','oi','EM_ANDAMENTO',10,ARRAY['${n1}'],now())`);
  const b = await chromium.launch(); const c = await b.newContext({ ...devices['Pixel 7'] }); const p = await c.newPage();
  await p.goto('http://localhost:3005/login'); await p.fill('input[type=email]', 'usuario@disparopro.com.br'); await p.fill('input[type=password]', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForTimeout(4000);
  await p.goto('http://localhost:3005/campanhas', { waitUntil: 'networkidle' });
  await p.click('[data-testid=cartao-campanha]:has-text("Troca teste")');
  await p.click('[data-testid=trocar-whatsapp-cel]');
  await p.waitForSelector('[data-testid=troca-numero-t117-a], [data-testid^=troca-numero-]'); // abre direto na lista (sem tela de "Pausar")
  ok('Não há mais tela "Pausar para trocar"', (await p.locator('[data-testid=troca-pausar]').count()) === 0);
  ok('Status continua EM_ANDAMENTO com a espera ligada', sql(`select status||':'||(\\"pausaTrocaAte\\" is not null) from \\"Campanha\\" where id='t-tr1'`) === 'EM_ANDAMENTO:true');
  ok('Popup lista os WhatsApp', (await p.locator('[data-testid^=troca-numero-]').count()) >= 2);
  await p.screenshot({ path: (process.env.SAIDA || '/tmp') + '/troca-popup.png' });
  await p.click('[data-testid=troca-fechar]'); await p.waitForTimeout(1500);
  ok('Fechar no × limpa a espera e segue em andamento', sql(`select status||':'||(\\"pausaTrocaAte\\" is null) from \\"Campanha\\" where id='t-tr1'`) === 'EM_ANDAMENTO:true');
  await p.click('[data-testid=trocar-whatsapp-cel]'); await p.waitForSelector('[data-testid^=troca-numero-]');
  await p.click(`[data-testid="troca-numero-${n1}"]`); await p.click(`[data-testid="troca-numero-${n2}"]`);
  await p.click('[data-testid=troca-confirmar]'); await p.waitForTimeout(2000);
  ok('Troca grava o novo número', sql(`select sessoes[1] from \\"Campanha\\" where id='t-tr1'`) === n2);
  const e = sql(`select \\"trocaConfirmada\\"::text||':'||((extract(epoch from (\\"pausaTrocaAte\\"-now()))) between 100 and 125)::text from \\"Campanha\\" where id='t-tr1'`);
  ok('Espera de 2 minutos ligada e confirmada', e === 'true:true');
  ok('Aviso "Novo WhatsApp inicia em" aparece', (await p.locator('[data-testid=aviso-troca]').count()) >= 1);
  // Todos os WhatsApp da campanha caíram: ela está pausada; conecto/escolho outro e ela volta a ser enviada pelo novo (retoma o worker)
  sql(`update \\"WhatsappSessao\\" set status='DESCONECTADO' where id='${n2}'`);
  sql(`insert into \\"WhatsappSessao\\"(id,\\"usuarioId\\",numero,apelido,status,\\"atualizadoEm\\",ordem) values ('t117-c','${uid}','5511971550413','Novo','CONECTADO',now(),3)`);
  sql(`update \\"Campanha\\" set status='PAUSADA', motivo='Pausada automaticamente: WhatsApp desconectado. Volta sozinha quando reconectar.', \\"pausaTrocaAte\\"=null, \\"trocaConfirmada\\"=false where id='t-tr1'`);
  await p.goto('http://localhost:3005/campanhas', { waitUntil: 'networkidle' });
  await p.click('[data-testid=cartao-campanha]:has-text("Troca teste")'); await p.click('[data-testid=trocar-whatsapp-cel]'); await p.waitForSelector('[data-testid=lista-troca]');
  await p.click('[data-testid="troca-numero-t117-c"]'); await p.click('[data-testid=troca-confirmar]'); await p.waitForTimeout(2000);
  ok('Pausada por queda: aceita o número recém-conectado e agenda o retorno em 2 min', sql(`select sessoes::text||':'||\\"trocaConfirmada\\"::text from \\"Campanha\\" where id='t-tr1'`) === '{t117-b,t117-c}:true');
  sql(`delete from \\"Campanha\\" where id like 't-tr%'`);
  sql(`delete from \\"WhatsappSessao\\" where id like 't117-%'`);
  await b.close(); process.exit(falhas ? 1 : 0);
})();
