// Painel de números do Dashboard do usuário e do Admin da Empresa (v1.180.0, decisão #365, modelo 1). Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const U = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Lead" where id like 't134-%'`); sql(`delete from "WhatsappSessao" where id like 't134-%'`); };
// lead(id, nome, status, temperatura, iaPausada, naoLidas, minutosEsperando, autorUltima)
const lead = (id, nome, status, temp, pausa, nl, min, autor = 'LEAD') => {
  sql(`insert into "Lead"(id,codigo,nome,telefone,status,qualificacao,"iaPausada","usuarioId","codigoUsuario","ultimaMensagemEm","naoLidas","atualizadoEm") values ('${id}','${id.toUpperCase()}','${nome}','1190000${id.slice(-4).replace(/\D/g, '0')}','${status}',${temp ? `'${temp}'` : 'null'},${pausa},'${U}','U',now() - ${min} * interval '1 minute',${nl},now())`);
  sql(`insert into "Mensagem"(id,"leadId",autor,texto,tipo,"criadoEm") values ('${id}-m','${id}','${autor}','Mensagem de ${nome}','texto',now() - ${min} * interval '1 minute')`);
};
(async () => {
  limpar();
  lead('t134-a1', 'Quente Antigo', 'QUALIFICADO', 'QUENTE', 'false', 2, 130);
  lead('t134-a2', 'Quente Recente', 'EM_CONVERSA', 'QUENTE', 'true', 1, 20);
  lead('t134-a3', 'Morno Esperando', 'EM_CONVERSA', 'MORNO', 'false', 0, 300);
  lead('t134-a4', 'Sem Temperatura', 'NOVO', null, 'false', 1, 500);
  lead('t134-a5', 'Ja Respondido', 'EM_CONVERSA', 'QUENTE', 'false', 0, 10, 'IA');   // última mensagem é da IA: fora da fila
  lead('t134-a6', 'Pediu Sair', 'PEDIU_SAIR', null, 'false', 0, 15);                 // fora da fila
  sql(`insert into "WhatsappSessao"(id,"usuarioId",numero,apelido,status,"conectadoEm","atualizadoEm") values ('t134-w1','${U}','5511911110000','Caiu','DESCONECTADO',now() - interval '1 day',now())`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1400, height: 1200 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard', { timeout: 30000 });
    await p.waitForSelector('[data-testid=central-trabalho]'); await espera(500);
    ok('A central de trabalho aparece', true);
    const n = async (t) => Number((await p.locator(`[data-testid=${t}] b`).first().innerText()).trim());
    ok('Quentes esperando = 2 (Quente Antigo e Quente Recente)', (await n('pend-quentes')) === 2);
    ok('Mostra há quanto tempo o quente mais antigo espera', /há 2 h/.test(await p.locator('[data-testid=pend-quentes]').innerText()), (await p.locator('[data-testid=pend-quentes]').innerText()).replace(/\n/g, ' '));
    ok('IA pausada = 1', (await n('pend-pausadas')) === 1);
    ok('Mensagens não lidas = 4 em 3 conversas', (await n('pend-naolidas')) === 4 && /em 3 conversas/.test(await p.locator('[data-testid=pend-naolidas]').innerText()));
    ok('WhatsApp desconectado aparece', (await n('pend-whatsapp')) === 1 && /Caiu/.test(await p.locator('[data-testid=pend-whatsapp]').innerText()));
    ok('Os blocos levam às Conversas IA', ((await p.locator('[data-testid=pend-quentes]').getAttribute('href')) || '') === '/conversas');
    ok('A faixa de números tem 5 indicadores', (await p.locator('[data-testid=faixa-numeros] > div').count()) === 5);
    ok('Funil: "Pediu para sair" aparece', /Pediu para sair/.test(await p.locator('[data-testid=cartao-funil]').innerText()));
    ok('O gráfico de linhas dos 7 dias aparece com 2 linhas', (await p.locator('[data-testid=grafico-7dias]:visible path').count()) === 2);
    ok('Campanhas, últimas respostas e saúde aparecem', (await p.locator('[data-testid=cartao-campanhas]').count()) === 1 && (await p.locator('[data-testid=cartao-ultimas]').count()) === 1 && (await p.locator('[data-testid=saude-numero]').count()) === 1);
    const ult = await p.locator('[data-testid=cartao-ultimas] li b').allTextContents();
    ok('Últimas respostas: 4 leads, um por lead', ult.length === 4, ult.join('|'));
    ok('Seletor de período com 3 opções', (await p.locator('[data-testid=seletor-periodo] a').count()) === 3);
    await p.click('[data-testid=seletor-periodo] >> text=30 dias'); await p.waitForURL('**periodo=30'); await p.waitForSelector('[data-testid=grafico-7dias]:visible');
    ok('Com 30 dias o título do gráfico muda', /Últimos 30 dias/.test(await p.locator('[data-testid=cartao-grafico]').innerText()));
    ok('Com 30 dias o gráfico segue com 2 linhas', (await p.locator('[data-testid=grafico-7dias]:visible path').count()) === 2);
    await p.goto(BASE + '/dashboard?periodo=7'); await p.waitForSelector('[data-testid=central-trabalho]');
    ok('Com 7 dias a faixa fala em 7 dias', /7 dias/.test(await p.locator('[data-testid=faixa-numeros]').innerText()));
    await p.goto(BASE + '/dashboard'); await p.waitForSelector('[data-testid=central-trabalho]');
    await p.screenshot({ path: `${OUT}/dashboard-central.png`, fullPage: true });
    await p.setViewportSize({ width: 400, height: 900 }); await espera(300);
    ok('No celular a página não rola para o lado', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await p.screenshot({ path: `${OUT}/dashboard-central-cel.png`, fullPage: true });
    // Admin da Empresa: soma da equipe, sem Abrir
    const c2 = await b.newContext({ viewport: { width: 1400, height: 1200 } }); const a = await c2.newPage();
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' }); await a.click('text=Módulo Business'); await a.fill('#email', 'admin-empresa@empresaexemplo.com.br'); await a.fill('#senha', 'Admin@12345678'); await a.click('button[type=submit]'); await a.waitForURL('**/dashboard', { timeout: 30000 });
    await a.waitForSelector('[data-testid=central-trabalho]'); await espera(500);
    ok('O Admin vê a equipe somada (2 quentes esperando)', Number((await a.locator('[data-testid=pend-quentes] b').first().innerText()).trim()) >= 2);
    ok('No Admin os blocos não são links de ação', (await a.locator('[data-testid=pend-quentes]').getAttribute('href')) === null);
    ok('O Admin não vê a saúde de número nem o botão Criar campanha', (await a.locator('[data-testid=saude-numero]').count()) === 0 && (await a.locator('text=Criar campanha').count()) === 0);
    await a.screenshot({ path: `${OUT}/dashboard-central-admin.png`, fullPage: true });
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally { limpar(); await b.close(); }
  console.log(res.join('\n')); console.log(`\nResultado: ${res.filter((r) => r.startsWith('PASSOU')).length} passaram, ${res.filter((r) => r.startsWith('FALHOU')).length} falharam`);
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
