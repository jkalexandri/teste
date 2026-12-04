// SDR Etapa 5C: exportar CSV (só dono, com filtros) e Pausar/Retomar Ação.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa94-sdr-csv-pausar.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const sdrAntes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
const permAntes = sql(`select array_to_string(permissoes, ',') from "Usuario" where id='${ANA}'`);
async function entrar(b, email, senha, modulo = 'Módulo Business') {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click(`text=${modulo}`); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
const limpar = () => { sql(`delete from "SdrAcao" where id like 't94-%'`); sql(`delete from "SdrScript" where id like 't94-%'`); };
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`update "Usuario" set permissoes = array_append(array_remove(permissoes,'sdr'),'sdr') where id='${ANA}'`);
  sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t94-script','${EMP}','${ADM}','T94 Script','Passo 1','ATIVO',now())`);
  sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId",status) values ('t94-acao','${EMP}','${ADM}','T94 Acao','t94-script','ATIVA')`);
  const lead = (id, nome, tel, usuario, status, resp) => sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,status,"ultimaRespostaCliente","atualizadoEm") values ('${id}','${EMP}','${usuario}','t94-acao','${nome}','${tel}','${status}','${resp}',now())`);
  lead('t94-l1', 'Lead Um', '11966660001', ANA, 'INTERESSADO', 'Quero saber mais');
  lead('t94-l2', '=Lead Perigoso', '11966660002', ADM, 'EM_CONVERSA', '=HYPERLINK("x")');
  const b = await chromium.launch();
  try {
    const p = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await p.goto(BASE + '/sdr/leads?acao=t94-acao'); await espera(1500);
    ok('Dono vê o botão Exportar CSV', (await p.locator('[data-testid=exportar-csv]').count()) === 1);
    const href = await p.locator('[data-testid=exportar-csv]').getAttribute('href');
    ok('O link do CSV leva o filtro da tela', /acao=t94-acao/.test(String(href)), String(href));
    const r = await p.evaluate(async (h) => { const x = await fetch(h); return { status: x.status, tipo: x.headers.get('content-type'), disp: x.headers.get('content-disposition'), corpo: await x.text() }; }, href);
    ok('CSV baixa com tipo e nome certos', r.status === 200 && /text\/csv/.test(r.tipo) && /leads-sdr-\d{4}-\d{2}-\d{2}\.csv/.test(r.disp), r.disp);
    const linhas = r.corpo.replace(/^﻿/, '').trim().split('\r\n');
    ok('CSV tem cabeçalho e as 2 linhas do filtro', linhas.length === 3 && linhas[0].startsWith('"Nome";"Telefone";"Status"'), String(linhas.length));
    ok('Valor que começa com = ganha apóstrofo (sem fórmula na planilha)', r.corpo.includes(`"'=Lead Perigoso"`) && r.corpo.includes(`"'=HYPERLINK(""x"")"`));
    ok('CSV traz telefone com DDI 55 e status em português', r.corpo.includes('"5511966660001"') && r.corpo.includes('"Interessado"'));
    ok('Exportar registra no Log', Number(sql(`select count(*) from "Log" where tipo='SDR' and texto like 'Exportou % lead(s) do SDR em CSV' and "criadoEm" > now() - interval '2 minutes'`)) >= 1);
    const filtrado = await p.evaluate(async () => (await (await fetch('/sdr/leads/csv?acao=t94-acao&status=INTERESSADO')).text()));
    ok('Filtro por status vale no CSV (só 1 lead)', filtrado.replace(/^﻿/, '').trim().split('\r\n').length === 2);

    // Pausar / Retomar
    await p.goto(BASE + '/sdr/acoes'); await espera(1500);
    const linhaAcao = p.locator('[data-testid="acao-T94 Acao"]');
    await linhaAcao.locator('[data-testid=pausar-acao]').click(); await espera(1500);
    ok('Pausar muda o status para Pausada no banco', sql(`select status from "SdrAcao" where id='t94-acao'`) === 'PAUSADA');
    ok('A lista mostra Pausada e o botão vira Retomar', /Pausada/.test(await linhaAcao.locator('[data-testid=status]').innerText()) && (await linhaAcao.locator('[data-testid=retomar-acao]').count()) === 1);
    await p.screenshot({ path: OUT + '/sdr-acoes-pausada.png' });
    await linhaAcao.locator('[data-testid=retomar-acao]').click(); await espera(1500);
    ok('Retomar volta para Ativa', sql(`select status from "SdrAcao" where id='t94-acao'`) === 'ATIVA');

    // Membro: sem CSV e sem pausar
    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    await ana.goto(BASE + '/sdr/leads'); await espera(1500);
    ok('Membro não vê o botão Exportar CSV', (await ana.locator('[data-testid=exportar-csv]').count()) === 0);
    const st = await ana.evaluate(async () => (await fetch('/sdr/leads/csv')).status);
    ok('Membro recebe 403 ao tentar baixar o CSV pelo endereço', st === 403, String(st));
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    limpar();
    sql(`update "Usuario" set permissoes=string_to_array('${permAntes}', ',') where id='${ANA}'`);
    sql(sdrAntes ? `update "Empresa" set "sdrAte"='${sdrAntes}' where id='${EMP}'` : `update "Empresa" set "sdrAte"=null where id='${EMP}'`);
    await b.close();
  }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
