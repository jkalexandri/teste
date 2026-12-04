// SDR Etapa 5B: Painel (funil, status, por Ação, período) e Fila de envio (só dono).
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa93-sdr-painel.e2e.cjs <pasta-prints>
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
  const p = await (await b.newContext({ viewport: { width: 1300, height: 1000 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click(`text=${modulo}`); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
const limpar = () => { sql(`delete from "SdrAcao" where id like 't93-%'`); sql(`delete from "SdrScript" where id like 't93-%'`); };
const txt = async (p, id) => (await p.locator(`[data-testid=${id}] .text-\\[22px\\]`).innerText()).trim();
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`update "Usuario" set permissoes = array_append(array_remove(permissoes,'sdr'),'sdr') where id='${ANA}'`);
  sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t93-script','${EMP}','${ADM}','T93 Script','Passo 1','ATIVO',now())`);
  sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId",status) values ('t93-acao','${EMP}','${ADM}','T93 Acao','t93-script','ATIVA')`);
  // 5 leads: 1 comprou (Ana), 1 interessado (Ana), 1 sem interesse (Chefe), 1 em conversa antigo (Chefe), 1 aguardando (Chefe)
  const lead = (id, nome, tel, usuario, status, extra = '') => sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,status,"atualizadoEm"${extra ? ',' + extra.split('=')[0] : ''}) values ('${id}','${EMP}','${usuario}','t93-acao','${nome}','${tel}','${status}',now()${extra ? ',' + extra.split('=')[1] : ''})`);
  lead('t93-l1', 'Comprador', '11977770001', ANA, 'COMPROU', '"resultadoEm"=now()');
  lead('t93-l2', 'Interessado', '11977770002', ANA, 'INTERESSADO', '"interessadoEm"=now()');
  lead('t93-l3', 'Saiu', '11977770003', ADM, 'SEM_INTERESSE');
  lead('t93-l4', 'Antigo', '11977770004', ADM, 'EM_CONVERSA');
  lead('t93-l5', 'Esperando', '11977770005', ADM, 'AGUARDANDO');
  // Envios: l1, l2, l3 hoje; l4 há 20 dias (fora de "Hoje" e de 7 dias, dentro de 30)
  const envio = (id, lead, quando) => sql(`insert into "SdrFilaEnvio"(id,"sdrLeadId","sdrAcaoId",tipo,"agendadoPara","enviadoEm",status) values ('${id}','${lead}','t93-acao','TENTATIVA_1',${quando},${quando},'ENVIADO')`);
  envio('t93-e1', 't93-l1', 'now()'); envio('t93-e2', 't93-l2', 'now()'); envio('t93-e3', 't93-l3', 'now()'); envio('t93-e4', 't93-l4', "now() - interval '20 days'");
  // Respostas do cliente: l1 e l2 hoje
  sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem,"enviadoEm") values ('t93-m1','t93-l1','CLIENTE','oi',now()),('t93-m2','t93-l2','CLIENTE','quero',now())`);
  // Retorno agendado do l4 e uma falha
  sql(`insert into "SdrFilaEnvio"(id,"sdrLeadId","sdrAcaoId",tipo,"agendadoPara",status) values ('t93-r1','t93-l4','t93-acao','TENTATIVA_2',now() + interval '2 days','AGENDADO')`);
  sql(`insert into "SdrFilaEnvio"(id,"sdrLeadId","sdrAcaoId",tipo,"agendadoPara",status,"motivoFalha") values ('t93-f1','t93-l5','t93-acao','TENTATIVA_1',now(),'CANCELADO','Número sem WhatsApp')`);
  const b = await chromium.launch();
  try {
    const p = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await p.goto(BASE + '/sdr/painel?periodo=hoje'); await espera(1500);
    // O banco de teste pode ter outros leads/Ações da conta: o teste confere pela linha da Ação T93
    const linha = async () => (await p.locator('[data-testid="acao-T93 Acao"] td').allInnerTexts()).map((x) => x.trim());
    let l = await linha();
    ok('Hoje: tabela por Ação mostra leads=5, contatados=3, responderam=2, interessados=2, compraram=1, sem interesse=1', l.slice(2).join(',') === '5,3,2,2,1,1', l.join('|'));
    await p.goto(BASE + '/sdr/painel?periodo=30'); await espera(1500); l = await linha();
    ok('30 dias: contatados sobe para 4 (envio de 20 dias atrás)', l[3] === '4', l.join('|'));
    await p.goto(BASE + '/sdr/painel?periodo=7'); await espera(1500); l = await linha();
    ok('7 dias: o envio de 20 dias atrás não conta (contatados=3)', l[3] === '3', l.join('|'));
    ok('Cartões por status existem e a taxa aparece', (await p.locator('[data-testid=status-COMPROU]').count()) === 1 && /%/.test(await p.locator('[data-testid=taxa-resposta]').innerText()));
    await p.screenshot({ path: OUT + '/sdr-painel.png', fullPage: true });

    await p.goto(BASE + '/sdr/fila'); await espera(1500);
    const fila = await p.locator('main').innerText();
    ok('Fila mostra o retorno agendado do lead Antigo', fila.includes('Antigo') && (await p.locator('[data-testid=retorno-linha]').count()) >= 1);
    ok('Fila mostra a falha "Número sem WhatsApp"', fila.includes('Número sem WhatsApp'));
    ok('Fila mostra 1º contatos esperando da Ação T93 (Esperando)', /T93 Acao\s*—\s*1 esperando/.test(fila));
    await p.screenshot({ path: OUT + '/sdr-fila.png', fullPage: true });

    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    await ana.goto(BASE + '/sdr/painel?periodo=hoje'); await espera(1500);
    ok('Membro: Painel sem a tabela por Ação', (await ana.locator('[data-testid=tabela-por-acao]').count()) === 0);
    ok('Membro vê só os números dos leads dele (2 na base)', (await txt(ana, 'status-base')) === '2');
    await ana.goto(BASE + '/sdr/fila').catch(() => null); await espera(1200);
    ok('Membro não abre a Fila de envio', !ana.url().endsWith('/sdr/fila') || (await ana.locator('[data-testid=fila-resumo]').count()) === 0, ana.url());
    ok('Fila não aparece no menu do membro', (await ana.locator('a[href="/sdr/fila"]').count()) === 0);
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
