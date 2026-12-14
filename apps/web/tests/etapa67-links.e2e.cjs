// Teste da decisão #237: Camada 6 — links alternados com o marcador {link}.
// Requer: site em http://localhost:3005 e Postgres com seed.
// Uso: node apps/web/tests/etapa67-links.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T67 %'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const tinha = sql(`select count(*) from "WhatsappSessao" where id='${ANA}'`) === '1';
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511999990000', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T67 Links'); await p.selectOption('#produto-campanha', '__sem_vinculo');
    await p.fill('#msg', 'Oi {nome}, tudo bem? Temos uma condição especial neste mês. Posso te contar os detalhes?');
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    const dbc = (q) => sql(`select ${q} from "Campanha" where assunto='T67 Links'`);
    const novo = p.locator('[data-testid=link-novo]'); const add = p.locator('[data-testid=link-adicionar]'); const itens = p.locator('[data-testid=link-item]');
    const contagem = async () => Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]);
    const toast = (t) => p.locator(`[role=status]:has-text("${t}")`).first().waitFor({ timeout: 6000 }).then(() => true, () => false);

    ok('O painel de links existe, com 0 de 5', (await p.locator('[data-testid=painel-links]').count()) === 1 && /0 de 5 links/.test(await p.locator('[data-testid=painel-links]').innerText()));
    // Links inválidos e repetidos
    await novo.fill('http://sem-seguranca.com'); await add.click();
    ok('Link sem https:// é recusado com aviso', await toast('Link inválido') && (await itens.count()) === 0);
    await novo.fill('https://loja.com.br/oferta-1'); await add.click();
    ok('Link válido entra na lista e o campo limpa', (await itens.count()) === 1 && (await novo.inputValue()) === '');
    await novo.fill('HTTPS://LOJA.com.br/oferta-1'); await add.click();
    ok('Link repetido (mesmo com maiúsculas) é recusado', await toast('já está na lista') && (await itens.count()) === 1);

    // Links sem {link} na mensagem
    ok('Com link cadastrado e sem {link} na mensagem aparece o aviso amarelo', (await p.locator('[data-testid=aviso-link-sem-marcador]').count()) === 1);
    await p.locator('[data-testid=link-inserir]').click(); await espera(400);
    ok('“Inserir {link}” acrescenta o marcador à mensagem, tira o aviso e desativa o botão', (await p.locator('[data-testid=aviso-link-sem-marcador]').count()) === 0 && await p.locator('[data-testid=link-inserir]').isDisabled());
    ok('O marcador fica gravado na mensagem do rascunho', await ate(() => /\{link\}/.test(dbc('mensagem'))));

    // Contagem honesta: 1 link não varia; 2 links varia
    const c6 = p.locator('[data-testid=camada][data-camada="6"]');
    ok('Com 1 link e nenhuma imagem extra a Camada 6 está ligada mas não conta', (await c6.locator('[data-testid=selo-sem-variacao]').count()) === 1);
    const antes = await contagem();
    await novo.fill('https://loja.com.br/oferta-2'); await add.click();
    ok('Com 2 links a Camada 6 passa a contar', await ate(async () => (await c6.locator('[data-testid=selo-sem-variacao]').count()) === 0 && (await contagem()) === antes + 1));

    // Prévia real troca o marcador
    const previa = await p.locator('[data-testid=previa-real]').innerText();
    ok('A Prévia real mostra o link no lugar do {link}', /https:\/\/loja\.com\.br\/oferta-/.test(previa) && !/\{link\}/.test(previa));
    await p.screenshot({ path: `${OUT}/etapa67-links.png`, fullPage: true });

    // Limite de 5 e gravação
    for (const n of [3, 4, 5]) { await novo.fill(`https://loja.com.br/oferta-${n}`); await add.click(); }
    ok('Chega a 5 links e o campo trava', (await itens.count()) === 5 && await novo.isDisabled() && await add.isDisabled());
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    ok('Os 5 links ficam gravados no rascunho, na ordem', await ate(() => sql(`select array_to_string(links, ',') from "Campanha" where assunto='T67 Links'`) === [1, 2, 3, 4, 5].map((n) => `https://loja.com.br/oferta-${n}`).join(',')));
    await p.reload({ waitUntil: 'networkidle' }); await espera(800);
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    ok('Depois de recarregar os 5 links continuam lá', (await itens.count()) === 5);

    // {link} sem links: aviso vermelho e pendência que bloqueia o Avançar
    for (let i = 0; i < 5; i++) await itens.first().locator('[data-testid=link-remover]').click();
    await espera(400);
    ok('Com {link} na mensagem e sem links aparece o aviso vermelho', (await p.locator('[data-testid=aviso-marcador-sem-link]').count()) === 1);
    await p.click('button:has-text("Avançar")'); await espera(600);
    ok('Avançar fica bloqueado com a explicação (campanha não inicia com {link} sem links)', (await p.locator('text=/nenhum link foi cadastrado/').count()) >= 1 && (await p.locator('[role=tab][aria-selected=true]:has-text("Antibloqueio")').count()) === 1);

    // 1 link para muitos leads: o aviso só existe com mais de 500 leads
    await novo.fill('https://loja.com.br/unico'); await add.click(); await espera(300);
    const leads = Number(sql(`select count(*) from "Lead" where "usuarioId"='${ANA}' and ativo`));
    ok(`Aviso de 1 link só aparece com mais de 500 leads (a Ana tem ${leads})`, (await p.locator('[data-testid=aviso-poucos-links]').count()) === (leads > 500 ? 1 : 0));

  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); if (!tinha) sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
