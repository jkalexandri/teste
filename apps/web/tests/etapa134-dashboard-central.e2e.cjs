// Central de trabalho do Dashboard do usuário e do Admin da Empresa (v1.179.0, decisão #364). Requer: app em :3005 e Postgres com seed.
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
    const nomes = await p.locator('[data-testid=fila-item] b').allTextContents();
    ok('A fila mostra só quem espera resposta (sem IA já respondeu e sem pediu para sair)', !nomes.some((n) => /Respondido|Sair/.test(n)) && nomes.length >= 4, nomes.join(' | '));
    ok('Ordem: quente mais antigo, quente recente, morno, sem temperatura', nomes.slice(0, 4).join('|') === 'Quente Antigo|Quente Recente|Morno Esperando|Sem Temperatura', nomes.slice(0, 4).join('|'));
    ok('Abas com contagem', /Todos \((\d+)\)/.test(await p.locator('[data-testid=fila-aba-todos]').innerText()));
    await p.click('[data-testid=fila-aba-quentes]'); await espera(200);
    ok('Aba Quentes mostra só os 2 quentes', (await p.locator('[data-testid=fila-item]').count()) === 2);
    await p.click('[data-testid=fila-aba-pausadas]'); await espera(200);
    ok('Aba IA pausada mostra só o pausado', (await p.locator('[data-testid=fila-item]').count()) === 1 && /Quente Recente/.test(await p.locator('[data-testid=fila-item]').innerText()));
    await p.click('[data-testid=fila-aba-todos]');
    ok('O botão Abrir leva à conversa', ((await p.locator('[data-testid=fila-abrir]').first().getAttribute('href')) || '').startsWith('/conversas?lead='));
    ok('O gráfico de linhas dos 7 dias aparece com 2 linhas', (await p.locator('[data-testid=grafico-7dias]:visible path').count()) === 2);
    ok('A faixa de números tem 5 indicadores', (await p.locator('[data-testid=faixa-numeros] > div').count()) === 5);
    ok('O funil e as campanhas aparecem', (await p.locator('[data-testid=cartao-funil]').count()) === 1 && (await p.locator('[data-testid=cartao-campanhas]').count()) === 1);
    ok('A saúde do número continua no painel', (await p.locator('[data-testid=saude-numero]').count()) === 1);
    ok('Aviso de WhatsApp desconectado', (await p.locator('[data-testid=alerta-whatsapp]').count()) === 1);
    await p.screenshot({ path: `${OUT}/dashboard-central.png`, fullPage: true });
    await p.setViewportSize({ width: 400, height: 900 }); await espera(300);
    ok('No celular a página não rola para o lado', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await p.screenshot({ path: `${OUT}/dashboard-central-cel.png`, fullPage: true });
    // Admin da Empresa: soma da equipe, sem Abrir
    const c2 = await b.newContext({ viewport: { width: 1400, height: 1200 } }); const a = await c2.newPage();
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' }); await a.click('text=Módulo Business'); await a.fill('#email', 'admin-empresa@empresaexemplo.com.br'); await a.fill('#senha', 'Admin@12345678'); await a.click('button[type=submit]'); await a.waitForURL('**/dashboard', { timeout: 30000 });
    await a.waitForSelector('[data-testid=central-trabalho]'); await espera(500);
    const nomesA = await a.locator('[data-testid=fila-item] b').allTextContents();
    ok('O Admin vê a fila da equipe', nomesA.includes('Quente Antigo'), nomesA.slice(0, 4).join('|'));
    ok('No Admin o botão é "Ver" e aparece o nome do usuário', (await a.locator('[data-testid=fila-abrir]').first().innerText()) === 'Ver' && /Usuário:/.test(await a.locator('[data-testid=fila-item]').first().innerText()));
    ok('O Admin não vê a saúde de número nem o botão Reconectar', (await a.locator('[data-testid=saude-numero]').count()) === 0);
    await a.screenshot({ path: `${OUT}/dashboard-central-admin.png`, fullPage: true });
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally { limpar(); await b.close(); }
  console.log(res.join('\n')); console.log(`\nResultado: ${res.filter((r) => r.startsWith('PASSOU')).length} passaram, ${res.filter((r) => r.startsWith('FALHOU')).length} falharam`);
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
