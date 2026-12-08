// Conversas IA dentro do SDR: só acompanhar e parar a IA (v1.177.0, decisão #361).
// Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const U = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const EMP = sql(`select "empresaId" from "Usuario" where id='${U}'`);
const antes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
const limpar = () => { sql(`delete from "SdrAcao" where id='t133-ac'`); sql(`delete from "SdrScript" where id='t133-sc'`); };
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t133-sc','${EMP}','${U}','T133','Passo 1','ATIVO',now())`);
  sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId",status) values ('t133-ac','${EMP}','${U}','T133 Acao','t133-sc','ATIVA')`);
  sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,status,"atualizadoEm") values ('t133-l1','${EMP}','${U}','t133-ac','Maria Conversa','11977770001','EM_CONVERSA',now())`);
  sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,status,"atualizadoEm") values ('t133-l2','${EMP}','${U}','t133-ac','Sem Mensagem','11977770002','AGUARDANDO',now())`);
  sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem,entrega) values ('t133-m1','t133-l1','IA','Quer algo para morar ou investir?',2)`);
  sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem) values ('t133-m2','t133-l1','CLIENTE','Investir')`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1400, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'admin-empresa@empresaexemplo.com.br'); await p.fill('#senha', 'Admin@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/sdr/conversas', { waitUntil: 'networkidle' }); await espera(800);
    ok('O menu do SDR tem "Conversas IA" depois de Configurações', (await p.locator('a[href="/sdr/conversas"]').count()) >= 1);
    ok('A tela abre', (await p.locator('[data-testid=area-conversas-sdr]').count()) === 1);
    ok('Lista só leads com conversa', (await p.locator('[data-testid=conversa-sdr-item]').filter({ hasText: 'Maria Conversa' }).count()) === 1 && (await p.locator('[data-testid=conversa-sdr-item]').filter({ hasText: 'Sem Mensagem' }).count()) === 0);
    await p.locator('[data-testid=conversa-sdr-item]').filter({ hasText: 'Maria Conversa' }).first().click(); await espera(1200);
    ok('Abre a conversa com as duas mensagens', (await p.locator('[data-testid=msg-sdr-conversa]').count()) === 2);
    ok('Não há caixa de escrever (só acompanhamento)', (await p.locator('textarea').count()) === 0);
    ok('Mostra "Assumir conversa"', (await p.locator('[data-testid=assumir-sdr]').count()) === 1);
    await p.click('[data-testid=assumir-sdr]'); await espera(1800);
    ok('Assumir pausa a IA no banco', sql(`select "iaPausada" from "SdrLead" where id='t133-l1'`) === 't');
    ok('Aparece o aviso de IA pausada', (await p.locator('[data-testid=aviso-pausa-sdr]').count()) === 1);
    ok('Aparece "Devolver para a IA"', (await p.locator('[data-testid=devolver-ia-sdr]').count()) === 1);
    await p.goto(BASE + '/sdr/conversas?ver=pausadas', { waitUntil: 'networkidle' }); await espera(800);
    ok('O filtro "IA pausada" lista a conversa', (await p.locator('[data-testid=ia-pausada-lista]').count()) === 1);
    await p.goto(BASE + '/sdr/conversas?lead=t133-l1', { waitUntil: 'networkidle' }); await espera(800);
    await p.click('[data-testid=devolver-ia-sdr]'); await espera(1800);
    ok('Devolver religa a IA', sql(`select "iaPausada" from "SdrLead" where id='t133-l1'`) === 'f');
    await p.goto(BASE + '/sdr/conversas?q=Maria', { waitUntil: 'networkidle' }); await espera(800);
    ok('A busca por nome acha a conversa', (await p.locator('[data-testid=conversa-sdr-item]').count()) === 1);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 300)); }
  finally { limpar(); sql(`update "Empresa" set "sdrAte"=${antes ? `'${antes}'` : 'null'} where id='${EMP}'`); await b.close(); }
  console.log(res.join('\n')); console.log(`\nResultado: ${res.filter((r) => r.startsWith('PASSOU')).length} passaram, ${res.filter((r) => r.startsWith('FALHOU')).length} falharam`);
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
