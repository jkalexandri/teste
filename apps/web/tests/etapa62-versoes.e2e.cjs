// Teste de ponta a ponta da decisão #232 (antibloqueio, Etapa 3B-1): Camada 1 — Variação Semântica (lista de versões da mensagem).
// Requer: site em http://localhost:3005, serviço 24/7 em :4000 e Postgres com seed. A IA usada é a "simulado" (sem custo).
// Uso: node apps/web/tests/etapa62-versoes.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T62 %'`); sql(`delete from "WhatsappSessao" where id like 't62-%'`); };
const IA_SIMULADA = `insert into "ConfigIA"(tarefa,provedor,modelo,"urlBase","precoEntrada","precoSaida","atualizadoEm") values ('gerar_mensagens','simulado','simulado','',0,0,now()) on conflict (tarefa) do update set provedor='simulado', modelo='simulado', "urlBase"=''`;
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`); sql(`delete from "UsoIA"`);
  sql(`update "ConfigVenda" set "iaCampanhasLigada"=true where id='config'`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511940958380', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T62 Versões'); await p.selectOption('#produto-campanha', '__sem_vinculo'); await p.fill('#referencia', 'Quero apresentar nosso serviço de limpeza para clínicas e consultórios');
    await p.fill('#msg', '{saudacao} {nome}, tudo bem? Temos uma novidade em limpeza para a sua clínica.');
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    const dbc = (q) => sql(`select ${q} from "Campanha" where assunto='T62 Versões'`);

    // ===== Falha da IA não gasta geração =====
    sql(`delete from "ConfigIA" where tarefa='gerar_mensagens'`); // sem IA configurada: a chamada falha
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(800);
    const painel = p.locator('[data-testid=painel-versoes]');
    ok('Camada 1 vem ligada e mostra o painel das versões', (await painel.count()) === 1 && await p.locator('[data-testid=camada][data-camada="1"] input').isChecked());
    ok('Camada 1 é uma chave real (não é mais "Em breve")', (await p.locator('[data-testid=camada][data-camada="1"]').getAttribute('data-estado')) === 'chave');
    ok('Contador começa em "0 de 3 gerações"', (await p.locator('[data-testid=contador-geracoes]').innerText()).startsWith('0 de 3 gerações'));
    ok('Sem versões: explica que vai só a principal', (await p.locator('[data-testid=lista-versoes]').innerText()).includes('Nenhuma versão ainda'));
    await p.click('[data-testid=gerar-versoes]');
    await p.locator('[data-testid=erro-versoes]').waitFor({ timeout: 15000 });
    ok('Se a IA falha, mostra o erro e NÃO gasta a geração', (await p.locator('[data-testid=contador-geracoes]').innerText()).startsWith('0 de 3') && dbc(`"geracoesIA"`) === '0');

    // ===== Versão manual =====
    sql(IA_SIMULADA);
    await p.click('[data-testid=versao-adicionar]'); await espera(300);
    await p.locator('[data-testid=versao-texto]').fill('Minha versão escrita à mão para {nome}.');
    await p.click('[data-testid=versao-ok]'); await espera(300);
    ok('Versão manual aparece na lista com o selo "Manual"', (await p.locator('[data-testid=versao-item]').count()) === 1 && (await p.locator('[data-testid=versao-item]').first().innerText()).includes('Manual'));
    await p.click('[data-testid=versao-adicionar]'); await espera(200);
    await p.click('[data-testid=versao-ok]'); await espera(300); // vazia: some sozinha
    ok('Versão manual deixada vazia some (não fica item em branco)', (await p.locator('[data-testid=versao-item]').count()) === 1);
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    ok('A versão manual é salva sozinha no rascunho', await ate(() => dbc(`versoes->0->>'origem'`) === 'manual' && dbc(`jsonb_array_length(versoes)`) === '1'));
    ok('Aviso de poucas versões aparece (só 2 textos para os leads)', (await p.locator('[data-testid=aviso-poucas-versoes]').count()) === 1);

    // ===== Gerar 10 versões =====
    await p.click('[data-testid=gerar-versoes]');
    await ate(async () => (await p.locator('[data-testid=versao-item]').count()) === 11, 15000);
    ok('A IA gera 10 versões e a manual continua (11 na lista)', (await p.locator('[data-testid=versao-item]').count()) === 11);
    ok('Contador sobe para "1 de 3 gerações"', (await p.locator('[data-testid=contador-geracoes]').innerText()).startsWith('1 de 3 gerações'));
    ok('Versões da IA têm o selo "IA" e a manual fica por último', (await p.locator('[data-testid=versao-item]').first().innerText()).includes('IA') && (await p.locator('[data-testid=versao-item]').last().innerText()).includes('Minha versão escrita à mão'));
    ok('Com 12 textos o aviso de poucas versões some', (await p.locator('[data-testid=aviso-poucas-versoes]').count()) === 0);
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    ok('Rascunho guarda 11 versões e 1 geração usada (sem aviso de conflito)', await ate(() => dbc(`jsonb_array_length(versoes)||'|'||"geracoesIA"`) === '11|1') && (await p.locator('[data-testid=conflito-rascunho]').count()) === 0);
    await p.screenshot({ path: `${OUT}/etapa62-camada1.png`, fullPage: true });

    // ===== Editar, excluir, desfazer =====
    await p.locator('[data-testid=versao-editar]').nth(1).click(); await espera(200);
    await p.locator('[data-testid=versao-texto]').fill('Texto editado pelo usuário {nome}');
    await p.click('[data-testid=versao-ok]'); await espera(300);
    ok('Editar muda o texto da versão', (await p.locator('[data-testid=versao-item]').nth(1).innerText()).includes('Texto editado pelo usuário'));
    await p.locator('[data-testid=versao-excluir]').nth(2).click(); await espera(300);
    ok('Excluir tira a versão da lista (10 sobram)', (await p.locator('[data-testid=versao-item]').count()) === 10);
    await p.click('[data-testid=gerar-versoes]');
    await ate(async () => (await p.locator('[data-testid=contador-geracoes]').innerText()).startsWith('2 de 3'), 15000);
    ok('Gerar de novo troca as versões da IA (a manual fica) e conta a 2ª geração', (await p.locator('[data-testid=versao-item]').count()) === 11 && !(await p.locator('[data-testid=lista-versoes]').innerText()).includes('Texto editado pelo usuário'));
    await p.click('[data-testid=desfazer-versoes]'); await espera(400);
    ok('Desfazer volta as versões de antes (a geração continua contada)', (await p.locator('[data-testid=lista-versoes]').innerText()).includes('Texto editado pelo usuário') && (await p.locator('[data-testid=contador-geracoes]').innerText()).startsWith('2 de 3'));

    // ===== Limite de 3 gerações =====
    await p.click('[data-testid=gerar-versoes]');
    await ate(async () => (await p.locator('[data-testid=contador-geracoes]').innerText()).startsWith('3 de 3'), 15000);
    ok('3ª geração: contador "3 de 3" e botão desativado com o motivo', await p.locator('[data-testid=gerar-versoes]').isDisabled() && /Limite de 3 gerações/.test(await p.locator('[data-testid=motivo-versoes]').innerText()));
    await p.click('[role=tab]:has-text("Mensagem")'); await espera(600);
    ok('Na Mensagem, "Gerar mensagem com IA" também fica desativado no limite, com o motivo', await p.locator('[data-testid=gerar-ia]').isDisabled() && /Limite de 3 gerações/.test(await p.locator('[data-testid=motivo-ia]').innerText()));
    ok('Na Mensagem aparece "11 versões prontas para o envio"', (await p.locator('[data-testid=variacoes-geradas]').innerText()).includes('11 versões'));
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(500);
    ok('Banco confirma 3 gerações e nunca passa disso', dbc(`"geracoesIA"`) === '3');

    // ===== Prévia =====
    await p.click('[role=tab]:has-text("Prévia")'); await espera(800);
    const abas = await p.locator('[aria-label="Prévia da mensagem"] [role=tab]').count();
    ok('Prévia tem uma aba para a principal e uma para cada versão (12)', abas === 12, String(abas));

    // ===== Desligar a Camada 1 =====
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(500);
    const antes = Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]);
    await p.locator('[data-testid=camada][data-camada="1"] > div input[type=checkbox]').first().uncheck(); await espera(400);
    ok('Desligar a Camada 1 esconde o painel e baixa a contagem', (await p.locator('[data-testid=painel-versoes]').count()) === 0 && Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]) <= antes - 1); // pode cair 2: sem versões a Camada 2 também fica sem formatos para alternar (#236)
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    ok('A chave desligada é salva (as versões continuam guardadas)', await ate(() => dbc(`"variarVersoes"::text||'|'||jsonb_array_length(versoes)`) === 'false|11'));
    await p.click('[role=tab]:has-text("Prévia")'); await espera(800);
    ok('Com a Camada 1 desligada a prévia mostra só a principal (sem abas de versões)', (await p.locator('[aria-label="Prévia da mensagem"]').count()) === 0);
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(500);
    await p.locator('[data-testid=camada][data-camada="1"] > div input[type=checkbox]').first().check(); await espera(400);
    ok('Ligar de novo mostra o painel com as versões que já existiam', (await p.locator('[data-testid=versao-item]').count()) === 11);

    // ===== Recarregar a página: tudo volta como estava =====
    // espera a gravação de verdade (o indicador "salvo" ainda mostra o salvamento anterior durante os 1,2 s de espera)
    ok('A chave ligada de novo é salva', await ate(() => dbc(`"variarVersoes"::text`) === 'true'));
    await p.reload({ waitUntil: 'networkidle' }); await espera(800);
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(800);
    const nVer = await p.locator('[data-testid=versao-item]').count(); const cont = (await p.locator('[data-testid=contador-geracoes]').innerText().catch(() => '(sem contador)')).slice(0, 30);
    ok('Depois de recarregar: 11 versões e "3 de 3 gerações"', nVer === 11 && cont.startsWith('3 de 3'), `${nVer} versões; contador: ${cont}; url ${p.url().slice(-40)}; banco ${dbc(`jsonb_array_length(versoes)||'|'||"geracoesIA"||'|'||"variarVersoes"`)}`);

    // ===== Primeiro clique: gerar logo depois de digitar, ainda sem rascunho salvo (a ação cria o rascunho numa chamada só) =====
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1200);
    await p.fill('#assunto', 'T62 Primeiro clique'); await p.selectOption('#produto-campanha', '__sem_vinculo'); await p.fill('#referencia', 'Quero apresentar nosso serviço de limpeza para clínicas e consultórios');
    await p.click('[data-testid=gerar-ia]'); // sem esperar o salvamento automático
    await ate(async () => (await p.inputValue('#msg')).includes('{nome}'), 15000);
    ok('Clicar em Gerar logo depois de digitar: a IA escreve a mensagem principal', (await p.inputValue('#msg')).includes('{nome}'));
    ok('A tela mostra "10 versões prontas"', (await p.locator('[data-testid=variacoes-geradas]').innerText()).includes('10 versões'));
    await espera(3000); // dá tempo de um eventual salvamento automático duplicado aparecer
    ok('Foi criado UM rascunho só (sem duplicar), com 10 versões e 1 geração', sql(`select count(*)||'|'||max(jsonb_array_length(versoes))||'|'||max("geracoesIA") from "Campanha" where assunto='T62 Primeiro clique'`) === '1|10|1');
    ok('O endereço da página passa a apontar para o rascunho criado', /editar=/.test(p.url()));
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    ok('Sem aviso de "alterada em outra aba"', (await p.locator('[data-testid=conflito-rascunho]').count()) === 0);
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(600);
    ok('Na Camada 1: as 10 versões e "1 de 3 gerações"', (await p.locator('[data-testid=versao-item]').count()) === 10 && (await p.locator('[data-testid=contador-geracoes]').innerText()).startsWith('1 de 3'));
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 220)); }
  finally { limpar(); sql(`delete from "UsoIA" where "usuarioId"='${ANA}'`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
