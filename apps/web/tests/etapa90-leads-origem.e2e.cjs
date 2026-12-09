// Leads: coluna Origem e ordenação por Nome, Status, Qualificação da IA e Origem (decisão #263).
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa90-leads-origem.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Novo layout de Leads (decisão #366): a ação do lead fica no painel; o cadastro abre numa gaveta.
const fecharAdd = async (p) => { await p.waitForTimeout(700); if (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) await p.click('[data-testid=fechar-adicionar]'); }; // o popup abre sozinho quando há importação recente
const abrirAdd = async (p) => { if (!(await p.locator('#bulk').isVisible().catch(() => false))) await p.click('[data-testid=abrir-adicionar]'); };
const escolherLead = async (p, seletorLinha) => { await p.click(seletorLinha + ' td:nth-child(2)'); await p.locator('[data-testid=painel-lead]').first().waitFor(); };
const acao = async (p, nome, botao) => { await escolherLead(p, `tr:has-text("${nome}")`); await p.click(`[data-testid=painel-lead] >> button:has-text("${botao}")`); };

const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const EMP = 'teste-empresa-exemplo';
const novo = (id, nome, tel, status, origem, qual) => sql(`insert into "Lead"(id,codigo,nome,telefone,status,origem,qualificacao,"usuarioId","empresaId","codigoUsuario","atualizadoEm") values ('${id}','${id}','${nome}','${tel}','${status}',${origem ? `'${origem}'` : 'null'},${qual ? `'${qual}'` : 'null'},'${ANA}','${EMP}','U',now())`);
(async () => {
  sql(`delete from "Lead" where id like 't90-%'`);
  novo('t90-a', 'ZZ90 Carla', '5511944440001', 'NOVO', 'PLANILHA', 'QUENTE');
  novo('t90-b', 'ZZ90 Ana', '5511944440002', 'QUALIFICADO', 'ANUNCIO', null);
  novo('t90-c', 'ZZ90 Bruno', '5511944440003', 'EM_CONVERSA', null, 'FRIO');
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    const nomes = async () => (await p.locator('tbody tr td:nth-child(2) b').allInnerTexts()).map((t) => t.replace('Inativo', '').trim());
    await p.goto(BASE + '/leads?q=ZZ90'); await fecharAdd(p); await espera(1500);
    const origens = await p.locator('[data-testid=origem]').allInnerTexts();
    ok('Coluna Origem mostra rótulos e traço nos antigos', origens.includes('Planilha') && origens.includes('Anúncio') && origens.includes('—'), origens.join(','));
    await p.click('[data-testid=ordenar-nome]'); await p.waitForURL(/ordem=nome&dir=asc/); await espera(1200);
    ok('Ordena por Nome (A→Z)', JSON.stringify(await nomes()) === JSON.stringify(['ZZ90 Ana', 'ZZ90 Bruno', 'ZZ90 Carla']), (await nomes()).join('|'));
    await p.click('[data-testid=ordenar-nome]'); await p.waitForURL(/dir=desc/); await espera(1200);
    ok('Clicar de novo inverte (Z→A)', (await nomes())[0] === 'ZZ90 Carla');
    await p.click('[data-testid=ordenar-origem]'); await p.waitForURL(/ordem=origem&dir=asc/); await espera(1200);
    const po = await nomes();
    ok('Ordena por Origem (Anúncio, Planilha, vazio por último)', po[0] === 'ZZ90 Ana' && po[1] === 'ZZ90 Carla' && po[2] === 'ZZ90 Bruno', po.join('|'));
    await p.click('[data-testid=ordenar-qualificacao]'); await p.waitForURL(/ordem=qualificacao&dir=asc/); await espera(1200);
    const pq = await nomes();
    ok('Ordena por Qualificação (vazio por último)', pq[pq.length - 1] === 'ZZ90 Ana', pq.join('|'));
    await p.click('[data-testid=ordenar-status]'); await p.waitForURL(/ordem=status&dir=asc/); await espera(1200);
    ok('Ordena por Status', (await nomes()).length === 3);
    ok('A busca é mantida ao ordenar', /q=ZZ90/.test(p.url()));
    ok('Seta indica a coluna ordenada', /▲/.test(await p.locator('[data-testid=ordenar-status]').innerText()));
    await p.screenshot({ path: OUT + '/leads-ordenacao.png' });
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 300)); }
  finally { sql(`delete from "Lead" where id like 't90-%'`); await b.close(); }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
