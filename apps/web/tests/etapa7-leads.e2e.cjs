// Teste de ponta a ponta da etapa 7 (Leads — decisões #53 a #63).
// Requer: app em http://localhost:3005 e Postgres local com seed.
// Uso: node apps/web/tests/etapa7-leads.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { clicarMenu, contaNoMenu } = require('./_menu.cjs');
const { execSync } = require('child_process');
const path = require('path');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || require('os').tmpdir(); // pasta dos prints (padrão: temporária)
const ARQ = (n) => path.join(__dirname, 'arquivos', n);
const EMP = 'teste-empresa-exemplo', IND = 'teste-conta-individual';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Novo layout de Leads (decisão #366): a ação do lead fica no painel; o cadastro abre numa gaveta.
const abrirAdd = async (p) => {
  await p.locator('[data-testid=abrir-adicionar]').waitFor(); await espera(900); // o popup pode abrir sozinho logo depois de carregar
  if (!(await p.locator('[data-testid=gaveta-adicionar]').isVisible())) await p.click('[data-testid=abrir-adicionar]');
  // O popup abre na aba Planilha: o campo de colar (#bulk) só existe na aba Colar (decisão #366)
  if (!(await p.locator('#bulk').isVisible().catch(() => false))) await p.click('[data-testid=aba-colar]');
  // O pacote é obrigatório em toda entrada (v1.172.0): dá um nome quando a tela pede um pacote novo
  const nomePacote = p.locator('input[aria-label^="Nome do novo pacote"]');
  if (await nomePacote.isVisible().catch(() => false)) await nomePacote.fill('Pacote T7');
};
// Escolhe a planilha na aba Planilha: o arquivo é lido na hora (sem botão de importar) e o resumo para conferir aparece sozinho
const escolherArquivo = async (p, caminho) => {
  await p.click('[data-testid=aba-planilha]');
  await p.setInputFiles('#arquivo', caminho);
  await p.locator('[data-testid=quadros-arquivo]').waitFor({ timeout: 20000 });
};
// Texto do resumo da leitura (inclui os detalhes recolhidos): espaços normalizados; "3" e "telefones válidos" ficam em elementos separados, por isso \s*
const textoResumo = async (p) => ((await p.locator('[data-testid=resumo-arquivo]').textContent().catch(() => '')) || '').replace(/\s+/g, ' ');
// Ao reabrir o popup o pacote volta a "novo": se o dono já tem o "Pacote T7", usa o existente (o nome é único por dono)
const usarPacoteT7 = async (p) => { const o = p.locator('[data-testid=pacote-existente] option:has-text("Pacote T7")'); await p.click('[data-testid=pacote-modo-existente]'); if (await o.count()) await p.selectOption('[data-testid=pacote-existente]', { label: (await o.first().innerText()).trim() }); else await p.click('[data-testid=pacote-modo-novo]'); };
const escolherLead = async (p, seletorLinha) => { if (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) await p.click('[data-testid=fechar-adicionar]'); await p.click(seletorLinha + ' td:nth-child(2)'); await p.locator('[data-testid=painel-lead]').first().waitFor(); };
const acao = async (p, nome, botao) => { await escolherLead(p, `tr:has-text("${nome}")`); await p.click(`[data-testid=painel-lead] >> button:has-text("${botao}")`); };

// Espera até a condição no banco ficar verdadeira (máx. 6 s)
const ate = async (fn) => { for (let i = 0; i < 160; i++) { if (fn()) return true; await espera(200); } return false; };

(async () => {
  // ---- Estado inicial ----
  const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
  const ANA_COD = sql(`select codigo from "Usuario" where id='${ANA}'`);
  const IND_USER = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
  sql(`delete from "Lead" where "empresaId" in ('${EMP}','${IND}') or "usuarioId" in (select id from "Usuario" where cargo='SUPERADMIN')`);
  sql(`delete from "ImportacaoLeads" where "atorId" in (select id from "Usuario" where "empresaId" in ('${EMP}','${IND}') or cargo='SUPERADMIN')`); // a tela mostra o relatório das importações dos últimos 10 min: começa sem nenhuma
  sql(`delete from "PacoteLeads" where nome='Pacote T7'`); // pacote criado pelo teste em rodadas anteriores (o nome é único por dono)
  sql(`delete from "Sessao" where "usuarioId"='teste-beto'`); sql(`delete from "Usuario" where id='teste-beto'`);
  sql(`insert into "Usuario"(id,codigo,nome,email,whatsapp,cargo,"empresaId","senhaHash","atualizadoEm") values ('teste-beto','EUT0001','Beto Vendas','beto-leads@empresaexemplo.com.br','11977776666','USUARIO','${EMP}',(select "senhaHash" from "Usuario" where id='${ANA}'),now())`);
  sql(`update "Empresa" set "limiteLeads"=null, ativa=true, "expiraEm"=(current_date+40)::timestamp, "limiteUsuarios"=10 where id in ('${EMP}','${IND}')`);
  sql(`update "Usuario" set "limiteLeads"=null, status='ATIVO', permissoes=ARRAY['leads','campanhas','conversas','arquivos','empresa-ia'] where id='${ANA}'`);

  const SA = sql(`select id from "Usuario" where email='superadmin@disparopro.com.br'`);
  const COM_WHATSAPP = [ANA, 'teste-beto', IND_USER, SA];
  for (const id of COM_WHATSAPP) sql(`insert into "WhatsappSessao"(id,"usuarioId",status,"atualizadoEm") values ('${id}','${id}','CONECTADO',now()) on conflict (id) do update set status='CONECTADO'`);
  const b = await chromium.launch();
  const novo = async () => { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); p.on('dialog', (d) => d.accept()); return [c, p]; };
  const entrar = async (p, email, senha, modulo) => {
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`text=${modulo}`);
    await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
  };
  // Desde a decisão #213 todo cadastro de leads passa pelo teste de WhatsApp: o resultado vem no relatório da importação
  const resultado = async (p) => {
    const rel = p.locator('[data-testid=importacao-relatorio] [data-testid=importacao-resumo]');
    if (await rel.count()) return (await rel.innerText()).trim();
    return (await p.locator('[data-testid=resultado-leads]').innerText().catch(() => '')).trim();
  };
  const importar = async (p, seletor) => {
    const fechar = p.locator('[data-testid=importacao-relatorio] >> text=Fechar'); if (await fechar.count()) await fechar.click();
    await p.click(seletor);
    await p.locator('[data-testid=importacao-relatorio]').waitFor({ timeout: 25000 });
  };
  const lead = (tel) => sql(`select codigo||'|'||nome||'|'||"codigoUsuario"||'|'||coalesce("codigoEmpresa",'-')||'|'||ativo||'|'||status from "Lead" where telefone='${tel}' and ("empresaId" is distinct from '${IND}')`);

  // ===== 1. Usuário de empresa (Ana) =====
  let [c, p] = await novo();
  await entrar(p, 'ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business');
  await clicarMenu(p, 'Leads'); await p.waitForURL('**/leads');
  ok('Usuário: tela "Seus leads"', (await p.locator('h1:has-text("Seus leads")').count()) === 1);
  ok('Usuário: sem escolha de dono', (await p.locator('#dono').count()) === 0);
  await abrirAdd(p); await p.fill('#bulk', 'Maria Teste; (11) 98765-4321'); await importar(p, 'button:has-text("Salvar leads colados")');
  const l1 = lead('5511987654321').split('|');
  ok('Adicionar um: código EL + 5 dígitos (#63)', /^EL\d{5,}$/.test(l1[0]), l1[0]);
  ok('Lead guarda código do usuário e da empresa (#63)', l1[2] === ANA_COD && /^E\d{5,}$/.test(l1[3]), l1.join('|'));
  await p.fill('#bulk', 'Fulano; abc'); await p.click('button:has-text("Salvar leads colados")'); await espera(800);
  ok('Telefone inválido é recusado', (await resultado(p)).includes('inválido'));

  await abrirAdd(p); await p.fill('#bulk', 'João Colado; 21 99876-5432\nMaria repetida; 11987654321\nNúmero ruim; 12\n+1 305 555 0199\nJoão de novo; (21) 99876-5432');
  await importar(p, 'button:has-text("Salvar leads colados")');
  const rc = await resultado(p);
  ok('Colar vários: salva e resume repetidos/inválidos (#54)', rc.includes('2 leads importados') && rc.includes('1 já estavam') && rc.includes('1 repetidos') && rc.includes('1 com número inválido'), rc);
  ok('Número estrangeiro aceito (#55)', sql(`select count(*) from "Lead" where telefone='13055550199'`) === '1');
  ok('Só o telefone: nome em branco', sql(`select nome from "Lead" where telefone='13055550199'`) === '');

  // Arquivo com cabeçalho (colunas fora de ordem)
  await escolherArquivo(p, ARQ('leads-com-cabecalho.xlsx'));
  const resumo = await textoResumo(p);
  ok('Planilha com cabeçalho: detecta colunas em qualquer posição (#53)', resumo.includes('Cabeçalho encontrado') && resumo.includes('encontrados em qualquer coluna'), resumo);
  ok('Resumo antes de salvar: 3 válidos, 1 inválido', /3\s*telefones válidos/.test(resumo) && resumo.includes('1 não serão importados') && resumo.includes('1 sem telefone'), resumo);
  await p.screenshot({ path: OUT + '/leads-resumo-arquivo.png' });
  await importar(p, '[data-testid=salvar-importacao]');
  ok('Planilha salva (inclusive número estrangeiro)', await ate(() => sql(`select string_agg(nome, ',' order by nome) from "Lead" where telefone in ('5511991110001','5521991110002','13055550104')`) === 'Planilha Dois,Planilha Quatro,Planilha Um'));

  // Arquivo sem cabeçalho e sem nomes
  await escolherArquivo(p, ARQ('leads-sem-cabecalho.xlsx'));
  const r2 = await textoResumo(p);
  ok('Planilha sem cabeçalho: identifica sozinho, nome em branco (#61)', r2.includes('Sem cabeçalho') && r2.includes('2 sem nome'), r2);
  await importar(p, '[data-testid=salvar-importacao]');
  ok('Sem cabeçalho: o repetido dentro do arquivo já sai do resumo (entra uma vez só)', (await resultado(p)).includes('2 leads importados'), await resultado(p));

  // CSV
  await escolherArquivo(p, ARQ('leads.csv'));
  await importar(p, '[data-testid=salvar-importacao]');
  ok('CSV com ; e aspas', sql(`select nome from "Lead" where telefone='5511991110007'`) === 'Silva; Csv');

  // Editar, inativar, status
  await p.goto(BASE + '/leads?q=Maria'); await espera(800);
  await acao(p, 'Maria Teste', 'Editar');
  ok('Usuário de empresa não edita telefone (#56)', await p.locator('#ed-tel').isDisabled());
  await p.fill('#ed-nome', 'Maria Editada'); await p.click('form >> button:has-text("Salvar")'); await espera(1000);
  ok('Usuário edita o nome', lead('5511987654321').split('|')[1] === 'Maria Editada');
  await acao(p, 'Maria Editada', 'Inativar');
  ok('Inativa o lead', await ate(() => lead('5511987654321').split('|')[4] === 'false'));
  await p.goto(BASE + '/leads?situacao=inativos'); await espera(800);
  await acao(p, 'Maria Editada', 'Reativar');
  ok('Reativa o lead', await ate(() => lead('5511987654321').split('|')[4] === 'true'));
  await p.goto(BASE + '/leads?q=Maria'); await espera(800);
  await escolherLead(p, 'tr:has-text(\"Maria Editada\")'); await p.selectOption('[data-testid=painel-lead] select', 'PEDIU_SAIR'); await espera(1200);
  ok('Status manual "Pediu para sair" com data (#57, #59)', sql(`select status||'|'||("pediuSairEm" is not null) from "Lead" where telefone='5511987654321'`) === 'PEDIU_SAIR|true');
  ok('Mostra "bloqueado até" (45 dias)', (await p.locator('text=bloqueado até').count()) >= 1);
  ok('Usuário não tem botão Excluir (#56)', (await p.locator('button:has-text("Excluir")').count()) === 0);
  await p.goto(BASE + '/leads'); await espera(800);
  await p.screenshot({ path: OUT + '/leads-usuario.png' });
  await c.close();

  // ===== 2. Admin da Empresa =====
  [c, p] = await novo();
  await entrar(p, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business');
  ok('Admin tem "Leads" no menu', (await contaNoMenu(p, 'Leads')) === 1);
  await clicarMenu(p, 'Leads'); await p.waitForURL('**/leads');
  ok('Admin vê os leads dos usuários com a coluna Usuário', (await p.locator('th:has-text("Usuário")').count()) === 1 && (await p.locator(`td:has-text("${ANA_COD} • Ana")`).count()) >= 1);
  ok('Admin tem Excluir (#354, muda a #56)', (await p.locator('button:has-text("Excluir")').count()) > 0);
  await abrirAdd(p); await p.selectOption('#dono', 'teste-beto');
  await abrirAdd(p); await p.fill('#bulk', 'Do Beto; 11 97777-0001\nNúmero da Ana; 11987654321');
  await importar(p, 'button:has-text("Salvar leads colados")');
  const ra = await resultado(p);
  ok('Número de outro usuário da empresa: fica com quem cadastrou primeiro, sem dizer quem (#54)', ra.includes('1 lead importado') && ra.includes('1 já cadastrados por outro usuário da empresa') && !ra.includes('Ana'), ra);
  ok('Lead do Beto com o código dele', lead('5511977770001').split('|')[2] === 'EUT0001');
  await acao(p, 'Do Beto', 'Editar');
  ok('Admin edita o telefone', !(await p.locator('#ed-tel').isDisabled()));
  await p.fill('#ed-tel', '11 97777-0002'); await p.click('form >> button:has-text("Salvar")'); await espera(1000);
  ok('Telefone alterado pelo Admin', sql(`select count(*) from "Lead" where telefone='5511977770002' and "usuarioId"='teste-beto'`) === '1');

  // Limite por usuário (Admin) e da empresa (Super Admin) — decisão #58
  sql(`update "Usuario" set "limiteLeads"=2 where id='teste-beto'`);
  await abrirAdd(p); await p.selectOption('#dono', 'teste-beto'); await usarPacoteT7(p); await p.fill('#bulk', '11 97777-0003\n11 97777-0004'); await importar(p, 'button:has-text("Salvar leads colados")');
  ok('Limite do usuário: só o que cabe é salvo', (await resultado(p)).includes('1 lead importado') && (await resultado(p)).includes('limite do usuário'), await resultado(p));
  sql(`update "Usuario" set "limiteLeads"=null where id='teste-beto'`);
  const totalEmp = sql(`select count(*) from "Lead" where "empresaId"='${EMP}'`);
  sql(`update "Empresa" set "limiteLeads"=${totalEmp} where id='${EMP}'`);
  await abrirAdd(p); await p.selectOption('#dono', 'teste-beto'); await usarPacoteT7(p); await p.fill('#bulk', '11 97777-0005'); await importar(p, 'button:has-text("Salvar leads colados")');
  ok('Limite da empresa barra novos leads', (await resultado(p)).includes('limite da empresa'), await resultado(p));
  sql(`update "Empresa" set "limiteLeads"=null where id='${EMP}'`);
  if (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) await p.click('[data-testid=fechar-adicionar]'); // o popup cobre o menu
  await clicarMenu(p, 'Usuários'); await p.waitForURL('**/usuarios');
  ok('Lista de usuários mostra código e leads / limite', (await p.locator('td:has-text("EUT0001")').count()) === 1 && (await p.locator('tr:has-text("Beto") >> text=/ ilimitado').count()) === 1);
  await p.click('tr:has-text("Beto Vendas") >> button:has-text("Editar")');
  await p.uncheck('form >> input[name=ilimitado]'); await p.fill('#u-limite', '500'); await p.click('button:has-text("Salvar alterações")'); await espera(1200);
  ok('Admin define o limite do usuário no cadastro', sql(`select "limiteLeads" from "Usuario" where id='teste-beto'`) === '500');
  // Excluir o Beto transferindo para a Ana (#49)
  const doBeto = sql(`select count(*) from "Lead" where "usuarioId"='teste-beto'`);
  await p.click('tr:has-text("Beto Vendas") >> button:has-text("Excluir")');
  await p.selectOption('#destino', ANA); await p.click('button:has-text("Excluir definitivamente")'); await espera(1500);
  ok('Excluir usuário transfere os leads com o código do novo dono (#49)', Number(doBeto) > 0 && sql(`select count(*) from "Lead" where telefone in ('5511977770002','5511977770003') and "usuarioId"='${ANA}' and "codigoUsuario"='${ANA_COD}'`) === '2', doBeto);
  await c.close();

  // ===== 3. Usuário Individual =====
  [c, p] = await novo();
  await entrar(p, 'usuario@disparopro.com.br', 'User@12345678');
  await p.goto(BASE + '/leads');
  await abrirAdd(p); await p.fill('#bulk', 'Mesmo número da Ana; 11 98765-4321'); await importar(p, 'button:has-text("Salvar leads colados")');
  const li = sql(`select codigo||'|'||"codigoEmpresa" from "Lead" where "empresaId"='${IND}' and telefone='5511987654321'`).split('|');
  ok('Conta individual é separada: pode ter o mesmo número (#54)', /^L\d{5,}$/.test(li[0] || ''), li.join('|'));
  await acao(p, 'Mesmo número', 'Editar');
  ok('Individual edita o telefone (#56)', !(await p.locator('#ed-tel').isDisabled()));
  await p.click('button[aria-label=Fechar]');
  ok('Individual tem Excluir (#354, muda a #56)', (await p.locator('button:has-text("Excluir")').count()) > 0);
  await c.close();

  // ===== 4. Super Admin =====
  [c, p] = await novo();
  await entrar(p, 'superadmin@disparopro.com.br', 'Super@12345678');
  sql(`update "Sessao" set "cofreAcessoAte"=now()+interval '20 minutes',"plataformaAcessoAte"=now()+interval '20 minutes' where "usuarioId" in (select id from "Usuario" where cargo='SUPERADMIN')`); // libera o cofre (#214)
  ok('Super Admin tem "Meu WhatsApp" (#62)', (await contaNoMenu(p, 'Meu WhatsApp')) === 1);
  ok('Texto "sem enviar mensagem" removido do painel', (await p.locator('text=sem enviar mensagem').count()) === 0);
  await p.goto(BASE + '/leads?quadro=usuarios'); await espera(900);
  ok('Super Admin vê leads de empresa e individual com a coluna Conta', (await p.locator('th:has-text("Conta")').count()) === 1 && (await p.locator('td:has-text("Empresa Exemplo")').count()) >= 1 && (await p.locator('td:has-text("Conta Individual")').count()) >= 1);
  await abrirAdd(p); await p.fill('#bulk', 'Lead do Super; 11 96666-0001'); await importar(p, 'button:has-text("Salvar leads colados")');
  ok('Super Admin cadastra lead para si (código L, sem empresa)', /^L\d{5,}\|-$/.test(sql(`select codigo||'|'||coalesce("codigoEmpresa",'-') from "Lead" where telefone='5511966660001'`)));
  await p.goto(BASE + '/leads?quadro=meus'); await espera(800);
  ok('Filtro "Meus leads"', (await p.locator('tbody tr').count()) === 1);
  await acao(p, 'Lead do Super', 'Excluir'); await espera(1200);
  ok('Super Admin exclui lead', sql(`select count(*) from "Lead" where telefone='5511966660001'`) === '0');
  if (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) await p.click('[data-testid=fechar-adicionar]');
  await clicarMenu(p, 'Empresas'); await p.waitForURL('**/empresas');
  ok('Empresas mostram código e leads', (await p.locator('text=/E\\d{5} • Empresa Exemplo/').count()) === 1 && (await p.locator('text=/Leads: \\d+ \\/ ilimitado/').count()) >= 1);
  await p.click('article:has-text("Empresa Exemplo") >> button:has-text("Limite de leads")');
  await p.uncheck('article:has-text("Empresa Exemplo") >> input[name=ilimitado]'); await p.fill('article:has-text("Empresa Exemplo") >> input[name=limiteLeads]', '5000');
  await p.click('button:has-text("Salvar limite")'); await espera(1200);
  ok('Super Admin define o limite da empresa', sql(`select "limiteLeads" from "Empresa" where id='${EMP}'`) === '5000');
  sql(`update "Empresa" set "limiteLeads"=null where id='${EMP}'`);
  await p.goto(BASE + '/leads'); await espera(800);
  await p.screenshot({ path: OUT + '/leads-superadmin.png' });
  await espera(900); if (await p.locator('[data-testid=gaveta-adicionar]').isVisible()) await p.click('[data-testid=fechar-adicionar]');
  await clicarMenu(p, 'Dashboard'); await p.waitForURL('**/dashboard');
  const totalLeads = sql(`select count(*) from "Lead"`);
  // O painel mostra a linha "Leads (total) • hoje" com valor "<total> • <hoje>"
  const txtDash = await p.locator('body').innerText();
  ok('Dashboard do Super Admin com total real de leads', new RegExp('Leads \\(total\\) • hoje\\s*' + Number(totalLeads).toLocaleString('pt-BR').replace('.', '\\.') + ' • \\d+').test(txtDash), totalLeads);
  await c.close();

  // Limpeza
  sql(`update "Usuario" set "limiteLeads"=null where id='${ANA}'`);
  sql(`delete from "WhatsappSessao" where id in (${COM_WHATSAPP.map((i) => `'${i}'`).join(',')}) and creds is null`);
  await b.close();
  console.log(res.join('\n'));
  console.log(`\n${res.filter((r) => r.startsWith('PASSOU')).length}/${res.length} passaram`);
})().catch((e) => { console.error(e); console.log(res.join('\n')); process.exit(1); });
