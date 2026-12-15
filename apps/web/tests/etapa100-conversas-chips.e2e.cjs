// Conversas IA separadas por chip (decisão #282).
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa100-conversas-chips.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const principalAntes = sql(`select count(*) from "WhatsappSessao" where id='${U}'`);
const limpar = () => {
  sql(`delete from "Lead" where id like 't100-%'`); sql(`delete from "WhatsappSessao" where id like 't100-%'`);
  if (principalAntes === '0') sql(`delete from "WhatsappSessao" where id='${U}'`);
};
const lead = (id, nome, tel, sessao, nl, min) => {
  const ses = sessao ? `'${sessao}'` : 'null';
  sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","ultimaMensagemEm","naoLidas","sessaoId","atualizadoEm") values ('${id}','${id.toUpperCase()}','${nome}','${tel}','${U}','U',now() - ${min} * interval '1 minute',${nl},${ses},now())`);
  sql(`insert into "Mensagem"(id,"leadId",autor,texto,"sessaoId") values ('${id}-m','${id}','LEAD','Mensagem de ${nome}',${ses})`);
};
(async () => {
  limpar();
  const antes = principalAntes === '1' ? sql(`select coalesce(numero,'')||'|'||apelido from "WhatsappSessao" where id='${U}'`) : null;
  if (principalAntes === '0') sql(`insert into "WhatsappSessao"(id,"usuarioId",numero,apelido,status,"atualizadoEm") values ('${U}','${U}','5511932849999','','CONECTADO',now())`);
  else sql(`update "WhatsappSessao" set numero='5511932849999', apelido='' where id='${U}'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
    const entrar = async () => { await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual'); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 }); };
    await entrar();

    // Um só WhatsApp: sem abas
    lead('t100-a', 'Ana Chip Um', '5511911110001', null, 2, 5);
    await p.goto(BASE + '/conversas'); await p.waitForSelector('text=Ana Chip Um');
    ok('Com um só WhatsApp não aparecem os botões de chip', (await p.locator('[data-testid^=botao-chip-]').count()) === 0);

    // Dois WhatsApps
    sql(`insert into "WhatsappSessao"(id,"usuarioId",numero,apelido,status,"atualizadoEm",ordem) values ('t100-seg','${U}','5511971550412','Vendas','CONECTADO',now(),1)`);
    lead('t100-b', 'Bruno Chip Dois', '5511911110002', 't100-seg', 3, 3);
    lead('t100-c', 'Carla Chip Dois', '5511911110003', 't100-seg', 0, 2);
    lead('t100-d', 'Davi Chip Um', '5511911110004', U, 1, 1);
    lead('t100-e', 'Maria Aparecida de Albuquerque Nogueira Figueiredo', '5511911110005', 't100-seg', 12, 0);
    sql(`update "Mensagem" set texto='Boa tarde, gostaria de saber mais detalhes sobre o empreendimento, valores e condições de pagamento' where id='t100-e-m'`);
    sql(`update "Lead" set qualificacao='QUENTE' where id='t100-e'`);
    // PC (decisão #434): os WhatsApps são botões no topo da lista (Todas / Não lidas / Favoritas / um por WhatsApp), com as não lidas de cada um
    await p.goto(BASE + '/conversas'); await p.locator('[data-testid=topo-lista] [data-testid^=botao-chip-]').first().waitFor();
    const abas = (await p.locator('[data-testid=topo-lista] [data-testid=botoes-ver]').innerText()).replace(/\s+/g, ' ');
    ok('Aparecem os botões: Principal (3) e WhatsApp 2 (15)', /Principal\s*3\b/.test(abas) && /WhatsApp 2\s*15\b/.test(abas), abas);
    ok('Em "Todos" as 5 conversas aparecem, cada uma com a etiqueta do chip', (await p.locator('[data-testid=lista-conversas] li').count()) === 5 && (await p.locator('[data-testid=etiqueta-chip]').count()) === 5);
    const contB = await p.locator('[data-testid=botao-chip-t100-seg] >> visible=true').innerText();
    // O número de não lidas fica num <span> colado ao nome (o espaço é só visual)
    const numB = await p.locator('[data-testid=botao-chip-t100-seg] >> visible=true').locator('span.ml-1').innerText();
    ok('O botão do chip 2 mostra o nome e as 15 não lidas', /WhatsApp 2/.test(contB) && numB === '15', contB.replace(/\n/g, ' | '));
    await p.screenshot({ path: `${OUT}/conversas-chips-todos.png` });

    // Filtra pelo chip 2
    await p.locator('[data-testid=botao-chip-t100-seg] >> visible=true').click(); await p.waitForURL(/chip=t100-seg/);
    await p.waitForSelector('text=Bruno Chip Dois');
    const nomes = await p.locator('[data-testid=lista-conversas]').innerText();
    ok('Aba do chip 2: só Bruno e Carla', /Bruno/.test(nomes) && /Carla/.test(nomes) && !/Ana Chip/.test(nomes) && !/Davi/.test(nomes));
    ok('Dentro de uma aba de chip a etiqueta some (já está filtrado)', (await p.locator('[data-testid=etiqueta-chip]').count()) === 0);
    await p.locator('text=Bruno Chip Dois').first().click(); await p.waitForSelector('[data-testid=faixa-chip]');
    const faixa = await p.locator('[data-testid=faixa-chip]').innerText();
    ok('A conversa aberta mostra a faixa "Conversando pelo WhatsApp 2" com o número', /Conversando pelo WhatsApp 2/.test(faixa) && /9\.7155-0412/.test(faixa), faixa);
    await p.screenshot({ path: `${OUT}/conversas-chips-chip2.png` });

    // Chip principal: pega as conversas sem número gravado (antigas) e as do principal
    await p.locator('[data-testid=topo-lista] [data-testid^=botao-chip-]').first().click(); await p.waitForURL((u) => !/chip=t100-seg/.test(u.search) && /chip=/.test(u.search));
    await p.waitForSelector('text=Ana Chip Um');
    const n1 = await p.locator('[data-testid=lista-conversas]').innerText();
    ok('Aba do principal: Ana (sem número gravado) e Davi; nenhuma do chip 2', /Ana Chip/.test(n1) && /Davi/.test(n1) && !/Bruno/.test(n1) && !/Carla/.test(n1));

    // Computador (decisão #434): botões Todas / Não lidas / Favoritas / WhatsApps no topo da lista; "Sem resposta" fica no menu ⋮
    await p.goto(BASE + '/conversas'); await p.waitForSelector('[data-testid=lista-conversas]');
    ok('Computador: botões Todas, Não lidas, Favoritas e os 2 WhatsApps à mostra, "Todas" selecionado', (await p.locator('[data-testid=topo-lista] [data-testid=botoes-ver] button:visible').count()) === 5 && (await p.locator('[data-testid=botao-todos]:visible').getAttribute('aria-selected')) === 'true');
    sql(`insert into "Mensagem"(id,"leadId",autor,texto,"criadoEm") values ('t100-a-ia','t100-a','IA','Respondi', now() + interval '1 minute')`);
    const totalPc = await p.locator('[data-testid=lista-conversas] li').count();
    await p.click('[data-testid=abrir-menu-pc]'); await p.click('[data-testid=menu-pc-semresposta]'); await p.waitForURL(/ver=semresposta/); await p.waitForTimeout(700);
    const listaSem = await p.locator('[data-testid=lista-conversas]').innerText();
    ok('Computador: "Sem resposta" mostra só as conversas cuja última mensagem é do lead (Ana, que a IA respondeu, some)', !/Ana Chip/.test(listaSem) && /Davi/.test(listaSem) && (await p.locator('[data-testid=lista-conversas] li').count()) === totalPc - 1, `${(await p.locator('[data-testid=lista-conversas] li').count())} de ${totalPc}`);
    await p.click('[data-testid=botao-naolidos]:visible'); await p.waitForURL(/ver=naolidos/); await p.waitForTimeout(700);
    ok('Computador: "Não lidos" mostra só as com mensagens não lidas', (await p.locator('[data-testid=lista-conversas] li').count()) === (await p.locator('[data-testid=lista-conversas] li [data-testid=nao-lidas]').count()) && (await p.locator('[data-testid=lista-conversas] li').count()) > 0);
    await p.click('[data-testid=botao-todos]:visible'); await p.waitForFunction(() => !/ver=/.test(location.search)); await p.waitForTimeout(700);
    ok('Computador: "Todos" mostra todas de novo', (await p.locator('[data-testid=lista-conversas] li').count()) === totalPc);
    sql(`delete from "Mensagem" where id='t100-a-ia'`);

    // Celular (390 px), estilo WhatsApp (decisão #285)
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(BASE + '/conversas'); await p.waitForSelector('[data-testid=lista-conversas]');
    ok('Celular: o menu de baixo aparece na lista de conversas, como nas outras telas', await p.locator('[data-testid=barra-inferior]').isVisible());
    ok('Celular: a fileira do menu (Dashboard, Campanhas…) fica escondida em Conversas IA', !(await p.locator('text=Campanhas').first().isVisible()));
    ok('Celular: as abas de chip e os filtros ficam escondidos (painel fechado)', !(await p.locator('[data-testid=painel-filtros]').isVisible()));
    ok('Celular: a lista de conversas aparece logo abaixo da barra de título', (await p.locator('[data-testid=lista-conversas] li').first().boundingBox()).y < 260, String(Math.round((await p.locator('[data-testid=lista-conversas] li').first().boundingBox()).y)));
    // Texto longo corta com "…" e a bola de não lidas usa a cor do chip
    const longo = p.locator('[data-testid=lista-conversas] li:has-text("Maria Aparecida")');
    const sobra = await longo.evaluate((li) => { const w = window.innerWidth; return [...li.querySelectorAll('b,p,span,img')].some((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.right > w + 1; }) || document.documentElement.scrollWidth > w; });
    const horaVisivel = await longo.locator('span.whitespace-nowrap').first().evaluate((e) => e.getBoundingClientRect().right <= window.innerWidth);
    ok('Celular: nome e mensagem longos cortam com "…", sem passar do limite da linha', !sobra && horaVisivel && (await longo.evaluate((li) => getComputedStyle(li.querySelector('b')).textOverflow)) === 'ellipsis');
    const corBola = await longo.locator('[data-testid=nao-lidas]').evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderRadius, e.getBoundingClientRect().width, e.getBoundingClientRect().height].join('|'); });
    ok('Celular: a bola de não lidas está na cor do chip 2 (roxo) e é redonda', /^rgb\(122, 77, 232\)\|/.test(corBola) && Number(corBola.split('|')[2]) >= 20, corBola);
    await p.screenshot({ path: `${OUT}/cel-lista.png` });
    ok('Celular: a barra de título tem só o nome da plataforma e o menu ⋮ (sem lupa e sem "Sair")', (await p.locator('header >> text=Sair').isVisible()) === false && (await p.locator('[data-testid=abrir-busca]').count()) === 0 && (await p.locator('[data-testid=abrir-menu-conversas]').isVisible()));
    // Pesquisa direto na tela + botões Todos / Não lidos (v1.127.0)
    ok('Celular: a barra "Pesquisar..." está direto na tela, com os botões Todos e Não lidos', (await p.locator('[data-testid=pesquisa-celular]').isVisible()) && (await p.locator('[data-testid=pesquisa-celular]').getAttribute('placeholder')) === 'Pesquisar...' && (await p.locator('[data-testid=botao-todos]:visible').isVisible()) && (await p.locator('[data-testid=botao-naolidos]:visible').isVisible()));
    ok('Celular: "Todos" já vem selecionado e mostra todas as conversas', (await p.locator('[data-testid=botao-todos]:visible').getAttribute('aria-selected')) === 'true' && (await p.locator('[data-testid=botao-naolidos]:visible').getAttribute('aria-selected')) === 'false');
    const totalTodos = await p.locator('[data-testid=lista-conversas] li').count();
    await p.click('[data-testid=botao-naolidos]:visible'); await p.waitForURL(/ver=naolidos/); await p.waitForTimeout(600);
    const naoLidas = await p.locator('[data-testid=lista-conversas] li').count();
    ok('Celular: "Não lidos" mostra só as conversas com mensagens não lidas', naoLidas > 0 && naoLidas < totalTodos && (await p.locator('[data-testid=lista-conversas] li [data-testid=nao-lidas]').count()) === naoLidas && (await p.locator('[data-testid=botao-naolidos]:visible').getAttribute('aria-selected')) === 'true', `${naoLidas} de ${totalTodos}`);
    await p.screenshot({ path: `${OUT}/cel-nao-lidos.png` });
    await p.click('[data-testid=botao-todos]:visible'); await p.waitForFunction(() => !/ver=/.test(location.search)); await p.waitForTimeout(600);
    ok('Celular: voltar em "Todos" mostra todas de novo', (await p.locator('[data-testid=lista-conversas] li').count()) === totalTodos);
    await p.fill('[data-testid=pesquisa-celular]', 'Carla'); await p.press('[data-testid=pesquisa-celular]', 'Enter'); await p.waitForURL(/q=Carla/); await p.waitForTimeout(600);
    ok('Celular: pesquisar pelo nome filtra a lista', (await p.locator('[data-testid=lista-conversas] li').count()) === 1 && /Carla/.test(await p.locator('[data-testid=lista-conversas]').innerText()));
    await p.goto(BASE + '/conversas'); await p.waitForSelector('[data-testid=lista-conversas]');
    ok('Celular: cada conversa tem a bolinha colorida do chip no avatar (sem a etiqueta de texto)', (await p.locator('[data-testid=etiqueta-chip]').first().isVisible()) === false);
    await p.click('[data-testid=abrir-menu-conversas]'); await p.click('[data-testid=abrir-filtros]');
    ok('Celular: o menu ⋮ → Filtros abre o painel só com os filtros (os WhatsApps ficam nos botões da lista)', (await p.locator('[data-testid=abas-chips] >> visible=true').count()) === 0 && (await p.locator('[data-testid=aplicar-filtros]').isVisible()) && (await p.locator('#conv-texto').count()) === 0);
    await p.screenshot({ path: `${OUT}/cel-filtros.png` });
    await p.click('[data-testid=aplicar-filtros]'); await p.waitForTimeout(500); await p.locator('[data-testid=botao-chip-t100-seg] >> visible=true').click(); await p.waitForURL(/chip=t100-seg/); await p.waitForTimeout(600);
    ok('Celular: tocar no botão do WhatsApp filtra a lista', !(await p.locator('[data-testid=painel-filtros]').isVisible()) && (await p.locator('[data-testid=lista-conversas] li').count()) === 3);
    await p.goto(BASE + '/conversas?lead=t100-b'); await p.waitForSelector('[data-testid=conversa]');
    ok('Celular: dentro da conversa o menu de baixo some (a caixa de escrever ocupa o lugar)', !(await p.locator('[data-testid=barra-inferior]').isVisible()));
    ok('Celular: com a conversa aberta, temperatura/status/assumir ficam no menu ⋮ (fechado)', !(await p.locator('[data-testid=opcoes-conversa]').isVisible()));
    ok('Celular: o cabeçalho mostra "pelo WhatsApp 2" com o número', /pelo WhatsApp 2/.test(await p.locator('[data-testid=sub-celular]').innerText()) && /9\.7155-0412/.test(await p.locator('[data-testid=sub-celular]').innerText()));
    ok('Celular: a barra de título some junto com a lupa e a engrenagem na conversa', !(await p.locator('[data-testid=abrir-menu-conversas]').count()));
    const area = await p.locator('[data-testid=conversa] .overflow-y-auto').first().boundingBox();
    ok('Celular: a área das mensagens tem bastante espaço (mín. 300 px)', area && area.height >= 300, String(area && Math.round(area.height)));
    ok('Celular: a caixa de escrever fica numa linha só (arquivos atrás do clipe)', !(await p.locator('#conv-arquivo').isVisible()) && (await p.locator('#conv-texto').isVisible()));
    await p.screenshot({ path: `${OUT}/cel-conversa.png` });
    await p.click('[data-testid=menu-conversa]');
    ok('Celular: o ⋮ mostra temperatura, status e Assumir conversa', await p.locator('[data-testid=opcoes-conversa]').isVisible() && await p.locator('text=Assumir conversa').isVisible());
    await p.click('[data-testid=abrir-anexos]');
    ok('Celular: o clipe abre a folha de anexos', await p.locator('[data-testid=folha-anexos]').isVisible());
    await p.mouse.click(180, 60); await p.waitForTimeout(300);
    await p.screenshot({ path: `${OUT}/cel-conversa-menus.png` });
    // Dentro da conversa o topo do app some (estilo WhatsApp, decisão #373): volta para a lista e toca no nome da plataforma
    await p.click('[aria-label=Voltar] >> visible=true'); await p.waitForFunction(() => !/lead=/.test(location.search)); await p.waitForTimeout(400);
    await p.click('[data-testid=menu-celular]');
    ok('Celular: tocar no nome da plataforma mostra o menu para sair da tela', await p.locator('.no-scrollbar a:has-text("Campanhas")').first().isVisible());
    await p.setViewportSize({ width: 1300, height: 900 });
    await p.goto(BASE + '/conversas');
    ok('Computador: topo da lista à mostra (título, ⋮ e pesquisa) e sem o botão de menu do celular', (await p.locator('[data-testid=topo-lista]').isVisible()) && (await p.locator('[data-testid=pesquisa-pc]').isVisible()) && !(await p.locator('[data-testid=abrir-menu-conversas]').isVisible())); // no PC o nome da plataforma é só a marca; o ⋮ do celular não aparece

    // Volta para Todos; chip inválido na URL = Todos
    await p.goto(BASE + '/conversas?chip=inexistente'); await p.waitForSelector('text=Bruno Chip Dois');
    ok('Chip inválido na URL mostra Todos', (await p.locator('[data-testid=lista-conversas] li').count()) === 5);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    if (antes !== null) { const [n, a] = antes.split('|'); sql(`update "WhatsappSessao" set numero=${n ? `'${n}'` : 'null'}, apelido='${a}' where id='${U}'`); }
    limpar(); await b.close();
  }
  console.log(res.join('\n'));
})();
