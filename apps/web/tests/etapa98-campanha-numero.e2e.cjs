// Número de WhatsApp usado na campanha, nas listas (decisão #278).
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa98-campanha-numero.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const EMP = sql(`select "empresaId" from "Usuario" where id='${U}'`);
const principalAntes = sql(`select count(*) from "WhatsappSessao" where id='${U}'`);
const limpar = () => { sql(`delete from "Campanha" where id like 't98-%'`); sql(`delete from "WhatsappSessao" where id='t98-extra'`); if (principalAntes === '0') sql(`delete from "WhatsappSessao" where id='${U}'`); };
(async () => {
  limpar();
  const antes = principalAntes === '1' ? sql(`select coalesce(numero,'')||'|'||apelido from "WhatsappSessao" where id='${U}'`) : null;
  if (principalAntes === '0') sql(`insert into "WhatsappSessao"(id,"usuarioId",numero,apelido,status,"atualizadoEm") values ('${U}','${U}','5511932849999','Vendas','CONECTADO',now())`);
  else sql(`update "WhatsappSessao" set numero='5511932849999', apelido='Vendas' where id='${U}'`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",numero,apelido,status,"atualizadoEm") values ('t98-extra','${U}','5511988887777','','CONECTADO',now())`);
  sql(`insert into "Campanha"(id,"usuarioId","empresaId",status,assunto,sessoes,"atualizadoEm") values ('t98-andamento','${U}','${EMP}','EM_ANDAMENTO','T98 Andamento','{}',now())`);
  sql(`insert into "Campanha"(id,"usuarioId","empresaId",status,assunto,sessoes,"atualizadoEm") values ('t98-pausada','${U}','${EMP}','PAUSADA','T98 Pausada','{${U},t98-extra}',now())`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual'); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/campanhas?aba=em-andamento'); await p.waitForSelector('text=T98 Andamento');
    const linha = p.locator('tr:has-text("T98 Andamento")');
    ok('Em andamento: coluna WhatsApp mostra o número principal com apelido', /\+55 \(11\) 93284-9999 \(Vendas\)/.test(await linha.locator('[data-testid=campanha-numeros]').innerText()));
    ok('A tabela tem o cabeçalho WhatsApp', (await p.locator('th:has-text("WhatsApp")').count()) === 1);
    await p.screenshot({ path: `${OUT}/campanha-numero.png` });
    await p.goto(BASE + '/campanhas?aba=pausada'); await p.waitForSelector('text=T98 Pausada');
    const t = await p.locator('article[data-campanha="T98 Pausada"] [data-testid=campanha-numeros]').innerText();
    ok('Pausada (rodízio): mostra os dois números', /93284-9999 \(Vendas\)/.test(t) && /98888-7777/.test(t), t);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 200)); }
  finally {
    if (antes !== null) { const [n, a] = antes.split('|'); sql(`update "WhatsappSessao" set numero=${n ? `'${n}'` : 'null'}, apelido='${a}' where id='${U}'`); }
    limpar(); await b.close();
  }
  console.log(res.join('\n'));
})();
