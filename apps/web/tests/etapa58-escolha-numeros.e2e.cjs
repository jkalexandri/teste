// Teste de ponta a ponta da decisão #227 (antibloqueio, Etapa 1): escolha dos números com aquecimento, limite do dia e pausa de 30 min.
// Uso: node apps/web/tests/etapa58-escolha-numeros.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const EMP = sql(`select "empresaId" from "Usuario" where id='${ANA}'`);
const EXTRAS = ['t58-b', 't58-c', 't58-d', 't58-e', 't58-f'];
const limpar = () => {
  sql(`delete from "Envio" where "campanhaId"='t58-camp'`); sql(`delete from "Campanha" where id='t58-camp' or assunto like 'T58 %'`);
  sql(`delete from "WhatsappSessao" where id in (${EXTRAS.map((i) => `'${i}'`).join(',')})`);
};
// Marca o último envio de um número há `seg` segundos
let contador = 0;
const usadoHa = (sessao, seg, n = 1) => { sql(`delete from "Envio" where "campanhaId"='t58-camp' and "sessaoId"='${sessao}'`); for (let i = 0; i < n; i++) sql(`insert into "Envio"(id,"campanhaId",telefone,status,"sessaoId","enviadoEm","criadoEm") values ('t58-${sessao}-${i}-${contador}','t58-camp','55119${String(10000000 + (++contador)).slice(1)}','ENVIADO','${sessao}', now() - interval '${seg} seconds', now())`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  sql(`insert into "Campanha"(id,"usuarioId","empresaId",assunto,mensagem,status,"atualizadoEm") values ('t58-camp','${ANA}','${EMP}','T58 Antiga','x','CONCLUIDA',now())`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511940958380', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', numero='5511940958380', "primeiraConexaoEm"=now() - interval '20 days'`);
  const dados = [['t58-b', 5, '5511988882222', 1], ['t58-c', 0, '5521977773333', 2], ['t58-d', 30, '5531966664444', 3], ['t58-e', 20, '5541955555555', 4], ['t58-f', 20, '5551944446666', 5]];
  for (const [id, dias, num, ord] of dados) sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm",ordem,"atualizadoEm") values ('${id}','${ANA}','CONECTADO','${num}', now() - interval '${dias} days', ${ord}, now())`);
  usadoHa('t58-d', 12 * 60, 5); // usado há 12 min: faltam ~18
  usadoHa(ANA, 3600, 7); // enviou 7 hoje (há 1 h): disponível, com uso no dia
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(800);
    const cartoes = p.locator('[data-testid=cartao-numero]');
    ok('Mostra um card para cada número (6)', (await cartoes.count()) === 6);
    const card = (nome) => cartoes.filter({ hasText: nome });
    const principal = card('WhatsApp principal');
    const txtP = await principal.innerText();
    ok('Card mostra o telefone do número', /\(11\) 94095-8380|\+55/.test(txtP) || txtP.includes('94095-8380'), txtP.replace(/\s+/g, ' ').slice(0, 90));
    ok('Número antigo aparece como "Aquecido"', txtP.includes('Aquecido'));
    ok('Mostra o uso do dia (7 enviados hoje)', /7 \/ 200/.test(txtP.replace(/\s+/g, ' ')) || /7 \/ \d+/.test(txtP));
    ok('Número livre mostra "Disponível" em verde', (await principal.locator('[data-testid=disponivel]').count()) === 1);
    ok('Número novo (0 dias) aparece como "Novo" com limite de 20/dia', await (async () => { const x = (await cartoes.nth(2).innerText()).replace(/\s+/g, ' '); return x.includes('Novo') && /0 \/ 20/.test(x); })());
    ok('Número com 5 dias aparece como "Aquecendo" com limite de 50/dia', await (async () => { const x = (await card('WhatsApp 2').innerText()).replace(/\s+/g, ' '); return x.includes('Aquecendo') && /0 \/ 50/.test(x); })());

    // Pausa de 30 min
    const d = card('WhatsApp 4');
    ok('Número usado há 12 min: "Indisponível" em vermelho', (await d.locator('[data-testid=indisponivel]').count()) === 1);
    const resta = await d.locator('[data-testid=tempo-restante]').innerText();
    ok('Mostra o tempo restante real ("Disponível em 18 min")', /Disponível em (17|18) min/.test(resta), resta);
    ok('O checkbox do número indisponível fica desabilitado', await d.locator('input[type=checkbox]').isDisabled());
    await d.hover(); await espera(300);
    ok('Tooltip explica a pausa de 30 min', await d.locator('[role=tooltip]').isVisible() && /há menos de 30 min/.test(await d.locator('[role=tooltip]').innerText()));
    await p.screenshot({ path: `${OUT}/etapa58-numeros.png`, fullPage: true });

    // Máximo de 4 (5 números livres)
    const marcados = await cartoes.locator('input[type=checkbox]:checked').count();
    ok('Marca sozinho até 4 números livres', marcados === 4, String(marcados));
    const desmarcadosLivres = cartoes.filter({ has: p.locator('[data-testid=disponivel]') }).locator('input[type=checkbox]:not(:checked)');
    ok('O 5º número livre fica desabilitado (máximo 4)', (await desmarcadosLivres.count()) === 1 && await desmarcadosLivres.first().isDisabled());

    // Libera sozinho quando o tempo zera (sem recarregar a página)
    usadoHa('t58-d', 30 * 60 - 6, 1);
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(800); await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(600);
    const d2 = p.locator('[data-testid=cartao-numero]').filter({ hasText: 'WhatsApp 4' });
    const t1 = await d2.locator('[data-testid=tempo-restante]').innerText();
    ok('Pouco antes do fim mostra a contagem em segundos', /Disponível em \d+ s/.test(t1), t1);
    let liberou = false; for (let i = 0; i < 30; i++) { if ((await d2.locator('[data-testid=disponivel]').count()) === 1) { liberou = true; break; } await espera(500); }
    ok('Quando o tempo zera, o card fica "Disponível" sozinho', liberou);

    // Todos em pausa
    for (const id of [ANA, 't58-b', 't58-c', 't58-d', 't58-e', 't58-f']) usadoHa(id, 5 * 60, 1);
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(800); await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(600);
    ok('Todos em pausa: aviso vermelho no topo', /Todos os números estão em pausa de 30 min/.test(await p.locator('[data-testid=todos-em-pausa]').innerText()));
    ok('Nenhum checkbox pode ser marcado', (await p.locator('[data-testid=cartao-numero] input[type=checkbox]:enabled').count()) === 0);
    await p.screenshot({ path: `${OUT}/etapa58-todos-em-pausa.png`, fullPage: true });
    await p.click('[role=tab]:has-text("Prévia|envio")'); await espera(800);
    ok('Prévia: "Iniciar disparo" fica desativado e explica', (await p.locator('button:has-text("Iniciar disparo")').isDisabled()) && (await p.locator('[data-testid=previa-em-pausa]').count()) === 1);
  } finally { limpar(); sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
