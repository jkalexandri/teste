// Teste de ponta a ponta da decisão #220 (Passo 3 da #128): painel "Adicionar leads" dentro do passo Leads da campanha.
// Modo simulado do teste de WhatsApp: número terminado em 0 NÃO tem WhatsApp. Uso: node apps/web/tests/etapa54-painel-leads-campanha.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Lead" where nome like 'T54 %'`); sql(`delete from "Campanha" where assunto like 'T54 %'`); sql(`delete from "ImportacaoLeads" where "donoId"='${ANA}'`); sql(`delete from "NumeroWhatsapp" where telefone like '5511994520%'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,"atualizadoEm") values ('${ANA}','${ANA}','CONECTADO',now()) on conflict (id) do update set status='CONECTADO'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.locator('input').first().fill('T54 Campanha painel'); await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]').waitFor({ timeout: 8000 });
    await p.click('[role=tab]:has-text("Leads")'); await espera(800);
    const naTela = () => new URL(p.url()).pathname === '/campanhas' && new URL(p.url()).searchParams.get('aba') === 'nova';

    // 1) Painel recolhido por padrão, abre sem trocar de página
    ok('O passo Leads tem o painel "Adicionar leads"', (await p.locator('[data-testid=painel-adicionar-leads]').count()) === 1);
    ok('Painel começa recolhido', (await p.locator('[data-testid=aba-add-colar]').count()) === 0);
    await p.click('[data-testid=painel-alternar]');
    ok('Abre com as 4 abas: Colar, Planilha, Contatos e Um lead', (await p.locator('[data-testid^=aba-add-]').count()) === 4);

    // 2) Colar: teste de WhatsApp, progresso e relatório dentro da tela
    await p.fill('#bulk', 'T54 Com Zap Um; 11 99452-0001\nT54 Sem Zap; 11 99452-0010\nT54 Com Zap Dois; 11 99452-0002');
    await p.click('button:has-text("Salvar leads colados")');
    await p.locator('[data-testid=importacao-relatorio]').waitFor({ timeout: 25000 });
    const rel = await p.locator('[data-testid=importacao-resumo]').innerText();
    ok('Relatório no painel: 2 importados e 1 sem WhatsApp', rel.includes('2 leads importados') && /1 sem WhatsApp/.test(rel), rel);
    ok('Continua na mesma página e no mesmo passo', naTela() && (await p.locator('[role=tab][aria-selected=true]').first().innerText()).includes('Leads'));
    ok('A campanha continua salva e preenchida', sql(`select assunto from "Campanha" where assunto like 'T54 %'`) === 'T54 Campanha painel');
    ok('Modo "Todos": avisa que os novos já entram', (await p.locator('[data-testid=novos-ja-entram]').count()) === 1);
    await espera(800);
    ok('"N leads prontos" se atualiza com os novos', /\d+ leads prontos/.test(await p.locator('[data-testid=resumo-leads]').innerText()));
    await p.screenshot({ path: `${OUT}/etapa54-painel.png`, fullPage: true });

    // 3) Escolher leads: botão "Incluir os N leads nesta campanha"
    await p.click('text=Escolher leads'); await espera(500);
    await p.click('[data-testid=importacao-relatorio] >> text=Fechar').catch(() => undefined);
    await p.fill('#bulk', 'T54 Novo Tres; 11 99452-0003\nT54 Novo Quatro; 11 99452-0004');
    await p.click('button:has-text("Salvar leads colados")');
    await p.locator('[data-testid=importacao-relatorio]').waitFor({ timeout: 25000 });
    await p.locator('[data-testid=incluir-novos-botao]').waitFor({ timeout: 5000 });
    ok('Modo "Escolher": aparece o botão com a quantidade certa', /Incluir os 2 leads nesta campanha/.test(await p.locator('[data-testid=incluir-novos-botao]').innerText()));
    ok('Antes de clicar, nenhum lead está marcado', (await p.locator('[data-testid=contagem-leads-escolhidos]').innerText()).startsWith('0'));
    await p.click('[data-testid=incluir-novos-botao]'); await espera(500);
    ok('Depois de clicar, os 2 ficam marcados', (await p.locator('[data-testid=contagem-leads-escolhidos]').innerText()).startsWith('2'));
    await espera(2500);
    ok('Os marcados foram salvos no rascunho (salvamento automático)', sql(`select array_length("leadsEscolhidos",1) from "Campanha" where assunto like 'T54 %'`) === '2');
    ok('Os ids marcados são dos leads novos', sql(`select count(*) from "Lead" l join "Campanha" c on l.id = any(c."leadsEscolhidos") where c.assunto like 'T54 %' and l.nome like 'T54 Novo%'`) === '2');

    // 4) Planilha / arquivo
    await p.click('[data-testid=aba-add-arquivo]');
    await p.setInputFiles('#arquivo', { name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from('nome;telefone\nT54 Planilha Um;11 99452-0005\nT54 Planilha Dois;11 99452-0006\n', 'utf-8') });
    await espera(300); await p.click('[data-testid=importar-arquivo-selecionado]'); await espera(1500);
    await p.click('button:has-text("Salvar 2 leads")');
    for (let i = 0; i < 60 && sql(`select count(*) from "Lead" where nome like 'T54 Planilha%'`) !== '2'; i++) await espera(500);
    ok('Planilha importada dentro do painel', sql(`select count(*) from "Lead" where nome like 'T54 Planilha%'`) === '2');
    ok('Planilha não trocou de página', naTela());
    await espera(500);
    ok('A URL continua apontando para o rascunho (recarregar volta nele)', /editar=/.test(p.url()));

    // 5) Um lead
    await p.click('[data-testid=aba-add-um]');
    await p.fill('#ln', 'T54 Avulso'); await p.fill('#lf', '11 99452-0007'); await p.click('button:has-text("Adicionar lead")');
    await p.locator('[data-testid=importacao-relatorio] >> text=1 lead importado').waitFor({ timeout: 25000 });
    ok('"Um lead" também passa pelo teste e entra', sql(`select count(*) from "Lead" where nome='T54 Avulso'`) === '1');
    ok('Os leads ficam no espaço do próprio usuário', sql(`select count(*) from "Lead" where nome like 'T54 %' and "usuarioId"<>'${ANA}'`) === '0');
  } finally { limpar(); sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
