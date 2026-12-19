// Teste da decisão #452: menu "Atendimento IA" e as telas da recepção e do atendimento por produto.
// Requer: site em :3005, serviço 24/7 em :4000 (IA simulada) e Postgres com seed.
// Uso: node apps/web/tests/etapa144-atendimento-ia.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const { itensDaAba, gruposDaAba, abrirAba } = require('./_menu.cjs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const EMP = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
const USU = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
sql(`insert into "FichaEmpresa"(id,"empresaId",nome,"atualizadoEm") values ('t135ficha','${EMP}','',now()) on conflict ("empresaId") do nothing`);
const FICHA = sql(`select id from "FichaEmpresa" where "empresaId"='${EMP}'`);
const antes = sql(`select "scriptAtendimento" || '§' || "scriptAtendimentoAnterior" || '§' || "comoQualificar" from "FichaEmpresa" where id='${FICHA}'`).split('§');
const IA = `insert into "ConfigIA"(tarefa,provedor,modelo,"urlBase","precoEntrada","precoSaida","atualizadoEm") values ('conversar','simulado','simulado','',0,0,now()) on conflict (tarefa) do update set provedor='simulado', modelo='simulado', "urlBase"=''`;
const limpar = () => { sql(`delete from "Lead" where telefone='5511990135135'`); sql(`delete from "Produto" where nome like 'T135 %'`); };
const restaurarFicha = () => sql(`update "FichaEmpresa" set "scriptAtendimento"='${antes[0].replace(/'/g, "''")}', "scriptAtendimentoAnterior"='${antes[1].replace(/'/g, "''")}', "comoQualificar"='${antes[2].replace(/'/g, "''")}' where id='${FICHA}'`);
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`); sql(IA);
  const b = await chromium.launch();
  try {
    const entrar = async (email, senha, modulo, vp = { width: 1280, height: 900 }) => {
      const p = await (await b.newContext({ viewport: vp })).newPage();
      await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`button:has-text("${modulo}")`);
      await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
      return p;
    };
    const p = await entrar('usuario@disparopro.com.br', 'User@12345678');

    // ===== Menu =====
    const grupos = await gruposDaAba(p);
    ok('Menu tem o grupo Atendimento IA, logo depois de Vendas', grupos.indexOf('Atendimento IA') === grupos.indexOf('Vendas') + 1, grupos.join(','));
    const itens = await itensDaAba(p);
    ok('Atendimento IA tem Seus dados (conta Individual), Recepção, Estilo de conversa, Produtos e Testar atendimento', ['Seus dados', 'Recepção', 'Estilo de conversa', 'Produtos', 'Testar atendimento'].every((t) => itens.includes(t)), itens.join(','));
    ok('Empresa | IA, Usuário | IA e o Estilo de conversa antigo saíram de Configurações', !itens.some((t) => /Empresa \| IA|Usuário \| IA/.test(t)) && itens.filter((t) => t === 'Estilo de conversa').length === 1);
    await abrirAba(p); await p.hover('[data-testid="menu-aba-grupo-Atendimento IA"]'); await p.waitForSelector('[data-testid=menu-aba-quadro]');
    const colunas = await p.locator('[data-testid=menu-aba-quadro]').innerText();
    ok('O quadro mostra as três colunas: Quem atende, O que ela sabe e Conferir', /QUEM ATENDE/i.test(colunas) && /O QUE ELA SABE/i.test(colunas) && /CONFERIR/i.test(colunas));
    await p.screenshot({ path: `${OUT}/135-menu.png` });
    await p.mouse.move(1200, 850); await espera(400);

    // ===== Endereços antigos =====
    await p.goto(BASE + '/empresa-ia'); ok('/empresa-ia leva para Atendimento IA > Produtos', /\/atendimento-ia\/produtos$/.test(new URL(p.url()).pathname));
    await p.goto(BASE + '/estilo-conversa'); ok('/estilo-conversa leva para Atendimento IA > Estilo de conversa', new URL(p.url()).pathname === '/atendimento-ia/estilo');
    await p.goto(BASE + '/atendimento-ia/suporte'); ok('Usuário não abre Suporte e Fale conosco (só Super Admin)', new URL(p.url()).pathname === '/dashboard');

    // ===== Dados =====
    await p.goto(BASE + '/atendimento-ia/dados', { waitUntil: 'networkidle' });
    await p.click('[data-testid=editar-dados]'); await espera(300);
    ok('Dados: o formulário abre sem o Como qualificar (foi para a Recepção) e sem a lista de produtos', (await p.locator('#ei-nome').count()) === 1 && (await p.locator('#ei-qualificar').count()) === 0 && (await p.locator('[data-testid=lista-produtos]').count()) === 0);
    sql(`update "FichaEmpresa" set "comoQualificar"='T135 QUALIFICAR ANTIGO' where id='${FICHA}'`);
    await p.click('button:has-text("Salvar dados")');
    ok('Salvar os dados NÃO apaga o Como qualificar salvo', await ate(() => sql(`select "comoQualificar" from "FichaEmpresa" where id='${FICHA}'`) === 'T135 QUALIFICAR ANTIGO'));

    // ===== Recepção =====
    sql(`update "FichaEmpresa" set "scriptAtendimento"='T135 SCRIPT A', "scriptAtendimentoAnterior"='' where id='${FICHA}'`);
    await p.goto(BASE + '/atendimento-ia/recepcao', { waitUntil: 'networkidle' });
    ok('Recepção mostra o desenho do caminho, o script da recepção (o de antes) e o Como qualificar', (await p.locator('[data-testid=fluxo-recepcao]').count()) === 1 && (await p.inputValue('[data-testid=script-recepcao-texto]')) === 'T135 SCRIPT A' && (await p.inputValue('#rec-qualificar')) === 'T135 QUALIFICAR ANTIGO');
    ok('Voltar ao anterior fica desativado sem texto anterior; Salvar desativado sem mudança', (await p.locator('[data-testid=script-recepcao-voltar]').isDisabled()) && (await p.locator('[data-testid=script-recepcao-salvar]').isDisabled()));
    await p.fill('[data-testid=script-recepcao-texto]', 'T135 SCRIPT B'); await p.click('[data-testid=script-recepcao-salvar]');
    ok('Salvar grava o script novo e guarda o anterior', await ate(() => sql(`select "scriptAtendimento" || '|' || "scriptAtendimentoAnterior" from "FichaEmpresa" where id='${FICHA}'`) === 'T135 SCRIPT B|T135 SCRIPT A'));
    await ate(async () => !(await p.locator('[data-testid=script-recepcao-voltar]').isDisabled()));
    p.once('dialog', (d) => d.accept());
    await p.click('[data-testid=script-recepcao-voltar]');
    ok('Voltar ao anterior troca os dois (dá para desfazer)', await ate(() => sql(`select "scriptAtendimento" || '|' || "scriptAtendimentoAnterior" from "FichaEmpresa" where id='${FICHA}'`) === 'T135 SCRIPT A|T135 SCRIPT B'));
    await ate(async () => (await p.inputValue('[data-testid=script-recepcao-texto]')) === 'T135 SCRIPT A');
    await p.screenshot({ path: `${OUT}/135-recepcao.png`, fullPage: true });

    // ===== Produtos =====
    await p.goto(BASE + '/atendimento-ia/produtos', { waitUntil: 'networkidle' });
    await p.click('[data-testid=novo-produto]'); await p.fill('[data-testid=produto-nome]', 'T135 Residencial Jardim'); await p.click('[data-testid=produto-criar]');
    await p.waitForURL('**/atendimento-ia/produtos/*', { timeout: 10000 }); await p.waitForLoadState('networkidle');
    const pA = sql(`select id from "Produto" where nome='T135 Residencial Jardim'`);
    ok('Criar o produto abre a página dele, na aba Script', new URL(p.url()).pathname === `/atendimento-ia/produtos/${pA}` && (await p.locator('[data-testid=aba-script][aria-current=page]').count()) === 1);
    ok('Produto sem script mostra "usa o da recepção"', /usa o da recepção/.test(await p.locator('[data-testid=script-produto]').innerText()));
    await p.fill('[data-testid=script-produto-texto]', 'T135 SCRIPT DO JARDIM'); await p.click('[data-testid=script-produto-salvar]');
    ok('Script do produto é gravado', await ate(() => sql(`select script from "Produto" where id='${pA}'`) === 'T135 SCRIPT DO JARDIM'));
    await p.screenshot({ path: `${OUT}/135-produto-script.png`, fullPage: true });
    await p.click('[data-testid=aba-apelidos]'); await p.waitForURL('**aba=apelidos');
    for (const a of ['prédio da praça', 'RJ', 'rj']) { await p.fill('[data-testid=novo-apelido]', a); await p.click('[data-testid=incluir-apelido]'); await espera(700); }
    ok('Apelidos: inclui e não repete (sem diferenciar maiúsculas)', await ate(() => sql(`select array_to_string(apelidos, ',') from "Produto" where id='${pA}'`) === 'prédio da praça,RJ'));
    await p.screenshot({ path: `${OUT}/135-produto-apelidos.png`, fullPage: true });
    await p.click('[data-testid=aba-materiais]'); await p.waitForURL('**aba=materiais');
    ok('Aba Materiais traz os botões de material (os de antes)', (await p.locator('button:has-text("+ Texto")').count()) === 1);
    await p.click('[data-testid=aba-arquivos]'); await p.waitForURL('**aba=arquivos');
    ok('Aba Arquivos traz a área de arquivos que a IA pode enviar', /Arquivos que a IA pode enviar/i.test(await p.locator('main').innerText()));
    // segundo produto, pelo banco (só para ter dois)
    sql(`insert into "Produto"(id,"fichaId",nome,"atualizadoEm") values ('t135b','${FICHA}','T135 Loteamento Serra',now())`);
    await p.goto(BASE + '/atendimento-ia/produtos', { waitUntil: 'networkidle' });
    const linha = p.locator('[data-testid=produto-linha][data-produto="T135 Residencial Jardim"]');
    ok('A lista mostra script próprio, apelidos e leads em atendimento', /script próprio/.test(await linha.innerText()) && /prédio da praça, RJ/.test(await linha.innerText()) && /0 leads/.test(await linha.innerText()));
    ok('Produto sem script na lista: "usa o da recepção"', /usa o da recepção/.test(await p.locator('[data-testid=produto-linha][data-produto="T135 Loteamento Serra"]').innerText()));
    await p.screenshot({ path: `${OUT}/135-produtos.png`, fullPage: true });

    // ===== Testar atendimento (IA simulada) =====
    await p.goto(BASE + '/atendimento-ia/testar', { waitUntil: 'networkidle' });
    await p.fill('[data-testid=conversa-pergunta]', 'oi, tudo bem?'); await p.click('[data-testid=conversa-testar]');
    await p.waitForSelector('[data-testid=conversa-resultado]', { timeout: 20000 });
    ok('Testar: sem vínculo e sem citar = Recepção (ainda sem produto)', await ate(async () => (await p.locator('[data-testid=conversa-atendimento]').getAttribute('data-modo', { timeout: 500 })) === 'recepcao', 15000));
    await p.fill('[data-testid=conversa-pergunta]', 'quanto custa o apê do prédio da praça?'); await p.click('[data-testid=conversa-testar]');
    ok('Testar: citou o apelido = atendimento do produto, com o motivo', await ate(async () => /Atendimento do produto: T135 Residencial Jardim \(pelo nome ou apelido/.test(await p.locator('[data-testid=conversa-atendimento]').innerText()), 20000));
    await p.selectOption('[data-testid=conversa-produto]', { label: 'Campanha: T135 Residencial Jardim' });
    await p.selectOption('[data-testid=conversa-produto-anuncio]', { label: 'Anúncio: T135 Loteamento Serra' });
    await p.fill('[data-testid=conversa-pergunta]', 'oi'); await p.click('[data-testid=conversa-testar]');
    ok('Testar: campanha e anúncio de produtos diferentes = a recepção pergunta qual', await ate(async () => /pergunta qual dos dois/.test(await p.locator('[data-testid=conversa-atendimento]').innerText()), 20000));
    await p.screenshot({ path: `${OUT}/135-testar.png`, fullPage: true });

    // ===== Conversas IA: produto em atendimento e troca =====
    const LID = 't135lead';
    sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","empresaId","codigoUsuario","codigoEmpresa",status,"ultimaMensagemEm","produtoAtendimentoId","produtoAtendimentoEm","atualizadoEm") select '${LID}','T135L','Maria T135','5511990135135','${USU}','${EMP}',coalesce(codigo,''),'', 'EM_CONVERSA', now(), 't135b', now(), now() from "Usuario" where id='${USU}'`);
    sql(`insert into "Mensagem"(id,"leadId",autor,texto,"criadoEm") values ('t135m1','${LID}','LEAD','quero ver o residencial',now()-interval '3 min'),('t135m2','${LID}','IA','Claro! O Jardim tem 2 quartos',now()-interval '2 min'),('t135m3','${LID}','LEAD','na verdade prefiro um lote',now()-interval '1 min'),('t135m4','${LID}','IA','Temos lotes de 300 m²',now())`);
    sql(`insert into "TrocaProdutoLead"(id,"leadId","deNome","paraNome",motivo,"criadoEm") values ('t135t1','${LID}','','T135 Residencial Jardim','citado',now()-interval '150 sec'),('t135t2','${LID}','T135 Residencial Jardim','T135 Loteamento Serra','citado',now()-interval '30 sec')`);
    await p.goto(`${BASE}/conversas?lead=${LID}`, { waitUntil: 'networkidle' });
    ok('Conversa mostra o produto em atendimento', /Produto em atendimento: T135 Loteamento Serra/.test(await p.locator('[data-testid=produto-atendimento]').innerText()));
    const marcas = await p.locator('[data-testid=marca-troca]').allInnerTexts();
    ok('As trocas aparecem entre as mensagens, na ordem', marcas.length === 2 && /Recepção → T135 Residencial Jardim/.test(marcas[0]) && /T135 Residencial Jardim → T135 Loteamento Serra/.test(marcas[1]), marcas.join(' | '));
    const ordem = await p.evaluate(() => { const els = [...document.querySelectorAll('[data-testid=marca-troca], [data-autor]')]; return els.map((e) => e.getAttribute('data-testid') === 'marca-troca' ? 'T' : e.getAttribute('data-autor')[0]).join(''); });
    ok('Ordem: lead, troca, IA, lead, troca, IA', ordem.replace(/[^TLI]/g, '') === 'LTILTI' || ordem.includes('LTILTI'), ordem);
    ok('O Script de atendimento saiu do menu ⋮ das Conversas', (await p.locator('[data-testid=script-menu-pc], [data-testid=script-menu], [data-testid=botao-script-atendimento]').count()) === 0);
    await p.screenshot({ path: `${OUT}/135-conversa-troca.png` });

    // ===== Avisos: o aviso novo =====
    await p.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
    ok('Avisos tem o "Lead sem produto" (liga e desliga)', (await p.locator('[data-testid="aviso-sem-produto"]').count()) === 1);

    // ===== Celular 320 px: nada estoura =====
    const m = await (await b.newContext({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true, storageState: await p.context().storageState() })).newPage();
    for (const r of ['dados', 'recepcao', 'estilo', 'produtos', `produtos/${pA}`, `produtos/${pA}?aba=apelidos`, `produtos/${pA}?aba=materiais`, 'testar']) {
      await m.goto(`${BASE}/atendimento-ia/${r}`, { waitUntil: 'networkidle' });
      const [sw, iw] = await m.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      ok(`320 px: ${r} sem rolagem de lado`, sw <= iw, `${sw}/${iw}`);
    }
    await m.goto(`${BASE}/atendimento-ia/produtos`, { waitUntil: 'networkidle' });
    ok('Celular: Produtos em cartões, com botão Novo produto de 44 px ou mais', (await m.locator('[data-testid=produto-cartao]').count()) >= 2 && (await m.locator('[data-testid=novo-produto]').boundingBox()).height >= 44);
    await m.screenshot({ path: `${OUT}/135-cel-produtos.png`, fullPage: true });
    await m.goto(`${BASE}/atendimento-ia/produtos/${pA}`, { waitUntil: 'networkidle' });
    ok('Celular: as abas do produto aparecem (44 px ou mais de altura)', (await m.locator('[data-testid=abas-produto]').boundingBox()).height >= 44);
    await m.screenshot({ path: `${OUT}/135-cel-produto.png`, fullPage: true });

    // ===== Super Admin e Admin da Empresa (paridade) =====
    const sa = await entrar('superadmin@disparopro.com.br', 'Super@12345678');
    const itSa = await itensDaAba(sa);
    ok('Super Admin tem o Atendimento IA completo e Suporte e Fale conosco', ['Dados da empresa', 'Recepção', 'Estilo de conversa', 'Produtos', 'Testar atendimento', 'Suporte e Fale conosco'].every((t) => itSa.includes(t)), itSa.join(','));
    await sa.goto(BASE + '/atendimento-ia/suporte', { waitUntil: 'networkidle' });
    ok('Super Admin abre Suporte e Fale conosco (orientações do suporte e do Fale conosco)', new URL(sa.url()).pathname === '/atendimento-ia/suporte' && /Fale conosco/i.test(await sa.locator('main').innerText()));
    await sa.goto(BASE + '/atendimento-ia/recepcao', { waitUntil: 'networkidle' });
    ok('Super Admin tem o "Definir como script padrão" na Recepção', (await sa.locator('[data-testid=definir-script-padrao]').count()) === 1);
    const ad = await entrar('admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business');
    const itAd = await itensDaAba(ad);
    ok('Admin da Empresa tem o Atendimento IA', ['Dados da empresa', 'Recepção', 'Estilo de conversa', 'Produtos', 'Testar atendimento'].every((t) => itAd.includes(t)) && !itAd.includes('Suporte e Fale conosco'), itAd.join(','));
  } catch (e) {
    ok('Sem erro inesperado', false, e.message.split('\n')[0]);
  } finally {
    await b.close();
    limpar(); restaurarFicha();
    console.log(res.join('\n'));
    console.log(`\n${res.filter((r) => r.startsWith('PASSOU')).length}/${res.length} passaram`);
  }
})();
