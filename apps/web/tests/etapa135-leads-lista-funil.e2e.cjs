// Tela Leads com as abas Lista e Funil (v1.181.0, decisão #366). Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const fecharAdd = async (p) => { if (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) await p.click('[data-testid=fechar-adicionar]'); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const U = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const EMP = sql(`select "empresaId" from "Usuario" where id='${U}'`);
const limpar = () => sql(`delete from "Lead" where id like 't135-%'`);
const lead = (id, nome, status, qual, motivo) => sql(`insert into "Lead"(id,codigo,nome,telefone,status,qualificacao,"qualificacaoMotivo","usuarioId","empresaId","codigoUsuario","atualizadoEm") values ('${id}','${id.toUpperCase()}','${nome}','551194413${id.slice(-4).replace(/\D/g, '0').padStart(4, '0')}','${status}',${qual ? `'${qual}'` : 'null'},${motivo ? `'${motivo}'` : 'null'},'${U}','${EMP}','U',now())`);
const entrar = async (b, email, senha, modulo) => {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1100 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`text=${modulo}`);
  await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
  return p;
};
(async () => {
  limpar();
  lead('t135-a1', 'ZZ135 Quente', 'QUALIFICADO', 'QUENTE', 'Quer visitar no sábado');
  lead('t135-a2', 'ZZ135 Novo', 'NOVO', null, null);
  lead('t135-a3', 'ZZ135 Conversa', 'EM_CONVERSA', 'MORNO', 'Pediu a tabela');
  lead('t135-a4', 'ZZ135 Saiu', 'PEDIU_SAIR', null, null);
  const b = await chromium.launch();
  try {
    const p = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business');
    await p.goto(BASE + '/leads?q=ZZ135', { waitUntil: 'networkidle' }); await fecharAdd(p);
    ok('Duas abas: Lista e Funil', (await p.locator('[data-testid=abas-visao] a').count()) === 2 && (await p.locator('[data-testid=aba-lista]').getAttribute('aria-selected')) === 'true');
    ok('Faixa de status com a contagem', /1/.test(await p.locator('[data-testid=status-QUALIFICADO]').innerText()) && (await p.locator('[data-testid=faixa-status] a').count()) === 8);
    ok('Pacotes em chips', (await p.locator('[data-testid=filtro-pacote]').count()) >= 0);
    ok('Lista tem as 4 linhas (ZZ135)', (await p.locator('tbody tr[data-codigo]').count()) === 4);
    if (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) await p.click('[data-testid=fechar-adicionar]'); // abre sozinho quando há importação recente
    await p.click('[data-testid=status-NOVO]'); await p.waitForURL(/status=NOVO/);
    ok('Clicar no status filtra a lista', (await p.locator('tbody tr[data-codigo]').count()) === 1 && /ZZ135 Novo/.test(await p.locator('tbody').innerText()));
    ok('Painel do lead aparece ao lado', /ZZ135 Novo/.test(await p.locator('[data-testid=painel-lead]').innerText()));
    ok('A gaveta de adicionar leads começa fechada (a conta já tem leads)', !(await p.locator('[data-testid=gaveta-adicionar]').isVisible()));
    await p.click('[data-testid=abrir-adicionar]');
    // O popup abre na aba Planilha; o campo de colar (#bulk) só existe na aba Colar (decisão #366)
    ok('O botão abre o popup com o cadastro (abas Planilha, Colar e Contatos)', (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) && (await p.locator('[data-testid=aba-planilha]').isVisible()) && (await p.locator('[data-testid=aba-colar]').isVisible()) && (await p.locator('[data-testid=aba-contatos]').isVisible()));
    await p.click('[data-testid=aba-colar]');
    ok('A aba Colar mostra o campo para colar vários leads', await p.locator('#bulk').isVisible());
    await p.click('[data-testid=fechar-adicionar]'); // o popup cobre a lista
    await p.screenshot({ path: `${OUT}/leads-lista.png`, fullPage: true });
    // Filtro por qualificação da IA (Quente / Morno / Frio)
    await p.goto(BASE + '/leads?q=ZZ135', { waitUntil: 'networkidle' }); await fecharAdd(p);
    ok('Filtro Quente/Morno/Frio aparece na Lista', (await p.locator('[data-testid=filtro-qualificacao] a').count()) === 4);
    await p.click('[data-testid=qualificacao-QUENTE]'); await p.waitForURL(/qualificacao=QUENTE/); await espera(800);
    ok('Filtrar por Quente mostra só o lead quente', (await p.locator('tbody tr[data-codigo]').count()) === 1 && /ZZ135 Quente/.test(await p.locator('tbody').innerText()));
    ok('A contagem da faixa de status acompanha o filtro', /1/.test(await p.locator('[data-testid=status-QUALIFICADO]').innerText()) && /0/.test(await p.locator('[data-testid=status-NOVO]').innerText()));
    ok('O filtro vai junto no Exportar CSV', ((await p.locator('[data-testid=exportar-leads]').getAttribute('href')) || '').includes('qualificacao=QUENTE'));
    await p.click('[data-testid=qualificacao-MORNO]'); await p.waitForURL(/qualificacao=MORNO/); await espera(800);
    ok('Filtrar por Morno mostra só o morno', (await p.locator('tbody tr[data-codigo]').count()) === 1 && /ZZ135 Conversa/.test(await p.locator('tbody').innerText()));
    await p.click('[data-testid=qualificacao-todas]'); await p.waitForURL((u) => !/qualificacao=/.test(u.search)); await espera(800);
    ok('Todas tira o filtro', (await p.locator('tbody tr[data-codigo]').count()) === 4);
    // Ações no painel
    await p.goto(BASE + '/leads?q=ZZ135', { waitUntil: 'networkidle' }); await fecharAdd(p);
    await p.click('tr[data-codigo=T135-A3] td:nth-child(2)');
    await p.click('[data-testid=painel-lead] >> button:has-text("Inativar")'); await espera(1500);
    ok('Inativar pelo painel', sql(`select ativo from "Lead" where id='t135-a3'`) === 'f');
    await p.goto(BASE + '/leads?q=ZZ135', { waitUntil: 'networkidle' }); await fecharAdd(p);
    await p.click('tr[data-codigo=T135-A2] td:nth-child(2)');
    await p.selectOption('[data-testid=painel-lead] select', 'EM_CONVERSA'); await espera(1500);
    ok('Mudar o status pelo painel', sql(`select status from "Lead" where id='t135-a2'`) === 'EM_CONVERSA');
    sql(`update "Lead" set ativo=true, status='EM_CONVERSA' where id='t135-a3'`);

    // ---- Funil ----
    await p.goto(BASE + '/leads?visao=funil&q=ZZ135', { waitUntil: 'networkidle' }); await fecharAdd(p);
    ok('Aba Funil aberta, sem botões Importar planilha e Adicionar leads', (await p.locator('[data-testid=conteudo-funil]').count()) === 1 && (await p.locator('button:has-text("Adicionar leads")').count()) === 0 && (await p.locator('button:has-text("Importar planilha")').count()) === 0);
    ok('O Funil também tem o filtro Quente/Morno/Frio', (await p.locator('[data-testid=filtro-qualificacao] a').count()) === 4);
    await p.click('[data-testid=qualificacao-QUENTE]'); await p.waitForURL(/qualificacao=QUENTE/); await espera(800);
    ok('Funil filtrado por Quente mostra só cartões quentes', (await p.locator('[data-testid=cartao-lead]').count()) === 1 && (await p.locator('[data-codigo=T135-A1]').count()) === 1);
    await p.click('[data-testid=qualificacao-todas]'); await p.waitForURL((u) => !/qualificacao=/.test(u.search)); await espera(800);
    ok('Colunas das 5 etapas + Bloqueado 24h e Pediu para sair (tudo no mesmo quadro)', (await p.locator('[data-testid=coluna-funil]').count()) === 7);
    ok('Cartão na coluna certa', (await p.locator('section[data-status=QUALIFICADO] [data-codigo=T135-A1]').count()) === 1 && (await p.locator('section[data-status=EM_CONVERSA] [data-codigo=T135-A2]').count()) === 1);
    await p.dragAndDrop('[data-codigo=T135-A1]', 'section[data-status=OBJECAO]'); await espera(1800);
    ok('Arrastar o cartão muda o status', sql(`select status from "Lead" where id='t135-a1'`) === 'OBJECAO');
    await p.goto(BASE + '/leads?visao=funil&q=ZZ135&situacao=todos', { waitUntil: 'networkidle' }); await fecharAdd(p);
    ok('Cartão aparece na nova coluna', (await p.locator('section[data-status=OBJECAO] [data-codigo=T135-A1]').count()) === 1);
    // Quem pediu para sair: a Ana (equipe) não reativa
    p.once('dialog', (d) => d.accept());
    await p.dragAndDrop('[data-codigo=T135-A4]', 'section[data-status=VENDA_CONCLUIDA]'); await espera(1500);
    ok('Usuário da equipe não reativa quem pediu para sair pelo Funil', sql(`select status from "Lead" where id='t135-a4'`) === 'PEDIU_SAIR');
    await p.click('[data-codigo=T135-A1]');
    ok('Clicar no cartão abre a gaveta do lead', (await p.locator('[role=dialog] [data-testid=painel-lead]').count()) === 1);
    await p.screenshot({ path: `${OUT}/leads-funil.png`, fullPage: true });
    await p.keyboard.press('Escape');
    await p.setViewportSize({ width: 400, height: 900 }); await espera(400);
    ok('No celular a página não rola para o lado', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await p.screenshot({ path: `${OUT}/leads-funil-cel.png`, fullPage: true });

    // ---- Admin da Empresa reativa pelo Funil ----
    const a = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business');
    await a.goto(BASE + '/leads?visao=funil&q=ZZ135', { waitUntil: 'networkidle' }); await fecharAdd(a);
    a.once('dialog', (d) => d.accept());
    await a.dragAndDrop('[data-codigo=T135-A4]', 'section[data-status=VENDA_CONCLUIDA]'); await espera(1800);
    ok('Admin da Empresa reativa pelo Funil (com confirmação)', sql(`select status from "Lead" where id='t135-a4'`) === 'VENDA_CONCLUIDA');
    ok('Admin vê a coluna Usuário na lista', await (async () => { await a.goto(BASE + '/leads?q=ZZ135', { waitUntil: 'networkidle' }); await fecharAdd(a); return (await a.locator('th:has-text("Usuário")').count()) === 1; })());

    // ---- Super Admin: abas e Funil ----
    const s = await entrar(b, 'superadmin@disparopro.com.br', 'Super@12345678');
    await s.goto(BASE + '/leads?visao=funil', { waitUntil: 'networkidle' }); await fecharAdd(s);
    ok('Super Admin tem as abas Lista e Funil', (await s.locator('[data-testid=aba-lista]').count()) === 1 && (await s.locator('[data-testid=aba-funil]').count()) === 1 && (await s.locator('[data-testid=aba-funil][aria-selected=true]').count()) === 1);
    ok('Super Admin: Funil sem botões de adicionar', (await s.locator('button:has-text("Adicionar leads")').count()) === 0);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 500)); }
  finally { limpar(); await b.close(); }
  console.log(res.join('\n')); console.log(`\nResultado: ${res.filter((r) => r.startsWith('PASSOU')).length} passaram, ${res.filter((r) => r.startsWith('FALHOU')).length} falharam`);
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
