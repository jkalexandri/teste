// Conversas IA no celular, estilo WhatsApp: seleção por toque longo, fixar (até 5), favoritar, não lida,
// tirar da lista (histórico fica; volta se o lead escrever), menu ⋮ e menu de baixo na lista.
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa109-conversas-whatsapp.e2e.cjs
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const limpar = () => { sql(`delete from "Lead" where id like 't109-%'`); };
(async () => {
  limpar();
  for (let i = 1; i <= 7; i++) {
    sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","ultimaMensagemEm","naoLidas","atualizadoEm") values ('t109-${i}','T109${i}','Contato ${i}','551199${i}0000${i}','${U}',9${i},now() - interval '${i} hours',${i === 1 ? 2 : 0},now())`);
    sql(`insert into "Mensagem"(id,"leadId",autor,texto,"criadoEm",entrega,voz,tipo) values ('t109-${i}-m','t109-${i}','${i === 2 ? 'USUARIO' : 'LEAD'}','Mensagem ${i}', now() - interval '${i} hours', ${i === 2 ? 3 : 0}, false, 'texto')`);
  }
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 780 } })).newPage();
    await p.goto(BASE + '/login'); await p.fill('input[type=email]', 'usuario@disparopro.com.br'); await p.fill('input[type=password]', 'User@12345678');
    await p.click('button[type=submit]:has-text("Entrar")'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    const abrir = async () => { await p.goto(BASE + '/conversas'); await p.waitForSelector('[data-testid=conversa-linha]'); await p.evaluate(() => document.querySelector('[data-testid=popup-sem-conexao]')?.remove()); };
    const linha = (id) => p.locator(`[data-testid=conversa-linha][data-lead=${id}]`);
    const segurar = async (id) => { await linha(id).click({ delay: 700 }); await p.waitForTimeout(250); };
    await abrir();
    ok('Menu de baixo aparece na lista', await p.locator('[data-testid=barra-inferior]').isVisible());
    ok('Botões: Todas, Não lidas e Favoritas', (await p.locator('[data-testid=botoes-ver] button').allInnerTexts()).join('|').replace(/\s+/g, ' ').startsWith('Todas|Não lidas'));
    ok('Última mensagem minha mostra o check de entrega (sem "Você:")', (await linha('t109-2').locator('[data-testid=previa-marcas]').count()) === 1 && !/Você/.test(await linha('t109-2').innerText()));
    // Seleção por toque longo
    await segurar('t109-3');
    ok('Toque longo seleciona e mostra a barra de ações', (await p.locator('[data-testid=barra-selecao]').isVisible()) && (await p.locator('[data-testid=qtd-selecionadas]').innerText()) === '1');
    await linha('t109-4').click();
    ok('Depois de selecionar, tocar em outra marca também', (await p.locator('[data-testid=qtd-selecionadas]').innerText()) === '2');
    await p.mouse.click(180, 100); await p.waitForTimeout(250);
    ok('Tocar fora desfaz a seleção', (await p.locator('[data-testid=barra-selecao]').count()) === 0);
    // Fixar
    await segurar('t109-4'); await p.click('[data-testid=sel-fixar]'); await p.waitForTimeout(1500);
    ok('Fixar põe a conversa no topo', (await p.locator('[data-testid=conversa-linha]').first().getAttribute('data-lead')) === 't109-4' && sql(`select count(*) from "Lead" where id='t109-4' and "fixadaEm" is not null`) === '1');
    // Favoritar e filtro Favoritas
    await segurar('t109-5'); await p.click('[data-testid=sel-favoritar]'); await p.waitForTimeout(1500);
    ok('Favoritar marca a estrela', (await linha('t109-5').locator('[data-testid=marca-favorita]').count()) === 1);
    await p.click('[data-testid=botao-favoritas]'); await p.waitForURL(/ver=favoritas/); await p.waitForTimeout(800);
    ok('Botão Favoritas mostra só as favoritas', (await p.locator('[data-testid=conversa-linha]').count()) === 1);
    await p.click('[data-testid=botao-todos]'); await p.waitForFunction(() => !/ver=/.test(location.search)); await p.waitForTimeout(800);
    // Marcar como não lida / lida
    await segurar('t109-6'); await p.click('[data-testid=sel-lida]'); await p.waitForTimeout(1500);
    ok('Marcar como não lida acende a bolinha', (await linha('t109-6').locator('[data-testid=nao-lidas]').count()) === 1);
    await segurar('t109-6'); await p.click('[data-testid=sel-lida]'); await p.waitForTimeout(1500);
    ok('Marcar como lida apaga a bolinha', (await linha('t109-6').locator('[data-testid=nao-lidas]').count()) === 0);
    // Limite de 5 fixadas
    await segurar('t109-1'); for (const i of [2, 3, 5, 6, 7]) await linha(`t109-${i}`).click();
    await p.click('[data-testid=sel-fixar]'); await p.waitForTimeout(1500);
    ok('Passar de 5 fixadas é recusado com aviso', /até 5/.test(await p.locator('body').innerText()) && Number(sql(`select count(*) from "Lead" where "usuarioId"='${U}' and "fixadaEm" is not null`)) === 1);
    await abrir();
    // Tirar da lista (o histórico fica)
    await segurar('t109-7'); await p.click('[data-testid=sel-excluir]'); await p.waitForTimeout(300);
    ok('Tirar da lista pede confirmação', await p.locator('[data-testid=confirmar-ocultar]').isVisible());
    await p.click('[data-testid=confirmar-ocultar-sim]'); await p.waitForTimeout(1800);
    ok('A conversa sai da lista, mas o lead e as mensagens continuam no banco', (await linha('t109-7').count()) === 0 && sql(`select count(*) from "Lead" where id='t109-7'`) === '1' && sql(`select count(*) from "Mensagem" where "leadId"='t109-7'`) === '1');
    await p.click('[data-testid=abrir-menu-conversas]'); await p.click('[data-testid=menu-ocultas]'); await p.waitForURL(/ver=ocultas/); await p.waitForTimeout(1200);
    ok('Menu ⋮ → Ocultas mostra a conversa tirada da lista', (await p.locator('[data-testid=conversa-linha]').count()) === 1 && (await linha('t109-7').count()) === 1);
    sql(`update "Lead" set "ultimaMensagemEm"=now() where id='t109-7'`);
    await abrir();
    ok('Se o lead escrever depois, a conversa volta sozinha para a lista', (await linha('t109-7').count()) === 1);
    ok('Menu ⋮ tem Filtros, Sem resposta, Selecionar todas e Menu do sistema', await (async () => { await p.click('[data-testid=abrir-menu-conversas]'); const t = await p.locator('[data-testid=menu-conversas]').innerText(); return /Filtros/.test(t) && /Sem resposta/.test(t) && /Selecionar todas/.test(t) && /Menu do sistema/.test(t); })());
    ok('Sem rolagem lateral', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await p.keyboard.press('Escape'); await p.mouse.click(40, 300);
    await linha('t109-1').click(); await p.waitForURL(/lead=t109-1/); await p.waitForTimeout(800);
    ok('Dentro da conversa o menu de baixo some', (await p.locator('[data-testid=barra-inferior]').count()) === 0);
  } catch (e) { ok('Erro inesperado (' + String(e).split('\n')[0] + ')', false); }
  finally { await b.close(); limpar(); }
  console.log(res.join('\n'));
  console.log(`\n${res.filter((r) => r.startsWith('PASSOU')).length} passaram, ${res.filter((r) => r.startsWith('FALHOU')).length} falharam`);
})();
