// Teste da decisão #240: Camada 11 — score de risco em pontos e trava do Enviar quando o risco é Alto.
// Requer: site em http://localhost:3005 e Postgres com seed.
// Uso: node apps/web/tests/etapa70-risco.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T70 %'`); sql(`delete from "Lead" where codigo like 'T70L%'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const tinha = sql(`select count(*) from "WhatsappSessao" where id='${ANA}'`) === '1';
  // Número NOVO (1 dia): o risco de número novo e de capacidade entram na conta
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511999990000', now() - interval '1 day', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '1 day'`);
  // 700 leads de teste: a lista grande é o que faz o risco passar de 70 (capacidade do dia e poucos textos)
  const emp = sql(`select "empresaId" from "Usuario" where id='${ANA}'`); const cod = sql(`select codigo from "Usuario" where id='${ANA}'`); const ecod = sql(`select codigo from "Empresa" where id='${emp}'`);
  sql(`insert into "Lead"(id,codigo,nome,telefone,status,ativo,"usuarioId","empresaId","codigoUsuario","codigoEmpresa","atualizadoEm") select 't70l'||g,'T70L'||g,'T70 Lead '||g,'55119007'||lpad(g::text,5,'0'),'NOVO',true,'${ANA}','${emp}','${cod}','${ecod}',now() from generate_series(1,700) g`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T70 Risco'); await p.selectOption('#produto-campanha', '__sem_vinculo');
    await p.fill('#msg', 'Temos uma novidade para você. Posso te contar os detalhes?'); // sem {nome}
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    const c11 = p.locator('[data-testid=camada][data-camada="11"]');
    const pontos = async () => Number(await p.locator('[data-testid=risco-pontos]').innerText());
    const nivel = () => p.locator('[data-testid=risco-nivel]').innerText();
    ok('A Camada 11 é sempre ativa e mostra o painel de risco', (await c11.getAttribute('data-estado')) === 'sempre' && (await p.locator('[data-testid=painel-risco]').count()) === 1 && !(await c11.innerText()).includes('Em breve'));
    const base = await pontos();
    ok('O risco aparece em pontos de 100 (não em porcentagem) e com a faixa', base >= 0 && base <= 100 && ['Seguro', 'Médio', 'Alto'].includes(await nivel()) && !/%\s*(de risco|\()/.test(await p.locator('[data-testid=painel-risco]').innerText().then((t) => t.replace('0% de bloqueio', ''))));
    ok('Os fatores aparecem com os pontos e o que fazer: número novo (15), sem {nome} (5) e poucos textos', (await p.locator('[data-fator=numero-novo]').innerText()).includes('+15') && (await p.locator('[data-fator=sem-nome]').innerText()).includes('+5') && (await p.locator('[data-fator=textos]').count()) === 1);
    const camadasAtivas = async () => Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]);

    // Mexer na configuração muda o score
    await p.locator('[data-testid=camada][data-camada="14"] > div input[type=checkbox]').first().uncheck(); await espera(400);
    ok('Desligar o cancelamento soma 15 pontos', (await pontos()) === base + 15 && (await p.locator('[data-fator=sem-cancelamento]').count()) === 1);
    await p.locator('[data-testid=camada][data-camada="14"] > div input[type=checkbox]').first().check(); await espera(300);
    await p.locator('[data-modo=RAPIDO]').click(); await espera(400);
    ok('O modo Rápido soma 10 pontos', (await pontos()) === base + 10);
    await p.locator('[data-modo=CONSERVADOR]').click(); await espera(300);
    ok('Voltar ao Conservador volta o score', (await pontos()) === base);

    // Risco Alto: tudo ruim ao mesmo tempo trava o envio
    await p.locator('[data-modo=RAPIDO]').click();
    await p.locator('[data-testid=camada][data-camada="14"] > div input[type=checkbox]').first().uncheck(); await espera(500);
    ok('Com vários fatores o risco passa de 70 e a faixa vira Alto, com o aviso de trava', (await pontos()) > 70 && (await nivel()) === 'Alto' && (await p.locator('[data-testid=risco-aviso-alto]').count()) === 1, `${await pontos()} pontos`);
    await p.screenshot({ path: `${OUT}/etapa70-risco-alto.png`, fullPage: true });
    await p.click('button:has-text("Avançar")'); await espera(600);
    ok('Avançar fica bloqueado com a explicação do risco alto (não há botão de forçar)', (await p.locator('text=/Risco de bloqueio alto/').count()) >= 1 && (await p.locator('[role=tab][aria-selected=true]:has-text("Antibloqueio")').count()) === 1 && (await p.locator('button:has-text("Forçar")').count()) === 0);

    // Volta para Médio/Seguro: libera
    await p.locator('[data-testid=camada][data-camada="14"] > div input[type=checkbox]').first().check();
    await p.locator('[data-modo=CONSERVADOR]').click(); await espera(500);
    ok('Reduzindo os itens, o risco baixa e deixa de ser Alto', (await nivel()) !== 'Alto');
    await p.click('button:has-text("Avançar")'); await espera(900);
    await p.screenshot({ path: `${OUT}/etapa70-depois-avancar.png`, fullPage: false });
    ok('Com risco que não é Alto o Avançar libera a Prévia|envio, que mostra o risco', (await p.locator('[data-testid=higienizacao]').count()) === 1 && /Risco de bloqueio \(Camada 11\)/i.test(await p.locator('body').innerText()));
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); sql(`update "WhatsappSessao" set "primeiraConexaoEm"=now() - interval '20 days' where id='${ANA}'`); if (!tinha) sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
