// Teste da decisão #238: Camada 10 — relatório da lista e confirmação obrigatória de autorização (registrada no log).
// Requer: site em http://localhost:3005 e Postgres com seed.
// Uso: node apps/web/tests/etapa68-autorizacao.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T68 %'`); sql(`delete from "Lead" where nome like 'T68 %'`); sql(`delete from "Log" where texto like '%T68 %'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const tinha = sql(`select count(*) from "WhatsappSessao" where id='${ANA}'`) === '1';
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511999990000', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  // 1 lead que pediu para sair há 10 dias (bloqueado) para aparecer no relatório
  const emp = sql(`select "empresaId" from "Usuario" where id='${ANA}'`);
  const cod = sql(`select "codigo" from "Usuario" where id='${ANA}'`);
  const ecod = sql(`select "codigo" from "Empresa" where id='${emp}'`);
  sql(`insert into "Lead"(id,codigo,nome,telefone,status,ativo,"pediuSairEm","usuarioId","empresaId","codigoUsuario","codigoEmpresa","atualizadoEm") values ('t68lead1','T68L1','T68 Saiu','5511900068001','PEDIU_SAIR',true, now() - interval '10 days','${ANA}','${emp}','${cod}','${ecod}', now())`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T68 Autorizacao'); await p.selectOption('#produto-campanha', '__sem_vinculo');
    await p.fill('#msg', '{saudacao} {nome}, tudo bem? Temos uma novidade para você.');
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    // Decisão #357: a campanha precisa de pacote ou lead; "Marcar todos" equivale ao antigo "todos os ativos"
    await p.click('[role=tab]:has-text("Leads")'); await espera(800);
    await p.click('button:has-text("Marcar todos")'); await espera(1200);
    await p.click('[role=tab]:has-text("Prévia|envio")').catch(() => {});
    // Avança pelos passos
    for (let i = 0; i < 3; i++) { if (await p.locator('[data-testid=higienizacao]').count()) break; await p.click('button:has-text("Avançar")'); await espera(900); }
    await p.locator('[data-testid=higienizacao]').waitFor({ timeout: 10000 });

    ok('A Prévia|envio mostra o relatório da lista (Camada 10)', await ate(async () => (await p.locator('[data-testid=relatorio-lista]').count()) === 1));
    const rel = await p.locator('[data-testid=relatorio-lista]').innerText();
    const bloq = sql(`select count(*) from "Lead" where "usuarioId"='${ANA}' and ativo and status='PEDIU_SAIR' and "pediuSairEm" > now() - interval '45 days'`);
    ok(`O relatório conta quem pediu para sair há menos de 45 dias (${bloq}, inclui o lead criado no teste)`, new RegExp(`menos de 45 dias \\(bloqueados\\): ${bloq}`).test(rel), rel.replace(/\n/g, ' | ').slice(0, 200));
    ok('O relatório não inventa categorias: duplicados e pediram para sair, e diz que o WhatsApp é conferido no envio', /repetidos removidos: \d+/.test(rel) && /conferirá|confere no envio/.test(rel));
    ok('Sem marcar a confirmação, Agendar e Iniciar ficam desativados e o aviso explica', await p.locator('button:has-text("Iniciar disparo")').isDisabled() && await p.locator('button:has-text("Agendar envio")').isDisabled() && (await p.locator('[data-testid=aviso-autorizacao]').count()) === 1);
    await p.screenshot({ path: `${OUT}/etapa68-previa.png`, fullPage: true });
    await p.check('[data-testid=confirmo-autorizacao]'); await espera(300);
    ok('Marcando a confirmação, Agendar e Iniciar são liberados', !(await p.locator('button:has-text("Iniciar disparo")').isDisabled()) && !(await p.locator('button:has-text("Agendar envio")').isDisabled()) && (await p.locator('[data-testid=aviso-autorizacao]').count()) === 0);
    await p.uncheck('[data-testid=confirmo-autorizacao]'); await espera(200);
    ok('Desmarcando, os botões voltam a ficar desativados', await p.locator('button:has-text("Iniciar disparo")').isDisabled());

    // Agenda de verdade e confere o registro
    await p.check('[data-testid=confirmo-autorizacao]');
    await p.click('button:has-text("Agendar envio")');
    const amanha = new Date(Date.now() + 86400000 + 3 * 3600000).toISOString().slice(0, 10);
    await p.fill('#agendar-em', `${amanha}T10:00`);
    await p.click('button:has-text("Confirmar agendamento")');
    await p.click('button:has-text("Não, no máximo 1 aviso por dia")');
    await p.waitForURL('**/campanhas?aba=em-andamento', { timeout: 15000 });
    ok('A campanha agendada guarda a hora da confirmação de autorização', await ate(() => sql(`select count(*) from "Campanha" where assunto='T68 Autorizacao' and "autorizacaoEm" is not null and status='AGENDADA'`) === '1'));
    ok('O log registra a autorização', await ate(() => Number(sql(`select count(*) from "Log" where texto like '%T68 Autorizacao%' and texto like '%Autorização para contatar os leads confirmada%'`)) >= 1));

  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); if (!tinha) sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
