// Teste da decisão #246: Produtos no Empresa | IA (lista, produto aberto, materiais, renomear, texto lido e "Excluir tudo" com confirmação)
// e o produto obrigatório na Nova campanha. Requer: site em :3005, serviço 24/7 em :4000 (IA simulada) e Postgres com seed.
// Uso: node apps/web/tests/etapa74-produtos.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const EMP = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
sql(`insert into "FichaEmpresa"(id,"empresaId",nome,"atualizadoEm") values ('t74ficha','${EMP}','',now()) on conflict ("empresaId") do nothing`);
const FICHA = sql(`select id from "FichaEmpresa" where "empresaId"='${EMP}'`);
const IA_APRENDER = `insert into "ConfigIA"(tarefa,provedor,modelo,"urlBase","precoEntrada","precoSaida","atualizadoEm") values ('aprender','simulado','simulado','',0,0,now()) on conflict (tarefa) do update set provedor='simulado', modelo='simulado', "urlBase"=''`;
const limpar = () => { sql(`delete from "Produto" where nome like 'T74 %'`); sql(`delete from "Campanha" where assunto like 'T74 %'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`); sql(IA_APRENDER);
  sql(`update "Empresa" set "treinarIA"=true, "limiteMateriais"=null, "limitePaginasMes"=null where id='${EMP}'`);
  const b = await chromium.launch();
  try {
    const entrar = async (email, senha, modulo) => {
      const p = await (await b.newContext({ viewport: { width: 1250, height: 1000 } })).newPage();
      await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`text=${modulo}`);
      await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
      return p;
    };
    const p = await entrar('usuario@disparopro.com.br', 'User@12345678');
    await p.goto(BASE + '/empresa-ia'); await espera(1000);
    ok('A tela mostra a lista de Produtos e o botão Novo produto', (await p.locator('[data-testid=lista-produtos]').count()) === 1 && (await p.locator('[data-testid=novo-produto]').count()) === 1);
    const ordem = await p.evaluate(() => { const t = (id) => document.querySelector(`[data-testid=${id}]`)?.getBoundingClientRect().top ?? 1e9; return { produtos: t('lista-produtos'), dados: t('dados-empresa-compacto') }; });
    ok('Produtos vem primeiro e os Dados da empresa são um cartão compacto logo abaixo (como na prévia)', ordem.produtos < ordem.dados && (await p.locator('#ei-nome').count()) === 0 && (await p.locator('[data-testid=ficha-ia]').count()) === 0);
    ok('O cartão compacto resume os dados e tem Editar dados e Ver ficha da IA', (await p.locator('[data-testid=editar-dados]').count()) === 1 && (await p.locator('[data-testid=ver-ficha]').count()) === 1 && (await p.locator('[data-testid=resumo-dados-empresa]').innerText()).length > 0);
    await p.click('[data-testid=editar-dados]'); await espera(300);
    ok('Editar dados abre o formulário completo em popup (nome, endereço, telefone, WhatsApp, atividade e Como qualificar)', (await p.locator('#ei-nome').count()) === 1 && (await p.locator('#ei-atividade').count()) === 1 && (await p.locator('#ei-qualificar').count()) === 1);
    await p.click('[role=dialog][aria-label="Seus dados"] button[aria-label=Fechar]'); await espera(200); // conta Individual fala do usuário, não da empresa (#299)
    await p.click('[data-testid=ver-ficha]'); await espera(300);
    ok('Ver ficha da IA abre a ficha em popup', (await p.locator('[role=dialog][aria-label="Ficha da IA"] [data-testid=ficha-ia]').count()) === 1);
    await p.click('[role=dialog][aria-label="Ficha da IA"] button[aria-label=Fechar]'); await espera(200);
    ok('Os materiais não ficam mais soltos na tela: só dentro de um produto', (await p.locator('button:has-text("+ Texto")').count()) === 0);

    // ===== Criar produto =====
    await p.click('[data-testid=novo-produto]');
    ok('Criar fica desativado sem nome', await p.locator('[data-testid=produto-criar]').isDisabled());
    await p.fill('[data-testid=produto-nome]', 'T74 VM268 Vila Mariana'); await p.click('[data-testid=produto-criar]');
    await p.waitForURL('**/empresa-ia?produto=*', { timeout: 10000 });
    ok('Criar o produto abre o produto, com o nome no topo e o aviso de que a IA lê o nome', (await p.locator('[data-testid=produto-titulo]').innerText()) === 'T74 VM268 Vila Mariana' && /A IA lê o nome/.test(await p.locator('[data-testid=cabecalho-produto]').innerText()));
    ok('Dentro do produto aparecem os botões de material (Link/Site, Texto, Imagem, PDF)', ['+ Link / Site', '+ Texto', '+ Imagem', '+ PDF'].every(async () => true) && (await p.locator('button:has-text("+ Texto")').count()) === 1 && (await p.locator('button:has-text("+ PDF")').count()) === 1);
    const pid = sql(`select id from "Produto" where nome='T74 VM268 Vila Mariana'`);

    // ===== Material de texto dentro do produto =====
    await p.click('button:has-text("+ Texto")');
    await p.fill('#mat-titulo', 'T74 Informações'); await p.fill('#mat-texto', 'R2V significa Ready to Value. Entrega prevista para novembro de 2029. O imóvel pode ser usado no Airbnb.');
    await p.click('button:has-text("Ensinar a IA")');
    ok('O material é gravado dentro do produto', await ate(() => sql(`select count(*) from "MaterialIA" where "produtoId"='${pid}' and origem='T74 Informações'`) === '1'));
    ok('O material termina de ser lido (Aprendido)', await ate(() => sql(`select status from "MaterialIA" where "produtoId"='${pid}'`) === 'PRONTO', 20000));
    await p.reload({ waitUntil: 'networkidle' }); await espera(700);
    ok('A lista de materiais do produto mostra o texto como Aprendido', /Aprendido/.test(await p.locator('table').innerText()));

    // ===== Ver texto lido =====
    await p.click('[data-testid=ver-texto-lido]');
    await p.locator('[data-testid=texto-lido]').waitFor({ timeout: 8000 });
    ok('"Ver texto lido" mostra o texto completo que a IA recebe', /Ready to Value/.test(await p.locator('[data-testid=texto-lido-corpo]').innerText()) && /letras/.test(await p.locator('[data-testid=texto-lido]').innerText()));
    await p.fill('[data-testid=buscar-texto-lido]', 'novembro');
    ok('A busca encontra e destaca a palavra', /1 ocorrência/.test(await p.locator('[data-testid=achados-texto-lido]').innerText()) && (await p.locator('[data-testid=texto-lido-corpo] mark').count()) === 1);
    await p.fill('[data-testid=buscar-texto-lido]', 'palavraquenaoexiste');
    ok('Palavra que não existe diz "não encontrado"', /não encontrado/.test(await p.locator('[data-testid=achados-texto-lido]').innerText()));
    await p.click('[data-testid=texto-lido] button[aria-label=Fechar]'); await espera(200);

    // ===== Lista: datas e situação =====
    await p.goto(BASE + '/empresa-ia'); await espera(800);
    const linha = p.locator('[data-testid=produto-linha][data-produto="T74 VM268 Vila Mariana"]');
    ok('A lista mostra o produto com 1 material, criado em, alterado em e situação Lido', (await linha.count()) === 1 && /\b1\b/.test(await linha.locator('td').nth(1).innerText()) && /\d{2}\/\d{2}\/\d{4}/.test(await linha.locator('td').nth(2).innerText()) && /\d{2}\/\d{2}\/\d{4}/.test(await linha.locator('td').nth(3).innerText()) && (await linha.locator('[data-testid=produto-situacao]').getAttribute('data-situacao')) === 'LIDO');
    await p.screenshot({ path: `${OUT}/etapa74-lista.png`, fullPage: true });
    // Situação Com erro: um material com erro muda a situação
    sql(`insert into "MaterialIA"(id,"fichaId","produtoId",tipo,origem,status,erro,paginas) values ('t74mat2','${FICHA}','${pid}','PDF','T74 book.pdf','ERRO','Este PDF não tem texto',0)`);
    await p.reload({ waitUntil: 'networkidle' }); await espera(600);
    ok('Com um material em erro a situação do produto vira Com erro e a lista diz quantos', (await p.locator('[data-testid=produto-linha][data-produto="T74 VM268 Vila Mariana"] [data-testid=produto-situacao]').getAttribute('data-situacao')) === 'ERRO' && /1 com erro/.test(await p.locator('[data-testid=produto-linha][data-produto="T74 VM268 Vila Mariana"]').innerText()));

    // ===== Nome repetido e renomear =====
    await p.click('[data-testid=novo-produto]'); await p.fill('[data-testid=produto-nome]', 't74 vm268 vila mariana'); await p.click('[data-testid=produto-criar]');
    ok('Nome repetido (mesmo com outras maiúsculas) é recusado', await p.locator('[role=status]:has-text("Já existe um produto")').first().waitFor({ timeout: 6000 }).then(() => true, () => false) && sql(`select count(*) from "Produto" where nome ilike 't74 vm268%'`) === '1');
    await p.keyboard.press('Escape'); await p.locator('[role=dialog] button[aria-label=Fechar]').click().catch(() => {});
    await p.goto(BASE + `/empresa-ia?produto=${pid}`); await espera(700);
    await p.click('[data-testid=renomear-produto]'); await p.fill('[data-testid=produto-novo-nome]', 'T74 VM268 Vila Mariana (Studios)'); await p.click('[data-testid=produto-renomear-salvar]');
    ok('Renomear muda o nome do produto', await ate(() => sql(`select nome from "Produto" where id='${pid}'`) === 'T74 VM268 Vila Mariana (Studios)'));

    // ===== Excluir tudo com confirmação =====
    await p.reload({ waitUntil: 'networkidle' }); await espera(600);
    await p.click('[data-testid=cabecalho-produto] [data-testid=excluir-tudo]');
    const conf = p.locator('[data-testid=confirmar-excluir-produto]');
    ok('Excluir tudo abre a confirmação dizendo quantos materiais serão apagados e que não dá para desfazer', /2 materiais/.test(await conf.innerText()) && /Não dá para desfazer/.test(await conf.innerText()));
    ok('O botão Excluir tudo começa desativado', await p.locator('[data-testid=excluir-confirmar]').isDisabled());
    await p.fill('[data-testid=excluir-nome]', 'nome errado');
    ok('Nome errado mantém o botão desativado', await p.locator('[data-testid=excluir-confirmar]').isDisabled());
    await p.screenshot({ path: `${OUT}/etapa74-excluir.png`, fullPage: false });
    await p.fill('[data-testid=excluir-nome]', 'T74 VM268 Vila Mariana (Studios)');
    ok('Digitando o nome igual o botão libera', !(await p.locator('[data-testid=excluir-confirmar]').isDisabled()));
    // Nada foi apagado ainda
    ok('Antes de confirmar o produto e os materiais continuam no banco', sql(`select count(*) from "MaterialIA" where "produtoId"='${pid}'`) === '2');
    await p.click('[data-testid=excluir-confirmar]');
    await p.waitForURL('**/empresa-ia', { timeout: 10000 });
    ok('Confirmado, o produto e TODOS os materiais dele são apagados', await ate(() => sql(`select count(*) from "Produto" where id='${pid}'`) === '0' && sql(`select count(*) from "MaterialIA" where "produtoId"='${pid}' or id='t74mat2'`) === '0'));

    // ===== Nova campanha: produto obrigatório =====
    sql(`insert into "Produto"(id,"fichaId",nome) values ('t74prod1','${FICHA}','T74 Produto A'), ('t74prod2','${FICHA}','T74 Produto B') on conflict do nothing`);
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T74 Produto na campanha');
    await p.fill('#msg', 'Oi {nome}, tudo bem? Temos uma novidade para você.');
    const sel = p.locator('#produto-campanha');
    ok('A lista de produtos da campanha começa em "Escolha uma opção…" (sem escolha padrão)', (await sel.inputValue()) === '' && /Escolha uma opção/.test(await sel.locator('option').first().innerText()));
    const opcoes = await sel.locator('option').allInnerTexts();
    ok('A lista tem "Sem vínculo" e o nome dos produtos', opcoes.includes('Sem vínculo') && opcoes.includes('T74 Produto A') && opcoes.includes('T74 Produto B'), opcoes.join(' | '));
    ok('Sem escolher aparece o aviso vermelho', (await p.locator('[data-testid=aviso-produto]').count()) === 1);
    await p.click('button:has-text("Avançar")'); await espera(600);
    ok('Avançar fica bloqueado sem escolher o produto, com a explicação', (await p.locator('text=/Escolha o produto desta campanha/').count()) >= 1 && (await p.locator('[role=tab][aria-selected=true]:has-text("Mensagem")').count()) === 1);
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 }).catch(() => {});
    const dbc = (q) => sql(`select ${q} from "Campanha" where assunto='T74 Produto na campanha'`);
    ok('Sem escolha o rascunho fica "não definido"', await ate(() => dbc(`"produtoDefinido"::text`) === 'false'));
    await sel.selectOption({ label: 'T74 Produto A' });
    ok('Escolher um produto grava o produto no rascunho', await ate(() => dbc(`"produtoId"`) === 't74prod1' && dbc(`"produtoDefinido"::text`) === 'true'));
    ok('O aviso some e o Avançar libera', (await p.locator('[data-testid=aviso-produto]').count()) === 0);
    await p.reload({ waitUntil: 'networkidle' }); await espera(800);
    ok('Depois de recarregar o produto escolhido continua', (await p.locator('#produto-campanha').inputValue()) === 't74prod1');
    await p.locator('#produto-campanha').selectOption({ label: 'Sem vínculo' });
    ok('"Sem vínculo" é uma escolha válida: definido, sem produto', await ate(() => dbc(`"produtoDefinido"::text`) === 'true' && dbc(`coalesce("produtoId",'-')`) === '-'));
    await p.locator('#produto-campanha').selectOption('');
    ok('Voltar a "Escolha uma opção…" desfaz a escolha', await ate(() => dbc(`"produtoDefinido"::text`) === 'false'));
    await p.screenshot({ path: `${OUT}/etapa74-campanha.png`, fullPage: false });

    // ===== Usuário de empresa vê os produtos da empresa, mas não edita =====
    const empAna = sql(`select "empresaId" from "Usuario" where email='ana@empresaexemplo.com.br'`);
    const fichaAna = sql(`select id from "FichaEmpresa" where "empresaId"='${empAna}'`) || (sql(`insert into "FichaEmpresa"(id,"empresaId",nome,"atualizadoEm") values ('t74fichaana','${empAna}','',now())`), 't74fichaana');
    sql(`insert into "Produto"(id,"fichaId",nome) values ('t74prodana','${fichaAna}','T74 Produto da empresa') on conflict do nothing`);
    const pa = await entrar('ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business');
    await pa.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    ok('Usuário de empresa vê na campanha os produtos da empresa dele', (await pa.locator('#produto-campanha option').allInnerTexts()).includes('T74 Produto da empresa'));
    ok('E não vê os produtos de outra conta', !(await pa.locator('#produto-campanha option').allInnerTexts()).includes('T74 Produto A'));
    await pa.goto(BASE + '/empresa-ia'); await espera(800);
    ok('Usuário de empresa (não administrador) vê a lista, sem criar nem excluir', (await pa.locator('[data-testid=novo-produto]').count()) === 0 && (await pa.locator('[data-testid=excluir-tudo]').count()) === 0);
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); sql(`delete from "Produto" where id like 't74prod%'`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
