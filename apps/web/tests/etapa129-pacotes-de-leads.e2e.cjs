// Etapa 129 (Módulo 5, #355): pacotes de leads — gatilho do banco, escolha obrigatória do pacote na entrada, renomear, mover em lote,
// filtro/coluna/CSV e a escolha de pacotes na campanha (sem o painel "Adicionar leads").
// Uso: node apps/web/tests/etapa129-pacotes-de-leads.e2e.cjs [pasta-prints]
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await espera(250); } return false; };

// Novo layout de Leads (decisão #366): a ação do lead fica no painel; o cadastro abre numa gaveta.
const fecharAdd = async (p) => { if (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) await p.click('[data-testid=fechar-adicionar]'); };
// O popup abre na aba Planilha: para colar texto é preciso abrir a aba Colar (ela mostra o campo #bulk). O popup pode abrir sozinho logo depois de carregar.
const abrirAdd = async (p) => {
  await p.locator('[data-testid=abrir-adicionar]').waitFor(); await espera(900);
  if (!(await p.locator('[data-testid=gaveta-adicionar]').isVisible())) await p.click('[data-testid=abrir-adicionar]');
  if (!(await p.locator('#bulk').isVisible().catch(() => false))) await p.click('[data-testid=aba-colar]');
};
const escolherLead = async (p, seletorLinha) => { await p.click(seletorLinha + ' td:nth-child(2)'); await p.locator('[data-testid=painel-lead]').first().waitFor(); };
const acao = async (p, nome, botao) => { await escolherLead(p, `tr:has-text("${nome}")`); await p.click(`[data-testid=painel-lead] >> button:has-text("${botao}")`); };

(async () => {
  const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
  const EMP = sql(`select "empresaId" from "Usuario" where id='${ANA}'`);
  const COD = sql(`select codigo from "Usuario" where id='${ANA}'`);
  const OUTRO = sql(`select id from "Usuario" where "empresaId"='${EMP}' and id<>'${ANA}' and cargo='USUARIO' limit 1`);
  const limpar = () => { sql(`delete from "Lead" where codigo like 'ELT129%' or nome='Entrada T129' or telefone='5511977712900'`); sql(`delete from "ImportacaoLeads" where "donoId"='${ANA}' and total=1`); sql(`delete from "PacoteLeads" where "usuarioId"='${ANA}' and nome ilike 'T129%'`); sql(`delete from "NumeroWhatsapp" where telefone='5511977712900'`); };
  limpar();
  sql(`update "Usuario" set permissoes=ARRAY['leads','campanhas','conversas','arquivos','empresa-ia'], status='ATIVO' where id='${ANA}'`);
  const ins = (n, extra = '') => sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","empresaId","codigoUsuario","codigoEmpresa","atualizadoEm"${extra ? ',"pacoteId"' : ''}) values ('t129-${n}','ELT129${n}','Pac Lead ${n}','551197712900${n}','${ANA}','${EMP}','${COD}','TE',now()${extra ? `,'${extra}'` : ''})`);
  // ---- 1) Gatilho do banco: lead sem pacote cai em "Leads antigos"; pacote de outro usuário é corrigido
  ins(1);
  const pa1 = sql(`select p.nome from "Lead" l join "PacoteLeads" p on p.id=l."pacoteId" where l.codigo='ELT1291'`);
  ok('Lead criado sem pacote cai no pacote "Leads antigos" do dono', pa1 === 'Leads antigos', pa1);
  let pOutro = '';
  if (OUTRO) {
    pOutro = sql(`insert into "PacoteLeads"(id,nome,"usuarioId","empresaId","atualizadoEm") values ('t129-pout','T129 do outro','${OUTRO}','${EMP}',now()) on conflict do nothing returning id`) || 't129-pout';
    ins(2, 't129-pout');
    const dono2 = sql(`select p."usuarioId" from "Lead" l join "PacoteLeads" p on p.id=l."pacoteId" where l.codigo='ELT1292'`);
    ok('Pacote de outro usuário é corrigido para o pacote do dono do lead', dono2 === ANA);
    sql(`update "Lead" set "usuarioId"='${OUTRO}' where codigo='ELT1292'`);
    const dono3 = sql(`select p."usuarioId" from "Lead" l join "PacoteLeads" p on p.id=l."pacoteId" where l.codigo='ELT1292'`);
    ok('Ao trocar o dono do lead, o pacote acompanha o novo dono', dono3 === OUTRO);
    sql(`update "Lead" set "usuarioId"='${ANA}' where codigo='ELT1292'`);
  }
  ins(3); ins(4);

  const b = await chromium.launch();
  const entrar = async (email, senha, w = 1440) => { const c = await b.newContext({ viewport: { width: w, height: 1000 } }); const p = await c.newPage(); await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business').catch(() => {}); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard'); return p; };
  try {
    const p = await entrar('ana@empresaexemplo.com.br', 'User@12345678');
    // ---- 2) Pacote obrigatório na entrada
    await p.goto(BASE + '/leads', { waitUntil: 'networkidle' });
    await abrirAdd(p);
    ok('Tela Leads mostra a escolha do pacote', (await p.locator('[data-testid=escolha-pacote]').count()) === 1);
    await p.fill('#bulk', 'Entrada T129; (11) 97771-2900');
    ok('Sem pacote, o botão "Salvar leads colados" fica desabilitado', await p.locator('button:has-text("Salvar leads colados")').isDisabled());
    ok('Mostra o aviso de que o pacote é obrigatório', (await p.locator('[data-testid=pacote-obrigatorio]').count()) === 1);
    await p.fill('[data-testid=pacote-novo-nome]', 'T129 Feira');
    ok('Com o nome do pacote, o botão liga', await p.locator('button:has-text("Salvar leads colados")').isEnabled());
    await p.click('[data-testid=pacote-modo-existente]');
    ok('Em "Usar pacote existente" sem escolher, volta a bloquear', await p.locator('button:has-text("Salvar leads colados")').isDisabled());
    ok('A lista de existentes traz o pacote "Leads antigos"', (await p.locator('[data-testid=pacote-existente] option:has-text("Leads antigos")').count()) === 1);
    await p.screenshot({ path: OUT + '/pacote-escolha.png' });
    // Entrada de verdade: o telefone já testado dispensa o WhatsApp conectado aqui; o job guarda o pacote
    sql(`insert into "NumeroWhatsapp"(telefone,tem,"verificadoEm") values ('5511977712900',true,now())`);
    await p.click('[data-testid=pacote-modo-novo]');
    await p.click('button:has-text("Salvar leads colados")'); await espera(2500);
    const job = sql(`select count(*) from "ImportacaoLeads" j join "PacoteLeads" k on k.id=j."pacoteId" where j."donoId"='${ANA}' and k.nome='T129 Feira'`);
    ok('A importação nasce vinculada ao pacote novo (criado com o nome digitado)', job === '1', job);
    // Nome repetido ao "criar novo": recusa
    await p.fill('#bulk', 'Entrada T129; (11) 97771-2900');
    await p.click('[data-testid=pacote-modo-novo]'); await p.fill('[data-testid=pacote-novo-nome]', 't129 feira');
    await p.click('button:has-text("Salvar leads colados")'); await espera(1500);
    ok('Criar pacote com nome que já existe (sem diferenciar maiúsculas) é recusado', /Já existe um pacote/.test(await p.locator('body').innerText()));
    // ---- 3) Painel de pacotes: renomear, conflito, excluir vazio
    await p.goto(BASE + '/leads', { waitUntil: 'networkidle' });
    sql(`delete from "Lead" where nome='Entrada T129' or telefone='5511977712900'`); // se o serviço 24/7 já concluiu a importação, esvazia o pacote para o teste do painel
    await p.goto(BASE + '/leads', { waitUntil: 'networkidle' });
    await fecharAdd(p); // o popup abre sozinho quando há importação recente
    await p.click('[data-testid=pacotes-alternar]');
    ok('Painel lista o pacote criado, vazio (0 leads)', (await p.locator('[data-testid=pacote-linha][data-nome="T129 Feira"]').innerText()).includes('0 leads'));
    await p.click('[data-testid=pacote-linha][data-nome="T129 Feira"] [data-testid=pacote-renomear]');
    await p.fill('[data-testid=pacote-renomear-campo]', 'Leads antigos'); await p.click('[data-testid=pacote-renomear-salvar]'); await espera(1200);
    ok('Renomear para um nome que já existe é recusado', (await p.locator('[data-testid=pacote-linha][data-nome="T129 Feira"]').count()) === 1);
    await p.fill('[data-testid=pacote-renomear-campo]', 'T129 Renomeado'); await p.click('[data-testid=pacote-renomear-salvar]'); await espera(1500);
    ok('Renomear funciona', sql(`select count(*) from "PacoteLeads" where "usuarioId"='${ANA}' and nome='T129 Renomeado'`) === '1');
    // ---- 4) Mover em lote para pacote existente e para um novo; filtro e coluna
    await p.goto(BASE + '/leads?q=5511977129&situacao=todos', { waitUntil: 'networkidle' }); await fecharAdd(p);
    ok('A lista tem a coluna Pacote com o nome', (await p.locator('tr[data-codigo=ELT1291] [data-testid=pacote-do-lead]').innerText()) === 'Leads antigos');
    await p.check('tr[data-codigo=ELT1291] input[type=checkbox]'); await p.check('tr[data-codigo=ELT1293] input[type=checkbox]');
    const rotulo = await p.locator('[data-testid=lote-pacote] option:has-text("T129 Renomeado")').first().getAttribute('value');
    await p.selectOption('[data-testid=lote-pacote]', rotulo); await espera(1500);
    ok('Mover em lote para um pacote que já existe', sql(`select count(*) from "Lead" l join "PacoteLeads" p on p.id=l."pacoteId" where l.codigo in ('ELT1291','ELT1293') and p.nome='T129 Renomeado'`) === '2');
    await p.goto(BASE + '/leads?q=5511977129&situacao=todos', { waitUntil: 'networkidle' }); await fecharAdd(p);
    await p.check('tr[data-codigo=ELT1294] input[type=checkbox]');
    p.once('dialog', (d) => d.accept('T129 Novo na hora'));
    await p.selectOption('[data-testid=lote-pacote]', '__novo'); await espera(1800);
    ok('Mover em lote para um pacote novo (cria com o nome digitado)', sql(`select count(*) from "Lead" l join "PacoteLeads" p on p.id=l."pacoteId" where l.codigo='ELT1294' and p.nome='T129 Novo na hora'`) === '1');
    const pid = sql(`select id from "PacoteLeads" where "usuarioId"='${ANA}' and nome='T129 Renomeado'`);
    await p.goto(BASE + `/leads?pacote=${pid}&situacao=todos`, { waitUntil: 'networkidle' }); await fecharAdd(p);
    ok('Filtro por pacote mostra só os leads dele', (await p.locator('tr[data-codigo]').count()) === 2);
    await p.screenshot({ path: OUT + '/pacote-lista.png' });
    // Excluir pacote com leads (commit 181bcfc): o botão aparece, mas a Ana (usuária da equipe) não exclui leads: a tela recusa com a mensagem do perfil
    // e nada é apagado. (Quem pode excluir — Admin da Empresa/Individual — vê o popup "apagados para sempre" com a confirmação.)
    await p.goto(BASE + '/leads', { waitUntil: 'networkidle' }); await fecharAdd(p); await p.click('[data-testid=pacotes-alternar]');
    const linhaPacote = p.locator('[data-testid=pacote-linha][data-nome="T129 Renomeado"]');
    ok('Pacote com leads tem o botão de excluir', (await linhaPacote.locator('[data-testid=pacote-excluir]').count()) === 1);
    await linhaPacote.locator('[data-testid=pacote-excluir]').click();
    ok('Usuária da equipe é recusada: "O seu perfil não exclui leads"', await ate(async () => /O seu perfil não exclui leads/.test(await p.locator('body').innerText())));
    ok('Sem popup de exclusão e nada é apagado', (await p.locator('[data-testid=popup-excluir-pacote]').count()) === 0 && sql(`select count(*) from "Lead" where "pacoteId"='${pid}'`) === '2' && sql(`select count(*) from "PacoteLeads" where id='${pid}'`) === '1');
    // ---- 5) CSV com a coluna Pacote
    const [dl] = await Promise.all([p.waitForEvent('download'), p.goto(BASE + `/api/leads/exportar?pacote=${pid}&situacao=todos`).catch(() => {})]);
    const csv = require('fs').readFileSync(await dl.path(), 'utf8');
    ok('CSV tem a coluna Pacote e traz só o pacote filtrado', /"Telefone";"Pacote"/.test(csv) && csv.split('\r\n').length === 3 && csv.includes('"T129 Renomeado"'));
    // ---- 6) Campanha: escolhe pacotes; não há mais o painel "Adicionar leads"
    await p.goto(BASE + '/campanhas', { waitUntil: 'networkidle' }); await espera(1000);
    await p.click('[role=tab]:has-text("Leads")'); await espera(800);
    ok('A campanha NÃO tem mais o painel "Adicionar leads"', (await p.locator('[data-testid=painel-adicionar-leads]').count()) === 0);
    ok('A campanha lista os pacotes para escolher', (await p.locator('[data-testid=lista-pacotes-campanha]').count()) === 1 && (await p.locator('[data-testid="pacote-camp-T129 Renomeado"]').count()) === 1);
    await p.check('[data-testid="pacote-camp-T129 Renomeado"]'); await espera(1200);
    ok('Marcar o pacote calcula os leads prontos (2)', /2 leads prontos/.test(await p.locator('[data-testid=resumo-leads]').innerText()));
    await p.screenshot({ path: OUT + '/pacote-campanha.png' });
    ok('Os leads avulsos ficam disponíveis junto dos pacotes (decisão #357)', (await p.locator('[aria-label="Buscar leads para a campanha"]').count()) === 1);
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 200)); }
  finally { limpar(); sql(`delete from "PacoteLeads" where id='t129-pout'`); await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
