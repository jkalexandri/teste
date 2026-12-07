// Etapa 125 (Módulo 6, M4 e M6): relatório da campanha concluída e Higienização da Lista como "Sempre ativa".
// Uso: node apps/web/tests/etapa125-relatorio-campanha.e2e.cjs [pasta-prints]
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
(async () => {
  const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
  sql(`update "Usuario" set permissoes=ARRAY['leads','campanhas','conversas','arquivos','empresa-ia'], status='ATIVO' where id='${ANA}'`);
  sql(`delete from "Campanha" where "usuarioId"='${ANA}'`);
  const CID = 'c125-relatorio';
  sql(`insert into "Campanha"(id,"usuarioId","empresaId",assunto,mensagem,"produtoDefinido",status,"totalLeads","atualizadoEm") select '${CID}','${ANA}',"empresaId",'Relatório 125','Olá',true,'CONCLUIDA',5,now() from "Usuario" where id='${ANA}'`);
  const env = (n, tel, st, mot) => sql(`insert into "Envio"(id,"campanhaId",telefone,nome,status,motivo,ordem) values ('e125-${n}','${CID}','${tel}','Lead ${n}','${st}',${mot ? `'${mot}'` : 'null'},${n})`);
  env(1, '5511990001001', 'ENVIADO'); env(2, '5511990001002', 'PULADO', 'Sem WhatsApp'); env(3, '5511990001003', 'PULADO', 'Sem WhatsApp');
  env(4, '5511990001004', 'PULADO', 'Bloqueio 24h'); env(5, '5511990001005', 'FALHOU', 'Erro de conexão');
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business');
  await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
  await p.goto(BASE + '/campanhas?aba=concluida', { waitUntil: 'networkidle' });
  await p.click('[data-testid=ver-relatorio]'); await p.waitForSelector('[data-testid=relatorio]', { timeout: 15000 });
  const t = await p.textContent('[data-testid=relatorio]');
  ok('Relatório mostra enviados e não enviados', /Enviados:\s*1/.test(t) && /Não enviados:\s*4/.test(t), t.slice(0, 60));
  ok('Motivos agrupados (Sem WhatsApp — 2)', /Sem WhatsApp — 2/.test(t));
  ok('Erro de envio identificado', /Erro de conexão — 1 \(erro de envio\)/.test(t));
  ok('Lista por lead com telefone', /Lead 4/.test(t) && /Bloqueio 24h/.test(t));
  if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/relatorio-campanha.png' });
  // B1: busca por assunto
  await p.goto(BASE + '/campanhas?aba=concluida&q=zzzinexistente', { waitUntil: 'networkidle' });
  ok('Busca sem resultado não lista a campanha', (await p.locator('article:has-text("Relatório 125")').count()) === 0);
  await p.goto(BASE + '/campanhas?aba=concluida&q=relat%C3%B3rio', { waitUntil: 'networkidle' });
  ok('Busca pelo assunto acha a campanha (sem diferenciar maiúsculas)', (await p.locator('article:has-text("Relatório 125")').count()) === 1);
  await p.goto(BASE + '/campanhas?aba=concluida', { waitUntil: 'networkidle' });
  // M7: reenviar os que falharam (só o FALHOU volta; PULADO continua pulado)
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"conectadoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511900002222',now(),now()) on conflict (id) do update set status='CONECTADO'`);
  await p.goto(BASE + '/campanhas?aba=concluida', { waitUntil: 'networkidle' });
  p.on('dialog', (d) => d.accept());
  await p.click('[data-testid=reenviar-falhas]');
  await p.waitForTimeout(2500);
  ok('Reenviar: campanha volta a Em andamento', sql(`select status from "Campanha" where id='${CID}'`) === 'EM_ANDAMENTO');
  ok('Reenviar: só o que falhou volta para a fila', sql(`select status from "Envio" where id='e125-5'`) === 'PENDENTE' && sql(`select count(*) from "Envio" where "campanhaId"='${CID}' and status='PULADO'`) === '3');
  // B2: Pausar e Cancelar pelo quadro do sistema (sem caixa do navegador)
  sql(`update "Campanha" set status='EM_ANDAMENTO' where id='${CID}'`);
  await p.goto(BASE + '/campanhas?aba=em-andamento', { waitUntil: 'networkidle' });
  await p.click('tr:has-text("Relatório 125") >> button:has-text("Pausar")');
  ok('Pausar abre o quadro de confirmação', await p.locator('[data-testid=quadro-confirmar]').isVisible());
  await p.click('[data-testid=confirmar-acao]'); await p.waitForTimeout(1500);
  ok('Pausar confirmado grava PAUSADA', sql(`select status from "Campanha" where id='${CID}'`) === 'PAUSADA');
  await p.goto(BASE + '/campanhas?aba=pausada', { waitUntil: 'networkidle' });
  await p.click('article:has-text("Relatório 125") >> button:has-text("Cancelar")');
  await p.fill('[data-testid=motivo-cancelar]', 'Motivo do quadro'); await p.click('[data-testid=confirmar-acao]'); await p.waitForTimeout(1500);
  ok('Cancelar com motivo pelo quadro', sql(`select status||'|'||motivo from "Campanha" where id='${CID}'`) === 'CANCELADA|Motivo do quadro');
  // M4: Higienização da Lista sempre ativa (aba Nova, passo Antibloqueio)
  await p.goto(BASE + '/campanhas?aba=nova', { waitUntil: 'networkidle' });
  const passo = p.locator('text=Antibloqueio').first(); await passo.click().catch(() => {});
  await p.waitForTimeout(800);
  const linha = p.locator('text=Higienização da Lista').first();
  ok('Camada 10 aparece na lista', await linha.count() > 0);
  const caixa = await linha.locator('xpath=ancestor::*[.//*[@data-testid="selo-camada"]][1]').textContent().catch(() => '');
  ok('Camada 10 marcada "Sempre ativa"', /Sempre ativa/.test(caixa || ''));
  sql(`update "Campanha" set status='CANCELADA' where id='${CID}'`); sql(`delete from "Campanha" where id='${CID}'`);
  await b.close();
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
