// SDR Etapa 3: assistente de Nova Ação (4 passos), importação, manual, transferência do FilaPro e devolução.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa88-sdr-acoes.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const sdrAntes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const limpar = () => {
  sql(`delete from "SdrAcao" where "empresaId"='${EMP}'`);
  sql(`delete from "SdrScript" where "empresaId"='${EMP}'`);
  sql(`delete from "Lead" where id like 't88-%'`);
};
async function entrar(b, email, senha) {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 1100 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
const lead = (id, tel, status, extra = '') => sql(`insert into "Lead"(id,codigo,nome,telefone,status,"usuarioId","empresaId","codigoUsuario","atualizadoEm" ${extra ? ',' + extra.split('|')[0] : ''}) values ('${id}','${id}','Lead ${id}','${tel}','${status}','${ANA}','${EMP}','U','now()' ${extra ? ',' + extra.split('|')[1] : ''})`);
const msg = (lead, autor, dias) => sql(`insert into "Mensagem"(id,"leadId",autor,texto,"criadoEm") values ('m-${lead}-${autor}','${lead}','${autor}','x', now() - interval '${dias} days')`);
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  fs.writeFileSync('/tmp/leads88.csv', 'Nome;Telefone;Produto de Origem;Data de Entrada;Motivo de Não Fechamento\nMaria;(11) 98765-4321;Apto Centro;05/03/2026;preço\nJoão;11 91234-5678;;10/04/2026;\nRuim;123;;;\nRepetida;11987654321;;;\n');
  const b = await chromium.launch();
  try {
    // Candidatos do FilaPro: a e b sem retorno; c respondeu; d envio recente; e pediu para sair
    sql(`select 1`);
    for (const [id, tel, st] of [['t88-a', '5511955550001', 'NOVO'], ['t88-b', '5511955550002', 'EM_CONVERSA'], ['t88-c', '5511955550003', 'NOVO'], ['t88-d', '5511955550004', 'NOVO'], ['t88-e', '5511955550005', 'PEDIU_SAIR']]) lead(id, tel, st);
    msg('t88-a', 'CAMPANHA', 12); msg('t88-b', 'CAMPANHA', 9); msg('t88-c', 'CAMPANHA', 12); msg('t88-c', 'LEAD', 11); msg('t88-d', 'CAMPANHA', 2); msg('t88-e', 'CAMPANHA', 12);

    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    await ana.goto(BASE + '/sdr/acoes').catch(() => null); await espera(1200);
    ok('Equipe não abre /sdr/acoes', !ana.url().endsWith('/sdr/acoes'), ana.url());

    const p = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await p.goto(BASE + '/sdr/acoes/nova'); await espera(1000);
    ok('Sem script ativo: avisa e não deixa criar', (await p.locator('[data-testid=sem-script]').count()) === 1);
    sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"produtoOrigem","conteudoScript",status,"atualizadoEm","testadoEm") values ('t88-s','${EMP}','${ADM}','Script Teste','Apto Centro','Passo 1: abrir','ATIVO',now(),now())`);

    // Passo 1
    await p.goto(BASE + '/sdr/acoes/nova'); await espera(1000);
    ok('Prévia do script é só leitura', (await p.locator('[data-testid=previa-script]').getAttribute('readonly')) !== null && /Passo 1/.test(await p.inputValue('[data-testid=previa-script]')));
    ok('Produto vem preenchido do script', (await p.inputValue('#a-prod')) === 'Apto Centro');
    await p.click('[data-testid=avancar-1]'); await espera(900);
    ok('Passo 1 exige o nome da Ação', (await p.locator('[data-testid=form-passo1]').count()) === 1 && sql(`select count(*) from "SdrAcao" where "empresaId"='${EMP}'`) === '0');
    await p.fill('#a-nome', 'Ação Teste'); await p.click('[data-testid=avancar-1]');
    await p.waitForSelector('[data-testid=passo2]', { timeout: 10000 });
    await espera(1200);
    ok('Rascunho criado e URL guarda a Ação', /acao=/.test(p.url()) && sql(`select status from "SdrAcao" where nome='Ação Teste'`) === 'RASCUNHO');
    const ACAO = sql(`select id from "SdrAcao" where nome='Ação Teste'`);

    // Passo 2: planilha
    // v1.133.2: botão do modelo da planilha
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid=baixar-modelo]')]);
    await dl.saveAs('/tmp/modelo88.csv');
    const modelo = fs.readFileSync('/tmp/modelo88.csv', 'utf8');
    ok('Modelo baixa com as 5 colunas certas', /Nome;Telefone;Produto de Origem;Data de Entrada;Motivo de Não Fechamento/.test(modelo) && dl.suggestedFilename() === 'modelo-leads-sdr.csv');
    await p.setInputFiles('[data-testid=arquivo]', '/tmp/leads88.csv'); await p.click('[data-testid=importar]'); await espera(2500);
    ok('Planilha: 2 leads válidos importados', (await p.locator('[data-testid=total-leads]').innerText()) === '2', await p.locator('[data-testid=total-leads]').innerText());
    const e = await p.locator('[data-testid=erros-importacao]').innerText();
    ok('Erros: telefone inválido e repetido listados', /inválido/.test(e) && /repetido/.test(e));
    ok('Produto vazio recebe o produto da Ação', sql(`select "produtoOrigem" from "SdrLead" where "sdrAcaoId"='${ACAO}' and nome='João'`) === 'Apto Centro');
    ok('Data de entrada e motivo lidos', sql(`select "motivoNaoFechamento" from "SdrLead" where "sdrAcaoId"='${ACAO}' and nome='Maria'`) === 'preço' && sql(`select "dataEntrada"::date from "SdrLead" where "sdrAcaoId"='${ACAO}' and nome='Maria'`) === '2026-03-05');
    // Manual
    await p.click('[data-testid=aba-manual]');
    await p.fill('[data-testid=m-nome]', 'Carlos'); await p.fill('[data-testid=m-tel]', '123'); await p.click('[data-testid=m-add]'); await espera(1000);
    ok('Manual: telefone inválido é recusado', (await p.locator('[data-testid=total-leads]').innerText()) === '2');
    await p.fill('[data-testid=m-tel]', '(21) 99876-5432'); await p.click('[data-testid=m-add]'); await espera(1800);
    await p.locator('[data-testid=man-data]').pressSequentially('11102026'); // v1.133.1: as barras entram sozinhas
    ok('Manual: data ganha as barras ao digitar', (await p.locator('[data-testid=man-data]').inputValue()) === '11/10/2026');
    await p.locator('[data-testid=man-data]').fill('');
    ok('Manual: lead válido entra', (await p.locator('[data-testid=total-leads]').innerText()) === '3');
    await p.fill('[data-testid=m-colado]', 'Ana Paula; 31 98877-6655\nSem numero; abc'); await p.click('[data-testid=m-colar]'); await espera(1800);
    ok('Colar vários: só o válido entra', (await p.locator('[data-testid=total-leads]').innerText()) === '4');
    // Do FilaPro
    await p.click('[data-testid=aba-filapro]'); await p.click('[data-testid=buscar-sem-retorno]'); await espera(1500);
    const achados = await p.locator('[data-testid=sr-linha]').allInnerTexts();
    ok('Sem retorno: só os 2 certos aparecem', achados.length === 2 && achados.some((t) => /t88-a/.test(t)) && achados.some((t) => /t88-b/.test(t)), achados.join(' | '));
    await p.locator('[data-testid=sr-linha]').first().locator('input').check(); await p.click('[data-testid=transferir]'); await espera(2000);
    ok('Transferido: lead entra com origem FilaPro', sql(`select count(*) from "SdrLead" where "sdrAcaoId"='${ACAO}' and origem='FILAPRO'`) === '1');
    ok('Transferido: sai do FilaPro (inativo)', sql(`select count(*) from "Lead" where id in ('t88-a','t88-b') and ativo=false`) === '1');
    await p.screenshot({ path: OUT + '/acao-passo2.png' });
    // Remover o transferido: volta ao FilaPro
    const linhaFila = p.locator('[data-testid=linha-lead]', { hasText: 'FilaPro' });
    await linhaFila.locator('button:has-text("Remover")').click(); await espera(1800);
    ok('Remover devolve o lead ao FilaPro', sql(`select count(*) from "Lead" where id in ('t88-a','t88-b') and ativo=false`) === '0');
    // Reabre o rascunho: nada se perde
    await p.goto(BASE + `/sdr/acoes/nova?acao=${ACAO}&passo=2`); await espera(1200);
    ok('Voltar ao rascunho mantém os leads', (await p.locator('[data-testid=total-leads]').innerText()) === '4');
    await p.click('[data-testid=avancar-2]'); await p.waitForSelector('[data-testid=passo3]');

    // Passo 3
    await p.fill('[data-testid=opcao-1] [data-testid=o-nome]', 'Residencial Aurora'); await p.fill('[data-testid=opcao-1] [data-testid=o-valor]', 'R$ 420.000');
    ok('Opção 1 marcada como principal', /Principal/.test(await p.locator('[data-testid=opcao-1]').innerText()));
    await p.click('[data-testid=avancar-3]'); await espera(1200);
    ok('Só a Opção 1 completa já avança (1 a 5 opções)', (await p.locator('[data-testid=passo4]').count()) === 1 || (await p.waitForSelector('[data-testid=passo4]', { timeout: 8000 }).then(() => true).catch(() => false)));
    await p.click('[data-testid=passo3]').catch(() => {}); await p.goto(BASE + `/sdr/acoes/nova?acao=${ACAO}&passo=3`); await espera(1200);
    await p.click('[data-testid=opcao-1] button:has-text("Duplicar")'); await espera(300);
    ok('Duplicar copia para a próxima vazia', (await p.inputValue('[data-testid=opcao-2] [data-testid=o-nome]')).startsWith('Residencial Aurora'));
    for (let i = 2; i <= 5; i++) { await p.fill(`[data-testid=opcao-${i}] [data-testid=o-nome]`, `Opção ${i}`); await p.fill(`[data-testid=opcao-${i}] [data-testid=o-valor]`, `R$ ${i}00.000`); }
    await p.click('[data-testid=avancar-3]'); await p.waitForSelector('[data-testid=passo4]', { timeout: 10000 });
    ok('5 opções salvas', sql(`select count(*) from "SdrOpcao" where "sdrAcaoId"='${ACAO}'`) === '5');

    // Passo 4
    ok('Sem campo de máximo de tentativas', (await p.locator('#c-tent').count()) === 0 && /48 horas/.test(await p.locator('[data-testid=passo4]').innerText()));
    await p.screenshot({ path: OUT + '/acao-passo4.png' });
    p.on('dialog', (d) => d.accept());
    await p.fill('#c-atendente', ''); await p.click('[data-testid=iniciar-acao]'); await espera(1500);
    ok('Iniciar sem nome do atendente é recusado', sql(`select status from "SdrAcao" where id='${ACAO}'`) === 'RASCUNHO');
    await p.fill('#c-atendente', 'Bia');
    await p.fill('#c-min', '5'); await p.click('[data-testid=iniciar-acao]'); await espera(1200);
    ok('Intervalo mínimo abaixo de 10s é recusado', sql(`select status from "SdrAcao" where id='${ACAO}'`) === 'RASCUNHO');
    await p.fill('#c-min', '40'); await p.click('[data-testid=iniciar-acao]'); await p.waitForURL(/\/sdr\/acoes$/, { timeout: 10000 });
    ok('Ação iniciada: ATIVA', sql(`select status from "SdrAcao" where id='${ACAO}'`) === 'ATIVA');
    ok('Leads ficam AGUARDANDO', sql(`select count(*) from "SdrLead" where "sdrAcaoId"='${ACAO}' and status='AGUARDANDO'`) === '4');
    ok('Lista mostra a Ação ativa', /Ativa/.test(await p.locator('[data-testid="acao-Ação Teste"]').innerText()));
    await p.screenshot({ path: OUT + '/acoes-lista.png' });

    // Telefone já em Ação ativa: não entra em outra
    await p.goto(BASE + '/sdr/acoes/nova'); await espera(800);
    await p.fill('#a-nome', 'Ação Dois'); await p.click('[data-testid=avancar-1]'); await p.waitForSelector('[data-testid=passo2]');
    await p.setInputFiles('[data-testid=arquivo]', '/tmp/leads88.csv'); await p.click('[data-testid=importar]'); await espera(2500);
    ok('Telefone de Ação ativa não entra em outra', (await p.locator('[data-testid=total-leads]').innerText()) === '0' && /outra Ação ativa/.test(await p.locator('[data-testid=erros-importacao]').innerText()));
    const ACAO2 = sql(`select id from "SdrAcao" where nome='Ação Dois'`);
    await p.goto(BASE + '/sdr/acoes'); await espera(800);
    await p.locator('[data-testid="acao-Ação Dois"] button:has-text("Excluir")').click(); await espera(1500);
    ok('Excluir rascunho', sql(`select count(*) from "SdrAcao" where id='${ACAO2}'`) === '0');

    ok('Logs do SDR registrados', Number(sql(`select count(*) from "Log" where tipo='SDR' and texto like '%Ação%'`)) >= 3);
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 400)); }
  finally {
    limpar();
    sql(sdrAntes ? `update "Empresa" set "sdrAte"='${sdrAntes}' where id='${EMP}'` : `update "Empresa" set "sdrAte"=null where id='${EMP}'`);
    await b.close();
  }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
