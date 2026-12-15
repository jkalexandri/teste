// Teste de ponta a ponta da decisão #228 (antibloqueio, Etapa 2): lista das 14 camadas com "i" e resumo.
// Uso: node apps/web/tests/etapa59-camadas-antibloqueio.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T59 %'`); sql(`delete from "WhatsappSessao" where id like 't59-%'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511940958380', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm",ordem,"atualizadoEm") values ('t59-b','${ANA}','CONECTADO','5511988882222', now() - interval '20 days', 1, now())`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T59 Camadas'); await p.selectOption('#produto-campanha', '__sem_vinculo'); await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(800);
    const camadas = p.locator('[data-testid=camada]');
    ok('Mostra as 14 camadas, uma embaixo da outra', (await camadas.count()) === 14);
    ok('Cada camada tem o seu nome numerado', (await camadas.nth(0).innerText()).includes('Camada 1 — Variação Semântica') && (await camadas.nth(13).innerText()).includes('Camada 14 — Opção de Cancelamento'));
    ok('Cada camada tem o indicador de impacto', (await camadas.locator('text=/Impacto (alto|médio)/').count()) === 14);
    ok('Não mostra porcentagem de "perfeição" nas camadas', !/\d+%\s*\(?i/.test(await p.locator('[data-testid=camadas-protecao]').innerText()));

    // Estados honestos
    const emBreve = await p.locator('[data-testid=camada][data-estado=breve]').count();
    ok('Todas as 14 camadas já são reais: nenhuma aparece como "Em breve" (#240)', emBreve === 0 && (await camadas.nth(10).innerText()).includes('Sempre ativa'));
    ok('A Camada 11 (score de risco) é sempre ativa: marcada e travada', (await camadas.nth(10).locator('input').isDisabled()) && (await camadas.nth(10).locator('input').isChecked()));
    ok('Camadas do sistema aparecem "Sempre ativa" e não se desligam (3, 5, 7, 9, 10, 11, 12 — a 10 entrou em #346/#406)', (await p.locator('[data-testid=camada][data-estado=sempre]').count()) === 7 && (await camadas.nth(4).locator('input').isDisabled()) && (await camadas.nth(4).locator('input').isChecked()));
    ok('Rotação (4) fica ativa porque há 2 números marcados', (await camadas.nth(3).locator('input').isChecked()) && /Ativa/.test(await camadas.nth(3).innerText()));

    // O "i" e o tooltip
    const i3 = camadas.nth(7).locator('[data-testid=camada-i]');
    ok('O "i" existe e é pequeno (menos de 20 px)', await i3.evaluate((e) => e.getBoundingClientRect().width < 20));
    ok('O tooltip não aparece antes de passar o mouse', (await p.locator('[data-testid=camada-tooltip]').count()) === 0);
    await i3.hover(); await espera(300);
    const tip = await p.locator('[data-testid=camada-tooltip]').innerText();
    ok('Passar o mouse no "i" mostra o tooltip da camada', /embaralha a ordem dos leads/.test(tip), tip.slice(0, 60));
    ok('Tooltip com fundo escuro e texto branco', await p.locator('[data-testid=camada-tooltip]').evaluate((e) => { const c = getComputedStyle(e); return c.color === 'rgb(255, 255, 255)' && /rgb\(20, 28, 24\)/.test(c.backgroundColor); }));
    await p.screenshot({ path: `${OUT}/etapa59-camadas.png`, fullPage: true });
    await p.mouse.move(5, 5); await espera(300);
    ok('Ao tirar o mouse, o tooltip some', (await p.locator('[data-testid=camada-tooltip]').count()) === 0);
    await camadas.nth(11).locator('[data-testid=camada-i]').hover(); await espera(300);
    ok('O tooltip do monitoramento NÃO promete detecção em tempo real de bloqueio', /não prometemos detecção em tempo real/.test(await p.locator('[data-testid=camada-tooltip]').innerText()));
    await p.mouse.move(5, 5);

    // Chaves reais
    const inicio = Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]);
    ok('Resumo: números 2 de 2 (sem limite de 4, #406) e camadas ativas coerentes (10: as camadas 1, 2 e 6 ligadas mas sem o que alternar não contam, #236; a 11 é sempre ativa, #240)', (await p.locator('[data-testid=resumo-numeros]').innerText()) === '2 de 2' && inicio === 10, String(inicio));
    ok('Resumo mostra o nível (Médio) sem porcentagem', (await p.locator('[data-testid=resumo-nivel]').innerText()) === 'Médio');
    ok('Resumo não promete 0% de bloqueio', /Nenhum sistema garante 0% de bloqueio/.test(await p.locator('[data-testid=resumo-protecao]').innerText()));
    await camadas.nth(12).locator('input').check(); await espera(300); // 13 Data e hora
    ok('Ligar a camada 13 sobe a contagem e a camada fica marcada (a opção "Incluir data e hora" agora vive dentro dela, #234)', Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]) === inicio + 1 && (await camadas.nth(12).locator('input').isChecked()));
    await camadas.nth(13).locator('input').uncheck(); await espera(300); // 14 Cancelamento
    ok('Desligar a camada 14 mostra o aviso amarelo de risco', (await p.locator('[data-testid=aviso-sem-cancelamento]').count()) === 1 && /aumenta muito/.test(await p.locator('[data-testid=aviso-sem-cancelamento]').innerText()));
    ok('Desligar a camada 14 reduz a contagem', Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]) === inicio);
    await espera(2500);
    ok('A escolha das camadas é salva sozinha no rascunho', sql(`select "incluirDataHora"::text||'|'||descadastro::text from "Campanha" where assunto like 'T59 %'`) === 'true|false');
    await p.reload(); await espera(1500);
    ok('Ao voltar, as camadas continuam como estavam', (await p.locator('[data-testid=camada]').nth(12).locator('input').isChecked()) && !(await p.locator('[data-testid=camada]').nth(13).locator('input').isChecked()));
    // Rotação some com 1 número
    await p.locator('[data-testid=cartao-numero] input[type=checkbox]:checked').last().uncheck(); await espera(400);
    ok('Com 1 número só, a Rotação (4) deixa de contar', !(await p.locator('[data-testid=camada]').nth(3).locator('input').isChecked()) && (await p.locator('[data-testid=resumo-numeros]').innerText()) === '1 de 2');
    await p.screenshot({ path: `${OUT}/etapa59-resumo.png`, fullPage: true });
  } finally { limpar(); sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
