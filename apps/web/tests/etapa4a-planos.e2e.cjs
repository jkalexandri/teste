// Teste de ponta a ponta da etapa 4a (planos do Super Admin, botão Planos e popup no login).
// Requer: app em http://localhost:3005 e Postgres local com seed. Uso: node apps/web/tests/etapa4a-planos.e2e.cjs <pasta-prints>
// Atenção: grava preços FICTÍCIOS no banco de teste.
const { escolherPlano, painelDoPlano } = require('./_popup-planos.cjs');
const { chromium } = require('playwright');
const { clicarMenu, contaNoMenu } = require('./_menu.cjs');
const { editarPlano, selecionarPlano } = require('./_planos-admin.cjs');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
// Estado inicial: planos ocultos e sem preço; pagamento sem configuração.
sql("update \"Plano\" set visivel=false, \"precoAtual\"=null, \"precoAntigo\"=null, selo='', frase='', condicoes='', \"ofertaTexto\"='', recursos='{}', destaque=(slug='padrao')");
sql("update \"ConfigVenda\" set \"chavePix\"='', \"nomeRecebedor\"='', \"cidadeRecebedor\"='', \"contatoPersonalizado\"=''");
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2];
(async () => {
  // Catálogo de partida (como no seed): tudo oculto e sem preço, Padrão em destaque
  sql(`update "Plano" set visivel=false, destaque=(nome='Padrão') where categoria in ('INDIVIDUAL','BUSINESS'); update "Plano" set "precoAtual"=null, "precoAntigo"=null where nome in ('Free','Individual','Básico','Padrão') and categoria in ('INDIVIDUAL','BUSINESS')`);
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await p.click('text=Entrar como Super Admin'); await p.waitForURL('**/dashboard');
  ok('Menu do Super Admin tem Planos e Pagamento', (await contaNoMenu(p, 'Planos')) > 0 && (await contaNoMenu(p, 'Pagamento')) > 0);
  await clicarMenu(p, 'Planos'); await p.waitForURL('**/planos');
  // Soma das linhas de todas as abas de categoria = todos os planos cadastrados
  let totalLinhas = 0;
  for (const cat of ['INDIVIDUAL', 'BUSINESS', 'REDES', 'REDES_DISPAROS', 'SDR']) { await p.click(`[data-testid=grupo-${cat}]`); totalLinhas += await p.locator('[data-testid=menu-plano]').count(); }
  ok('Tela Planos lista todos os planos cadastrados (nas abas)', totalLinhas === Number(sql('select count(*) from "Plano"')));
  await selecionarPlano(p, 'Padrão');
  ok('Padrão começa em destaque', (await p.locator('[data-plano="Padrão"]').innerText()).includes('Em destaque'));
  // tentar exibir sem preço
  await selecionarPlano(p, 'Básico'); await p.click('[data-plano="Básico"] >> text=Oculto'); await p.waitForTimeout(800);
  ok('Plano sem preço aparece como Em breve', (await p.locator('text=aparece como “Em breve”').count()) >= 1);
  await p.click('[data-plano="Básico"] >> text=Aparece'); await p.waitForTimeout(800);

  const editar = async (nome, campos) => {
    await editarPlano(p, nome);
    for (const [k, v] of Object.entries(campos)) await p.fill(`#f-${k}`, v);
    await p.click('form[role=dialog] button[type=submit]'); await p.waitForTimeout(1000);
  };
  await editar('Free', { frase: 'Teste grátis para conhecer a ferramenta.', recursos: '1 usuário\n7 dias ou 20 disparos' });
  await editar('Individual', { precoAntigo: '49,90', precoAtual: '29,90', selo: '40% de desconto', frase: 'Para quem trabalha sozinho.', condicoes: 'Cobrança mensal. Cancele quando quiser.', recursos: '1 usuário\nAntibloqueio\nIA' });
  await editar('Padrão', { precoAntigo: '299,90', precoAtual: '199,90', selo: 'Mais vendido', frase: 'Para equipes de vendas.', condicoes: 'Cobrança mensal.', ofertaTexto: 'Oferta de lançamento: 1º mês com 30% off', recursos: '10 usuários\nAntibloqueio\nIA qualifica leads' });
  await editar('Básico', { precoAtual: '99,90', frase: 'Para pequenas equipes.', recursos: '3 usuários' });
  for (const n of ['Free', 'Individual', 'Básico', 'Padrão']) { await selecionarPlano(p, n); await p.click(`[data-plano="${n}"] >> text=Oculto`); await p.waitForTimeout(700); }
  // O editor mostra o painel "Como o cliente vê" do plano selecionado (a prévia em abas com os cards foi trocada por ele)
  await selecionarPlano(p, 'Padrão');
  const vivo = await p.locator('[data-testid=painel-plano-vivo]').innerText();
  ok('Painel "Como o cliente vê" mostra o plano selecionado (Padrão, preço e recursos)', vivo.includes('Padrão') && vivo.includes('199,90') && vivo.includes('10 usuários'), vivo.replace(/\n/g, ' ').slice(0, 120));
  await p.screenshot({ path: OUT + '/admin-planos.png', fullPage: true });
  // pagamento
  await clicarMenu(p, 'Pagamento'); await p.waitForURL('**/pagamento');
  await p.fill('#chavePix', 'teste@exemplo.com'); await p.click('button:has-text("Salvar")'); await p.waitForTimeout(800);
  ok('PIX exige nome e cidade', (await p.locator('text=informe também o nome do recebedor').count()) === 1);
  await p.fill('#nomeRecebedor', 'FILAPRO TESTE'); await p.fill('#cidadeRecebedor', 'SAO PAULO'); await p.fill('#contatoPersonalizado', '(11) 99999-0000');
  await p.click('button:has-text("Salvar")'); await p.waitForSelector('text=Configurações de pagamento salvas', { timeout: 8000 }).catch(() => undefined);
  ok('Pagamento salvo', (await p.locator('text=Configurações de pagamento salvas').count()) >= 1);
  await c.close();

  // login público: botão Planos + popup
  const c2 = await b.newContext({ viewport: { width: 1389, height: 578 }, deviceScaleFactor: 1.38 }); const q = await c2.newPage();
  await q.goto(BASE + '/login', { waitUntil: 'networkidle' }); await q.waitForTimeout(1500);
  ok('Login sem botão de tema (decisão #395)', (await q.locator('[aria-label="Usar tema escuro"], [aria-label="Usar tema claro"]').count()) === 0);
  await q.screenshot({ path: OUT + '/login-botao-planos.png' });
  await q.click('button:has-text("Planos")'); await q.waitForTimeout(1200);
  // Abas Individual | Empresarial (decisão #113): 2 planos em cada
  await q.waitForSelector('[aria-label="Planos"] [data-testid=aba-categoria-INDIVIDUAL]', { timeout: 20000 }); await q.click('[data-testid=aba-categoria-INDIVIDUAL]'); await q.waitForSelector('[aria-label="Planos"] article', { timeout: 20000 }); await q.waitForTimeout(400);
  const nInd = await q.locator('[aria-label="Planos"] article').count();
  await q.click('[data-testid=aba-categoria-BUSINESS]'); await q.waitForTimeout(300);
  const nEmp = await q.locator('[aria-label="Planos"] article').count();
  ok('Popup mostra os 4 planos visíveis (2 Individual + 2 Empresarial)', nInd === 2 && nEmp === 2, `${nInd}+${nEmp}`);
  await q.setViewportSize({ width: 1440, height: 900 }); await q.waitForTimeout(500);
  await q.screenshot({ path: OUT + '/popup-planos.png' });
  await escolherPlano(q, 'Padrão'); await q.waitForTimeout(500);
  ok('Escolher plano abre a compra', (await q.locator('#ck-nome').count()) === 1);
  await q.keyboard.press('Escape'); await q.waitForTimeout(300);
  ok('Esc fecha o popup', await q.locator('[aria-label="Planos"]').count() === 0);
  await c2.close();
  console.log(res.join('\n')); await b.close();
})();
