// Teste da decisão #235: Camada 2 — Variação de Estrutura (Direto, Pergunta, Prova social e Quebrado em 2 mensagens).
// Requer: site em http://localhost:3005, serviço 24/7 em :4000 (IA simulada) e Postgres com seed.
// Uso: node apps/web/tests/etapa65-estruturas.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const LONGO = 'Oi {nome}, tudo bem? Aqui é a Ana da Clínica Sorriso. Estamos com uma condição especial de limpeza dental neste mês! Posso te contar os detalhes?';
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T65 %'`); };
const IA_SIMULADA = `insert into "ConfigIA"(tarefa,provedor,modelo,"urlBase","precoEntrada","precoSaida","atualizadoEm") values ('gerar_mensagens','simulado','simulado','',0,0,now()) on conflict (tarefa) do update set provedor='simulado', modelo='simulado', "urlBase"=''`;
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`); sql(IA_SIMULADA); sql(`update "ConfigVenda" set "iaCampanhasLigada"=true where id='config'`);
  const tinha = sql(`select count(*) from "WhatsappSessao" where id='${ANA}'`) === '1';
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511999990000', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T65 Estruturas'); await p.selectOption('#produto-campanha', '__sem_vinculo');
    await p.fill('#referencia', 'Quero apresentar nosso serviço de limpeza dental para clínicas e consultórios.');
    await p.fill('#msg', 'Oi {nome}, tudo bem? Temos uma novidade.'); // curta: não pode ser quebrada
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    const dbc = (q) => sql(`select ${q} from "Campanha" where assunto='T65 Estruturas'`);
    const c2 = p.locator('[data-testid=camada][data-camada="2"]');
    const chip = (id) => p.locator(`[data-testid=chip-estrutura][data-estrutura=${id}]`);

    // ===== Camada 2 é uma chave real, ligada por padrão =====
    ok('Camada 2 é uma chave real, vem ligada e não é mais "Em breve"', (await c2.getAttribute('data-estado')) === 'chave' && await c2.locator('> div input[type=checkbox]').first().isChecked() && !(await c2.innerText()).includes('Em breve'));
    ok('Painel mostra os 4 formatos (A Direto, B Pergunta, C Prova social, D Quebrado em 2)', (await p.locator('[data-testid=chip-estrutura]').count()) === 4);
    ok('Com a mensagem curta só o Direto está disponível (1 texto) e o Quebrado explica o motivo', (await chip('DIRETO').getAttribute('data-disponivel')) === 'sim' && (await chip('QUEBRADO').getAttribute('data-disponivel')) === 'nao' && /80 letras/.test(await chip('QUEBRADO').innerText()));
    ok('Com 1 formato só aparece o aviso de que não há o que alternar', (await p.locator('[data-testid=aviso-poucos-formatos]').count()) === 1);

    // ===== Texto longo: o Quebrado em 2 passa a existir =====
    await p.click('[role=tab]:has-text("Mensagem")'); await p.fill('#msg', LONGO); await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(700);
    ok('Com um texto de 80 letras e 2 frases, o formato D fica disponível e o aviso some', (await chip('QUEBRADO').getAttribute('data-disponivel')) === 'sim' && (await p.locator('[data-testid=aviso-poucos-formatos]').count()) === 0);

    // ===== Prévia real mostra o Quebrado em 2 =====
    const msgs = p.locator('[data-testid=previa-real-mensagem]');
    ok('A Prévia real mostra o 2º exemplo como "Quebrado em 2" (2 mensagens seguidas)', (await p.locator('[data-testid=previa-real-balao]').nth(1).innerText()).includes('Quebrado em 2') && (await p.locator('[data-testid=previa-real-balao]').nth(1).locator('[data-testid=previa-real-mensagem]').count()) === 2);
    const parte1 = await p.locator('[data-testid=previa-real-balao]').nth(1).locator('[data-testid=previa-real-mensagem]').nth(0).innerText();
    const parte2 = await p.locator('[data-testid=previa-real-balao]').nth(1).locator('[data-testid=previa-real-mensagem]').nth(1).innerText();
    ok('A 1ª parte termina numa frase inteira e não leva cancelamento; a 2ª leva o cancelamento', /[.!?]$/.test(parte1.trim()) && !/SAIR/.test(parte1) && /SAIR/.test(parte2), `${parte1.slice(-40)} | ${parte2.slice(-40)}`);
    ok('Nenhuma mensagem da prévia cita o nome da plataforma', !/fila\s*pro/i.test(await p.locator('[data-testid=previa-real]').innerText().then((t) => t.replace(/O sistema não acrescenta o nome da plataforma[^.]*\./, ''))));

    // ===== IA: versões já vêm com a estrutura =====
    await p.click('[data-testid=gerar-versoes]');
    await ate(async () => (await p.locator('[data-testid=versao-item]').count()) === 10, 15000);
    ok('As versões da IA mostram a estrutura (Direto ou Pergunta)', (await p.locator('[data-testid=versao-estrutura-ia]').count()) === 10 && (await p.locator('[data-testid=versao-estrutura-ia]:has-text("Pergunta")').count()) === 5);
    ok('Os chips contam os textos de cada formato (Direto 6 = principal + 5, Pergunta 5)', /6 textos/.test(await chip('DIRETO').innerText()) && /5 textos/.test(await chip('PERGUNTA').innerText()) && (await chip('PROVA_SOCIAL').getAttribute('data-disponivel')) === 'nao');
    ok('Prova social sem versão assim diz que não há (nada inventado)', /nenhuma versão assim/.test(await chip('PROVA_SOCIAL').innerText()));

    // ===== Versão manual: o usuário escolhe a estrutura (padrão Direto) =====
    await p.click('[data-testid=versao-adicionar]'); await espera(300);
    await p.locator('[data-testid=versao-texto]').fill('Mais de 300 clientes já cuidam do sorriso com a gente. Quer ver como?');
    await p.click('[data-testid=versao-ok]'); await espera(300);
    const sel = p.locator('[data-testid=versao-estrutura]');
    ok('A versão manual vem com a estrutura Direto e um seletor', (await sel.count()) === 1 && (await sel.inputValue()) === 'DIRETO');
    await sel.selectOption('PROVA_SOCIAL'); await espera(400);
    ok('Escolher Prova social liga o formato C (1 texto) e é salvo no rascunho', (await chip('PROVA_SOCIAL').getAttribute('data-disponivel')) === 'sim' && /1 texto/.test(await chip('PROVA_SOCIAL').innerText()));
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    ok('A estrutura da versão manual fica gravada', await ate(() => sql(`select count(*) from "Campanha", jsonb_array_elements(versoes) v where assunto='T65 Estruturas' and v->>'origem'='manual' and v->>'estrutura'='PROVA_SOCIAL'`) === '1'));
    await p.screenshot({ path: `${OUT}/etapa65-camada2.png`, fullPage: true });

    // ===== Liga e desliga =====
    const antes = Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]);
    await c2.locator('> div input[type=checkbox]').first().uncheck(); await espera(500);
    ok('Desligar a Camada 2 baixa a contagem e o painel diz que as mensagens vão inteiras', Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]) === antes - 1 && /todas as mensagens vão inteiras/.test(await c2.innerText()));
    ok('Com a Camada 2 desligada a Prévia real não mostra o Quebrado em 2', !(await p.locator('[data-testid=previa-real]').innerText()).includes('Quebrado em 2'));
    ok('A chave desligada é salva', await ate(() => dbc(`"variarEstrutura"::text`) === 'false'));
    await c2.locator('> div input[type=checkbox]').first().check(); await espera(500);
    ok('Ligar de novo volta o Quebrado em 2 na Prévia real e salva', (await p.locator('[data-testid=previa-real]').innerText()).includes('Quebrado em 2') && await ate(() => dbc(`"variarEstrutura"::text`) === 'true'));
    await p.reload({ waitUntil: 'networkidle' }); await espera(800);
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    ok('Depois de recarregar a Camada 2 continua ligada e a versão manual mantém a Prova social', await p.locator('[data-testid=camada][data-camada="2"] > div input[type=checkbox]').first().isChecked() && (await p.locator('[data-testid=versao-estrutura]').inputValue()) === 'PROVA_SOCIAL');
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 240)); }
  finally { limpar(); sql(`delete from "UsoIA" where "usuarioId"='${ANA}'`); if (!tinha) sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
