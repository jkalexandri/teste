// SDR Etapa 5A: lista de leads, ficha com histórico, Abrir no WhatsApp e resultado (Comprou / Sem interesse / Desfazer).
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa92-sdr-leads.e2e.cjs <pasta-prints>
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
const limpar = () => { sql(`delete from "SdrAcao" where "empresaId"='${EMP}' and nome like 'T92 %'`); sql(`delete from "SdrScript" where "empresaId"='${EMP}' and nome like 'T92 %'`); };
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`update "Usuario" set permissoes = array_append(array_remove(permissoes,'sdr'),'sdr') where id='${ANA}'`);
  const script = sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t92-script','${EMP}','${ADM}','T92 Script','Passo 1',\\'ATIVO\\',now()) returning id`.replace(/\\'/g, "'"));
  sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId",status) values ('t92-acao','${EMP}','${ADM}','T92 Acao','t92-script','ATIVA')`);
  const lead = (id, nome, tel, usuario, status) => sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,status,"interessadoEm","atualizadoEm") values ('${id}','${EMP}','${usuario}','t92-acao','${nome}','${tel}','${status}',now(),now())`);
  lead('t92-l1', 'Lead da Ana', '11988880001', ANA, 'INTERESSADO');
  lead('t92-l2', 'Lead do Chefe', '11988880002', ADM, 'EM_CONVERSA');
  sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem,"enviadoEm",entrega) values ('t92-m1','t92-l1','IA','Oi, tudo bem?',now() - interval '2 minutes',3),('t92-m2','t92-l1','CLIENTE','Tenho interesse!',now() - interval '1 minute',0),('t92-m3','t92-l1','IA','Mensagem so enviada',now() - interval '30 seconds',1)`);
  sql(`insert into "SdrFilaEnvio"(id,"sdrLeadId","sdrAcaoId",tipo,"agendadoPara",status) values ('t92-f1','t92-l1','t92-acao','TENTATIVA_2',now() + interval '48 hours','AGENDADO')`);
  const b = await chromium.launch();
  try {
    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    await ana.goto(BASE + '/sdr/leads'); await espera(1500);
    const txtAna = await ana.locator('body').innerText();
    ok('Membro vê o lead dele', txtAna.includes('Lead da Ana'));
    ok('Membro NÃO vê lead de outro responsável', !txtAna.includes('Lead do Chefe'));
    await ana.locator('a:has-text("Lead da Ana")').click(); await ana.waitForURL('**/sdr/leads/t92-l1'); await espera(800);
    ok('Ficha mostra o histórico da conversa', (await ana.locator('[data-testid=msg-sdr]').count()) === 3);
    // Marcas de entrega e balões no estilo do WhatsApp (decisão #289)
    const marcaLida = ana.locator('[data-testid=msg-sdr]:has-text("Oi, tudo bem?") [data-testid=marcas-entrega]');
    ok('SDR: mensagem da IA lida mostra ✓✓ azul', (await marcaLida.innerText()) === '✓✓' && (await marcaLida.evaluate((e) => getComputedStyle(e).color)) === 'rgb(52, 183, 241)');
    ok('SDR: mensagem só enviada mostra 1 ✓ cinza', (await ana.locator('[data-testid=msg-sdr]:has-text("so enviada") [data-testid=marcas-entrega]').innerText()) === '✓');
    ok('SDR: mensagem do lead não tem marca', (await ana.locator('[data-testid=msg-sdr][data-de=CLIENTE] [data-testid=marcas-entrega]').count()) === 0);
    ok('SDR: o histórico tem o papel de parede do WhatsApp e balões verde (IA) e branco (lead)', (await ana.locator('[data-testid=papel-sdr]').count()) === 1 && (await ana.locator('[data-testid=msg-sdr][data-de=IA]').first().evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(217, 253, 211)' && (await ana.locator('[data-testid=msg-sdr][data-de=CLIENTE]').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(255, 255, 255)');
    await ana.screenshot({ path: `${OUT}/sdr-ficha-marcas.png` });
    const href = await ana.locator('[data-testid=abrir-whatsapp]').getAttribute('href');
    ok('Abrir no WhatsApp leva ao número com 55', href === 'https://wa.me/5511988880001', String(href));
    await ana.goto(BASE + '/sdr/leads/t92-l2').catch(() => null); await espera(1000);
    ok('Membro não abre ficha de lead de outro responsável', (await ana.locator('[data-testid=ficha-sdr-lead]').count()) === 0);
    await ana.goto(BASE + '/sdr/leads/t92-l1'); await espera(800);
    ok('Membro não tem botão Desfazer', (await ana.locator('[data-testid=desfazer-resultado]').count()) === 0);
    await ana.fill('[aria-label=Observação]', 'Fechou na visita');
    await ana.click('[data-testid=marcar-comprou]'); await espera(1500);
    ok('Comprou grava status, resultado e observação', sql(`select status||'|'||coalesce(observacao,'') from "SdrLead" where id='t92-l1'`) === 'COMPROU|Fechou na visita');
    ok('Comprou cancela o retorno agendado de 48 h', sql(`select status from "SdrFilaEnvio" where id='t92-f1'`) === 'CANCELADO');
    await ana.screenshot({ path: OUT + '/sdr-ficha-lead.png' });
    ok('Depois de marcar, o membro não marca de novo', (await ana.locator('[data-testid=marcar-comprou]').count()) === 0);

    const p = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await p.goto(BASE + '/sdr/leads'); await espera(1500);
    const txt = await p.locator('body').innerText();
    ok('Dono vê os leads de todos', txt.includes('Lead da Ana') && txt.includes('Lead do Chefe'));
    await p.selectOption('[aria-label="Filtrar por status"]', 'COMPROU'); await p.click('[data-testid=filtros-sdr-leads] button[type=submit]'); await espera(1200);
    const t2 = await p.locator('body').innerText();
    ok('Filtro por status mostra só Comprou', t2.includes('Lead da Ana') && !t2.includes('Lead do Chefe'));
    await p.goto(BASE + '/sdr/leads/t92-l1'); await espera(800);
    ok('Dono vê o botão Desfazer resultado', (await p.locator('[data-testid=desfazer-resultado]').count()) === 1);
    await p.click('[data-testid=desfazer-resultado]'); await espera(1500);
    ok('Desfazer volta o lead para Interessado', sql(`select status from "SdrLead" where id='t92-l1'`) === 'INTERESSADO');
    await p.goto(BASE + '/sdr/leads/t92-l2'); await espera(800);
    await p.click('[data-testid=marcar-sem-interesse]'); await espera(1500);
    ok('Dono marca Sem interesse em lead em conversa', sql(`select status from "SdrLead" where id='t92-l2'`) === 'SEM_INTERESSE');
    await p.screenshot({ path: OUT + '/sdr-leads-lista.png' });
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
