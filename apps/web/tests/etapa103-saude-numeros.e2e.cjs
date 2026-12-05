// Saúde dos números no Dashboard (decisão #295): no lugar de "Próximos na fila"; com 4 WhatsApps, um bloco compacto para cada número.
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa103-saude-numeros.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const EMP = sql(`select "empresaId" from "Usuario" where id='${U}'`);
const principalAntes = sql(`select count(*) from "WhatsappSessao" where id='${U}'`);
const limpar = () => {
  sql(`delete from "Campanha" where id like 't103-%'`);
  sql(`delete from "WhatsappSessao" where id like 't103-%'`);
  if (principalAntes === '0') sql(`delete from "WhatsappSessao" where id='${U}'`);
};
const sessao = (id, apelido, numero, ordem) => sql(`insert into "WhatsappSessao"(id,"usuarioId",numero,apelido,status,ordem,"atualizadoEm") values ('${id}','${U}','${numero}','${apelido}','CONECTADO',${ordem},now())`);
const envios = (n, pref, sessaoId, qtd, status, motivo) => sql(`insert into "Envio"(id,"campanhaId",telefone,status,motivo,"sessaoId","enviadoEm","criadoEm") select '${pref}'||g,'t103-c','5511977'||lpad((g+${n}*1000)::text,6,'0'),'${status}',${motivo ? `'${motivo}'` : 'null'},${sessaoId ? `'${sessaoId}'` : 'null'},now()-interval '1 day',now()-interval '1 day' from generate_series(1,${qtd}) g`);
(async () => {
  limpar();
  if (principalAntes === '0') sessao(U, '', '5511932849999', 0); else sql(`update "WhatsappSessao" set numero='5511932849999', apelido='', ordem=0 where id='${U}'`);
  sessao('t103-s2', 'Campanhas', '5511937060513', 1); sessao('t103-s3', 'Vendas', '5511911112222', 2); sessao('t103-s4', 'Reserva', '5511933334444', 3);
  sql(`insert into "Campanha"(id,"usuarioId","empresaId",assunto,mensagem,status,"iniciadaEm","totalLeads","atualizadoEm") values ('t103-c','${U}','${EMP}','Campanha Saude','Olá','EM_ANDAMENTO',now(),100,now())`);
  envios(1, 't103-p-e-', null, 25, 'ENVIADO');   // principal: envios antigos sem número gravado + falhas → Ruim
  envios(2, 't103-p-f-', U, 10, 'FALHOU', 'erro');
  envios(3, 't103-2-e-', 't103-s2', 25, 'ENVIADO'); // chip 2: 25 enviados sem problema → Boa
  envios(4, 't103-3-e-', 't103-s3', 5, 'ENVIADO');  // chip 3: poucos envios → Poucos dados
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual'); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]');
    await p.waitForURL('**/dashboard', { timeout: 30000 });
    await p.waitForSelector('[data-testid=saude-numero]');
    ok('"Próximos na fila" não aparece mais no Dashboard', (await p.locator('text=Próximos na fila').count()) === 0);
    const linhas = p.locator('[data-testid=saude-chip]');
    ok('Saúde mostra os 4 WhatsApps, um bloco para cada', (await linhas.count()) === 4, String(await linhas.count()));
    const t = (i) => linhas.nth(i).innerText().then((x) => x.replace(/\s+/g, ' '));
    const [a, c2, c3, c4] = [await t(0), await t(1), await t(2), await t(3)];
    ok('1º é o WhatsApp principal, com o número e a saúde Ruim (falhas)', /WhatsApp principal/.test(a) && /9\.3284-9999|3284/.test(a) && /Ruim/.test(a), a);
    ok('principal conta também os envios antigos sem número gravado (25 enviados)', /25 enviados/.test(a));
    ok('2º (Campanhas): 25 enviados sem falhas, mas sem respostas = Atenção, e as 4 taxas', /Campanhas/.test(c2) && /Atenção/.test(c2) && /Falhas 0%/.test(c2) && /25 enviados/.test(c2) && /Respostas/.test(c2) && /Falhas/.test(c2) && /Sair/.test(c2) && /Sem WA/.test(c2), c2);
    ok('3º (Vendas) mostra "Poucos dados" e o aviso dos 20 envios', /Poucos dados/.test(c3) && /20 envios/.test(c3), c3);
    ok('4º (Reserva) sem envios: Poucos dados, 0 enviados', /Reserva/.test(c4) && /0 enviados/.test(c4), c4);
    // cabe no espaço: o cartão não passa da coluna nem faz a página rolar para o lado
    const caixa = await p.locator('[data-testid=saude-numero]').boundingBox();
    ok('os 4 blocos cabem no cartão, sem estourar a largura', caixa.x + caixa.width <= 1300 && !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${Math.round(caixa.width)} px`);
    await p.screenshot({ path: `${OUT}/dashboard-saude-4.png`, fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(BASE + '/dashboard'); await p.waitForSelector('[data-testid=saude-numero]');
    ok('celular: sem rolagem lateral', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await p.locator('[data-testid=saude-numero]').scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${OUT}/dashboard-saude-4-cel.png` });
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally { limpar(); await b.close(); }
  console.log(res.join('\n'));
})();
