// Teste de ponta a ponta da decisão #183 (Etapa 1): categorias do popup Planos (Individual, Business, Redes Sociais, Redes Sociais + Envios),
// campo "Categoria" no cadastro, regras por tipo de conta e nome "Business". Usa planos próprios (T40*) apagados no fim.
// Uso: node apps/web/tests/etapa40-categorias-planos.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { editarPlano, selecionarPlano } = require('./_planos-admin.cjs');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const antes = sql(`select coalesce(json_agg(json_build_object('id',id,'visivel',visivel,'destaque',destaque,'categoria',categoria)),'[]') from "Plano"`);
  sql(`delete from "Plano" where nome like 'T40%'`);
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('dialog', (d) => d.accept());
  try {
    ok('Planos já existentes migraram: Free/Individual em Individual e Empresariais em Business',
      sql(`select count(*) from "Plano" where ((modulo='EMPRESARIAL' and categoria<>'BUSINESS') or (modulo='INDIVIDUAL' and categoria<>'INDIVIDUAL')) and categoria<>'SDR' and nome not like 'T40%' and slug not like 'redes-%'`) === '0');
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/planos'); await espera(800);

    // Novo plano em Redes Sociais (conta Business) e em Redes Sociais + Envios (conta Individual)
    await p.click('button:has-text("+ Novo plano")');
    await p.fill('#novo-nome', 'T40 Redes Business'); await p.selectOption('#novo-modulo', 'EMPRESARIAL'); await p.selectOption('#novo-categoria', 'REDES'); await p.click('button:has-text("Criar")'); await espera(1200);
    ok('Novo plano de Redes Sociais (Business) criado com a categoria', sql(`select categoria||'|'||modulo from "Plano" where nome='T40 Redes Business'`) === 'REDES|EMPRESARIAL');
    await p.click('button:has-text("+ Novo plano")');
    await p.fill('#novo-nome', 'T40 Redes Disparos Ind'); await p.selectOption('#novo-modulo', 'INDIVIDUAL'); await p.selectOption('#novo-categoria', 'REDES_DISPAROS'); await p.click('button:has-text("Criar")'); await espera(1200);
    ok('Novo plano de Redes Sociais + Envios (Individual) criado', sql(`select categoria||'|'||modulo from "Plano" where nome='T40 Redes Disparos Ind'`) === 'REDES_DISPAROS|INDIVIDUAL');
    await p.click('button:has-text("+ Novo plano")');
    await p.fill('#novo-nome', 'T40 Automatico'); await p.selectOption('#novo-modulo', 'EMPRESARIAL'); await p.click('button:has-text("Criar")'); await espera(1200);
    ok('Sem escolher categoria: conta Business vira categoria Business', sql(`select categoria from "Plano" where nome='T40 Automatico'`) === 'BUSINESS');
    await p.click('[data-testid=grupo-REDES]');
    await selecionarPlano(p, 'T40 Redes Business'); ok('A tabela mostra categoria e tipo de conta (Business, não Empresarial)', /Redes Sociais • Business/.test(await p.locator('[data-plano]', { hasText: 'T40 Redes Business' }).locator('[data-testid=aba-do-plano]').innerText()) && !(await p.locator('[data-testid=lista-planos-admin]').innerText()).includes('Empresarial'));

    // Editar: o seletor só oferece as categorias do tipo de conta
    await p.click('[data-testid=grupo-BUSINESS]');
    await editarPlano(p, 'T40 Automatico'); await espera(400);
    const opcoes = await p.locator('#f-categoria option').allInnerTexts();
    ok('Conta Business oferece Business, Redes Sociais e Redes Sociais + Envios (não Individual)', opcoes.join('|') === 'Business|Redes Sociais|Redes Sociais + Envios', opcoes.join('|'));
    await p.selectOption('#f-categoria', 'REDES_DISPAROS'); await p.fill('#f-precoAtual', '349,90'); await p.check('#f-limiteLeads-ilimitado').catch(() => undefined);
    await p.click('form[role=dialog] button[type=submit]'); await espera(1200);
    ok('Mudar a categoria no cadastro grava', sql(`select categoria from "Plano" where nome='T40 Automatico'`) === 'REDES_DISPAROS');
    // Regra no servidor: Individual não pode ser categoria Business
    sql(`update "Plano" set categoria='INDIVIDUAL' where nome='T40 Redes Disparos Ind'`);

    // Deixar visíveis com preço e conferir o popup do visitante
    sql(`update "Plano" set visivel=true, "precoAtual"=3990 where nome in ('T40 Redes Business','T40 Redes Disparos Ind') `);
    sql(`update "Plano" set categoria='REDES' where nome='T40 Redes Business'; update "Plano" set categoria='REDES_DISPAROS' where nome='T40 Redes Disparos Ind'`);
    const v = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await v.goto(BASE + '/login', { waitUntil: 'networkidle' }); await v.click('button:has-text("Planos")'); await espera(1200);
    ok('Popup mostra as 4 categorias como abas', (await v.locator('[data-testid^=aba-categoria-]:not([data-testid=aba-categoria-SDR])').count()) === 4);
    const nomes = await v.locator('[data-testid^=aba-categoria-]:not([data-testid=aba-categoria-SDR])').allInnerTexts();
    ok('Abas: Individual, Business, Redes Sociais, Redes Sociais + Envios', /Individual/.test(nomes[0]) && /Business/.test(nomes[1]) && /Redes Sociais/.test(nomes[2]) && /Redes Sociais \+ Envios/.test(nomes[3]), nomes.map((n) => n.split('\n')[0]).join('|'));
    // Layout B com uma cor por módulo (decisão #421): botões de no mínimo 48 px de altura e só a primeira categoria marcada
    const med = await v.evaluate(() => [...document.querySelectorAll('[data-testid^=aba-categoria-]:not([data-testid=aba-categoria-SDR])')].map((e) => ({ h: Math.round(e.getBoundingClientRect().height), sel: e.getAttribute('aria-selected') })));
    ok('Categorias com altura de 48 px ou mais', med.length === 4 && med.every((m) => m.h >= 48), JSON.stringify(med));
    ok('Só a primeira categoria está marcada', med.filter((m) => m.sel === 'true').length === 1 && med[0].sel === 'true');
    const corDe = () => v.evaluate(() => getComputedStyle(document.querySelector('[data-testid=tela-planos]')).getPropertyValue('--mod').trim());
    ok('Individual é verde', (await corDe()) === '#25d366', await corDe());
    ok('Individual mostra Free e Individual juntos', (await v.locator('[data-testid=lista-planos] article:has-text("Free")').count()) >= 1 && (await v.locator('[data-testid=lista-planos] article:has-text("Individual")').count()) >= 1);
    await v.screenshot({ path: OUT + '/categorias-individual.png' });
    await v.click('[data-testid=aba-categoria-BUSINESS]'); await espera(400);
    ok('Business é laranja', (await corDe()) === '#ff8a2b', await corDe());
    ok('Business não mostra os planos de Redes Sociais', (await v.locator('article:has-text("T40 Redes")').count()) === 0 && (await v.locator('[data-testid=lista-planos] article').count()) >= 1);
    await v.screenshot({ path: OUT + '/categorias-business.png' });
    await v.click('[data-testid=aba-categoria-REDES]'); await espera(400);
    ok('Redes Sociais é violeta', (await corDe()) === '#9a86f7', await corDe());
    ok('Redes Sociais mostra só o plano de Redes Sociais', (await v.locator('article:has-text("T40 Redes Business")').count()) === 1 && (await v.locator('article:has-text("T40 Redes Disparos")').count()) === 0);
    await v.screenshot({ path: OUT + '/categorias-redes.png' });
    await v.click('[data-testid=aba-categoria-REDES_DISPAROS]'); await espera(400);
    ok('Redes Sociais + Envios é turquesa', (await corDe()) === '#2cc4cf', await corDe());
    ok('Redes Sociais + Envios mostra o plano misto', (await v.locator('article:has-text("T40 Redes Disparos Ind")').count()) === 1 && (await v.locator('article:has-text("T40 Redes Business")').count()) === 0);
    await v.screenshot({ path: OUT + '/categorias-redes-disparos.png' });
    ok('Nenhum texto "Empresarial" no popup', !(await v.locator('[aria-label=Planos]').innerText()).includes('Empresarial'));

    // Tela de ajuste separada em 4 grupos (decisão #184)
    await p.goto(BASE + '/planos'); await espera(800);
    ok('Tela de planos tem as abas de categoria (4 de venda + SDR)', (await p.locator('[data-testid^=grupo-]').count()) === 5);
    const ordemGrupos = await p.locator('[data-testid^=grupo-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    ok('Grupos na ordem Individual, Business, Redes Sociais, Redes Sociais + Envios', ordemGrupos.join() === 'grupo-INDIVIDUAL,grupo-BUSINESS,grupo-REDES,grupo-REDES_DISPAROS,grupo-SDR');
    await p.click('[data-testid=grupo-REDES]');
    await selecionarPlano(p, 'T40 Redes Business'); ok('O plano de Redes Sociais fica dentro da aba dele', (await p.locator('[data-plano]', { hasText: 'T40 Redes Business' }).count()) === 1);
    // Subir/descer só troca com plano da mesma categoria
    sql(`update "Plano" set categoria='BUSINESS' where nome='T40 Redes Business'`);
    await p.reload(); await espera(800);
    const ordA = sql(`select ordem from "Plano" where nome='T40 Redes Business'`);
    await p.click('[data-testid=grupo-BUSINESS]');
    await selecionarPlano(p, 'T40 Redes Business'); await p.locator('[data-plano]', { hasText: 'T40 Redes Business' }).locator('button[aria-label^="Subir"]').click(); await espera(1000);
    ok('Subir troca a ordem só dentro da categoria', sql(`select ordem from "Plano" where nome='T40 Redes Business'`) !== ordA && sql(`select count(*) from "Plano" where categoria='INDIVIDUAL' and ordem=(select ordem from "Plano" where nome='T40 Redes Business')`) === '0');
    sql(`update "Plano" set categoria='REDES' where nome='T40 Redes Business'`);

    // Destaque: um por categoria
    sql(`update "Plano" set destaque=true where nome='T40 Redes Business'`);
    await p.goto(BASE + '/planos'); await espera(800);
    const dest = sql(`select count(*) from "Plano" where destaque and categoria='BUSINESS'`);
    await p.click('[data-testid=grupo-REDES_DISPAROS]');
    await selecionarPlano(p, 'T40 Redes Disparos Ind'); await p.locator('[data-plano]', { hasText: 'T40 Redes Disparos Ind' }).locator('button:has-text("Destacar")').click(); await espera(1000);
    ok('Destacar um plano não tira o destaque de outra categoria', sql(`select destaque from "Plano" where nome='T40 Redes Business'`) === 't' && sql(`select destaque from "Plano" where nome='T40 Redes Disparos Ind'`) === 't' && sql(`select count(*) from "Plano" where destaque and categoria='BUSINESS'`) === dest);

    // Admin da empresa vê "Business" na própria conta (tela de pedidos do Super Admin)
    await p.goto(BASE + '/pedidos'); await espera(800);
    ok('Pedidos: sem o nome Empresarial', !(await p.locator('body').innerText()).includes('Empresarial •'));
  } catch (e) {
    ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160));
  } finally {
    sql(`delete from "Plano" where nome like 'T40%'`);
    for (const x of JSON.parse(antes)) sql(`update "Plano" set visivel=${x.visivel}, destaque=${x.destaque}, categoria='${x.categoria}' where id='${x.id}'`);
    await b.close();
  }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n'));
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
