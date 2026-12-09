// Etapa 128 (Módulo 5, M4 e M5): exclusão por Admin/Individual, seleção em lote e exportação em CSV.
// Uso: node apps/web/tests/etapa128-leads-excluir-lote-exportar.e2e.cjs [pasta-prints]
const { chromium } = require('playwright');

// Novo layout de Leads (decisão #366): a ação do lead fica no painel; o cadastro abre numa gaveta.
const fecharAdd = async (p) => { await p.waitForTimeout(700); if (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) await p.click('[data-testid=fechar-adicionar]'); }; // o popup abre sozinho quando há importação recente
const abrirAdd = async (p) => { if (!(await p.locator('#bulk').isVisible().catch(() => false))) await p.click('[data-testid=abrir-adicionar]'); };
const escolherLead = async (p, seletorLinha) => { await p.click(seletorLinha + ' td:nth-child(2)'); await p.locator('[data-testid=painel-lead]').first().waitFor(); };
const acao = async (p, nome, botao) => { await escolherLead(p, `tr:has-text("${nome}")`); await p.click(`[data-testid=painel-lead] >> button:has-text("${botao}")`); };

const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
(async () => {
  const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
  const EMP = sql(`select "empresaId" from "Usuario" where id='${ANA}'`);
  const COD = sql(`select codigo from "Usuario" where id='${ANA}'`);
  sql(`update "Usuario" set permissoes=ARRAY['leads','campanhas','conversas','arquivos','empresa-ia'], status='ATIVO' where id='${ANA}'`);
  sql(`delete from "Lead" where codigo like 'ELT128%'`);
  const ins = (n, nome, st, extra = '') => sql(`insert into "Lead"(id,codigo,nome,telefone,status,"pediuSairEm","usuarioId","empresaId","codigoUsuario","codigoEmpresa","atualizadoEm") values ('t128-${n}','ELT128${n}','${nome}','551197700128${n}','${st}',${st === 'PEDIU_SAIR' ? 'now()' : 'null'},'${ANA}','${EMP}','${COD}','TE',now())`);
  ins(1, 'Lote Um', 'NOVO'); ins(2, 'Lote Dois', 'NOVO'); ins(3, '=SOMA(1)', 'NOVO'); ins(4, 'Saiu Quatro', 'PEDIU_SAIR');
  const b = await chromium.launch();
  const entrar = async (email, senha) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); const p = await c.newPage(); p.on('dialog', (d) => d.accept()); await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard'); return p; };
  // ---- Usuário da equipe: sem Excluir, mas com lote e exportação
  const pa = await entrar('ana@empresaexemplo.com.br', 'User@12345678');
  await pa.goto(BASE + '/leads?q=5511977001', { waitUntil: 'networkidle' }); await fecharAdd(pa);
  ok('Usuário da equipe NÃO vê o botão Excluir', (await escolherLead(pa, 'tr[data-codigo=ELT1281]'), await pa.locator('[data-testid=painel-lead] >> button:has-text("Excluir")').count()) === 0);
  // seleção em lote: inativar 2 leads
  await pa.check('tr[data-codigo=ELT1281] input[type=checkbox]'); await pa.check('tr[data-codigo=ELT1282] input[type=checkbox]');
  ok('Barra de lote mostra 2 selecionados', /2 leads selecionados/.test(await pa.textContent('[data-testid=barra-lote]')));
  if (process.argv[2]) await pa.screenshot({ path: process.argv[2] + '/leads-lote.png' });
  await pa.click('[data-testid=lote-inativar]'); await pa.waitForTimeout(1500);
  ok('Inativar em lote', sql(`select count(*) from "Lead" where codigo in ('ELT1281','ELT1282') and ativo=false`) === '2');
  // status em lote: usuário da equipe NÃO reativa quem pediu para sair
  await pa.goto(BASE + '/leads?q=5511977001&situacao=todos', { waitUntil: 'networkidle' }); await fecharAdd(pa);
  await pa.check('tr[data-codigo=ELT1283] input[type=checkbox]'); await pa.check('tr[data-codigo=ELT1284] input[type=checkbox]');
  await pa.selectOption('[data-testid=lote-status]', 'QUALIFICADO'); await pa.waitForTimeout(1500);
  ok('Status em lote muda quem pode', sql(`select status from "Lead" where codigo='ELT1283'`) === 'QUALIFICADO');
  ok('...e mantém quem pediu para sair (usuário da equipe)', sql(`select status from "Lead" where codigo='ELT1284'`) === 'PEDIU_SAIR');
  // exportação
  const [dl] = await Promise.all([pa.waitForEvent('download'), pa.goto(BASE + '/api/leads/exportar?q=5511977001&situacao=todos').catch(() => {})]);
  const csv = require('fs').readFileSync(await dl.path(), 'utf8');
  ok('CSV tem cabeçalho e os 4 leads', csv.split('\r\n').length === 5 && /Código";"Nome";"Telefone";"Pacote"/.test(csv), csv.split('\r\n').length + ' linhas');
  ok('CSV protege fórmula (=SOMA vira texto)', /"'=SOMA\(1\)"/.test(csv));
  ok('CSV traz o telefone formatado', /"\+55 \(11\) 97700-1281"/.test(csv));
  // ---- Admin da Empresa: exclui com confirmação, vê o Log
  const pm = await entrar('admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
  await pm.goto(BASE + '/leads?q=ELT1281&situacao=todos', { waitUntil: 'networkidle' }); await fecharAdd(pm);
  ok('Admin da Empresa vê o botão Excluir', (await escolherLead(pm, 'tr[data-codigo=ELT1281]'), await pm.locator('[data-testid=painel-lead] >> button:has-text("Excluir")').count()) === 1);
  await escolherLead(pm, 'tr[data-codigo=ELT1281]'); await pm.click('[data-testid=painel-lead] >> button:has-text(\"Excluir\")'); await pm.waitForTimeout(1500);
  ok('Admin exclui o lead', sql(`select count(*) from "Lead" where codigo='ELT1281'`) === '0');
  ok('Exclusão fica no Log', Number(sql(`select count(*) from "Log" where texto like '%ELT1281 excluído%'`)) >= 1);
  // status em lote pelo Admin: reativa quem pediu para sair, com confirmação
  await pm.goto(BASE + '/leads?q=ELT1284&situacao=todos', { waitUntil: 'networkidle' }); await fecharAdd(pm);
  await pm.check('tr[data-codigo=ELT1284] input[type=checkbox]');
  await pm.selectOption('[data-testid=lote-status]', 'NOVO'); await pm.waitForTimeout(1500);
  ok('Admin reativa em lote quem pediu para sair', sql(`select status from "Lead" where codigo='ELT1284'`) === 'NOVO');
  sql(`delete from "Lead" where codigo like 'ELT128%'`);
  await b.close();
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
