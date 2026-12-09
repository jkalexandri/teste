// Etapa 127 (Módulo 5, M1): reativar quem "pediu para sair" só pelo Admin da Empresa (ou Individual/Super Admin), com confirmação e Log.
// Uso: node apps/web/tests/etapa127-desfazer-saida.e2e.cjs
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
  sql(`delete from "Lead" where codigo='ELT1271'`);
  sql(`insert into "Lead"(id,codigo,nome,telefone,status,"pediuSairEm","usuarioId","empresaId","codigoUsuario","codigoEmpresa","atualizadoEm") values ('t127-lead','ELT1271','Saiu 127','5511977001271','PEDIU_SAIR',now(),'${ANA}','${EMP}','${COD}','TE',now())`);
  const b = await chromium.launch();
  const entrar = async (email, senha) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard'); return p; };
  const status = () => sql(`select status from "Lead" where id='t127-lead'`);
  // Usuário da equipe: não desfaz
  const pa = await entrar('ana@empresaexemplo.com.br', 'User@12345678');
  await pa.goto(BASE + '/leads?q=ELT1271', { waitUntil: 'networkidle' }); await fecharAdd(pa);
  await escolherLead(pa, 'tr[data-codigo=ELT1271]'); await pa.selectOption('select[aria-label=\"Status do lead ELT1271\"]', 'NOVO').catch(() => {});
  await pa.waitForTimeout(1200);
  ok('Usuário da equipe NÃO reativa quem pediu para sair', status() === 'PEDIU_SAIR', status());
  // Admin da Empresa: recusar a confirmação não muda
  const pm = await entrar('admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
  await pm.goto(BASE + '/leads?q=ELT1271', { waitUntil: 'networkidle' }); await fecharAdd(pm);
  pm.once('dialog', (d) => d.dismiss());
  await escolherLead(pm, 'tr[data-codigo=ELT1271]'); await pm.selectOption('select[aria-label=\"Status do lead ELT1271\"]', 'NOVO').catch(() => {});
  await pm.waitForTimeout(1000);
  ok('Admin que não confirma: continua Pediu para sair', status() === 'PEDIU_SAIR', status());
  // Admin confirmando
  await pm.goto(BASE + '/leads?q=ELT1271', { waitUntil: 'networkidle' }); await fecharAdd(pm);
  pm.once('dialog', (d) => d.accept());
  await escolherLead(pm, 'tr[data-codigo=ELT1271]'); await pm.selectOption('select[aria-label=\"Status do lead ELT1271\"]', 'NOVO');
  await pm.waitForTimeout(1500);
  ok('Admin confirmando reativa o lead', status() === 'NOVO', status());
  ok('A data do bloqueio é limpa', sql(`select "pediuSairEm" is null from "Lead" where id='t127-lead'`) === 't');
  ok('Fica registrado no Log', Number(sql(`select count(*) from "Log" where texto like '%ELT1271 reativado%'`)) >= 1);
  sql(`delete from "Lead" where id='t127-lead'`);
  await b.close();
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
