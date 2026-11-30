// Teste de ponta a ponta da decisão #209: Campanhas em andamento atualiza o progresso e "Enviados / Fila" sozinho (tempo real).
// Uso: node apps/web/tests/etapa47-campanhas-tempo-real.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await espera(300); } return false; };
(async () => {
  const USU = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
  sql(`delete from "Campanha" where assunto='T47 Tempo real'`);
  sql(`insert into "Campanha"(id,"usuarioId",assunto,mensagem,status,"totalLeads","iniciadaEm","atualizadoEm") values ('t47-camp','${USU}','T47 Tempo real','Oi','EM_ANDAMENTO',10,now(),now())`);
  for (let i = 0; i < 10; i++) sql(`insert into "Envio"(id,"campanhaId",telefone,nome,status,ordem) values ('t47-e${i}','t47-camp','55119900000${i}0','T47 ${i}','PENDENTE',${i})`);
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 1300, height: 900 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=em-andamento'); await espera(1500);
    const linha = p.locator('tr', { hasText: 'T47 Tempo real' });
    ok('A campanha aparece em andamento com 0 enviados e 10 na fila', /0 \/ 10/.test(await linha.innerText()));
    // O worker de envios está desligado no teste: mexemos nos envios direto no banco, como o motor faz
    sql(`update "Envio" set status='ENVIADO' where "campanhaId"='t47-camp' and ordem < 4`);
    ok('Sem recarregar a página, "Enviados / Fila" passa para 4 / 6 sozinho', await ate(async () => /4 \/ 6/.test(await linha.innerText())), await linha.innerText().then((t) => t.replace(/\s+/g, ' ')));
    ok('O percentual da barra acompanha (40%)', /40%/.test(await linha.innerText()));
    sql(`update "Envio" set status='ENVIADO' where "campanhaId"='t47-camp'`);
    ok('Quando termina de enviar, o progresso chega a 100% sozinho', await ate(async () => /100%/.test(await linha.innerText()) && /10 \/ 0/.test(await linha.innerText())));
    // A contagem das abas também se atualiza
    sql(`update "Campanha" set status='CONCLUIDA', "concluidaEm"=now() where id='t47-camp'`);
    ok('A campanha sai de "Em andamento" sozinha ao concluir', await ate(async () => (await p.locator('tr', { hasText: 'T47 Tempo real' }).count()) === 0));
    ok('A contagem da aba "Em andamento" se atualiza', await ate(async () => /Em andamento\s*\(0\)/.test(await p.locator('[role=tablist], nav, main').first().innerText() + await p.locator('body').innerText())), (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300));
    await c.close();
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally { sql(`delete from "Campanha" where id='t47-camp'`); await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
