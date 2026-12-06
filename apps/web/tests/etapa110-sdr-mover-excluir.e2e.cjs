// Mover lead entre Ações e excluir Ação com leads (v1.134.3, decisão #315).
// Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const limpar = () => {
  sql(`update "Empresa" set "sdrAcaoPadraoId"=null where id='${EMP}'`);
  sql(`delete from "SdrAcao" where "empresaId"='${EMP}'`); sql(`delete from "SdrScript" where "empresaId"='${EMP}'`);
};
const acao = (id, nome, st) => sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId","produtoOrigem",status,"nomeAtendenteIA") values ('${id}','${EMP}','${ADM}','${nome}','t110-s','Apto','${st}','Bia')`);
const lead = (id, a, nome, tel) => sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,"produtoOrigem","atualizadoEm") values ('${id}','${EMP}','${ADM}','${a}','${nome}','${tel}','Apto',now())`);
async function entrar(b, email, senha) {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1100 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
(async () => {
  limpar(); sql(`delete from "Log" where tipo='SDR' and (texto like 'Lead Lead Um movido%' or texto like 'Ação excluída: %110%')`);
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t110-s','${EMP}','${ADM}','S110','Passo 1','ATIVO',now())`);
  acao('t110-a', 'Origem 110', 'ATIVA'); acao('t110-b', 'Destino 110', 'ATIVA'); acao('t110-c', 'Pausada 110', 'PAUSADA'); acao('t110-r', 'Rascunho 110', 'RASCUNHO');
  sql(`update "Empresa" set "sdrAcaoPadraoId"='t110-a' where id='${EMP}'`);
  lead('t110-l1', 't110-a', 'Lead Um', '5511911110001'); lead('t110-l2', 't110-a', 'Lead Dois', '5511911110002'); lead('t110-l3', 't110-a', 'Lead Tres', '5511911110003');
  lead('t110-d3', 't110-b', 'Lead Tres Repetido', '5511911110003');
  sql(`insert into "SdrFilaEnvio"(id,"sdrLeadId","sdrAcaoId",tipo,"agendadoPara",status) values ('t110-f1','t110-l1','t110-a','TENTATIVA_1',now(),'AGENDADO')`);
  const b = await chromium.launch();
  try {
    const adm = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    // ----- Mover lead
    await adm.goto(BASE + '/sdr/leads', { waitUntil: 'networkidle' });
    const linha = adm.locator('[data-testid="sdr-lead-Lead Um"]');
    await linha.locator('[data-testid=mover-lead]').click();
    await adm.waitForSelector('[data-testid=popup-mover-lead]', { timeout: 5000 }).catch(() => {});
    ok('Popup de mover abre', await adm.locator('[data-testid=popup-mover-lead]').isVisible());
    ok('Botão Mover lead desligado sem destino', await adm.locator('[data-testid=confirmar-mover]').isDisabled());
    await adm.click('[data-testid=destino-mover]');
    ok('Listbox mostra as Ações ativas/pausadas, sem rascunho', (await adm.locator('[data-testid="opcao-Destino 110"]').count()) === 1 && (await adm.locator('[data-testid="opcao-Pausada 110"]').count()) === 1 && (await adm.locator('[data-testid="opcao-Rascunho 110"]').count()) === 0);
    ok('Ação atual aparece desabilitada', (await adm.locator('[data-testid="opcao-Origem 110"]').getAttribute('aria-disabled')) === 'true');
    await adm.click('[data-testid="opcao-Destino 110"]');
    await adm.click('[data-testid=confirmar-mover]'); await espera(1500);
    ok('Lead movido para a Ação nova', sql(`select "sdrAcaoId" from "SdrLead" where id='t110-l1'`) === 't110-b');
    ok('A fila de envio do lead acompanhou', sql(`select "sdrAcaoId" from "SdrFilaEnvio" where id='t110-f1'`) === 't110-b');
    ok('Log do SDR registrado', Number(sql(`select count(*) from "Log" where tipo='SDR' and texto like 'Lead Lead Um movido%'`)) >= 1);
    // ----- Excluir Ação com leads (3 leads; 1 telefone repetido no destino)
    await adm.goto(BASE + '/sdr/acoes', { waitUntil: 'networkidle' });
    const la = adm.locator('[data-testid="acao-Origem 110"]');
    ok('Ação padrão marcada na lista', /Ação padrão/.test(await la.innerText()));
    await la.locator('[data-testid=excluir-acao]').click();
    await adm.waitForSelector('[data-testid=popup-excluir-acao]', { timeout: 5000 }).catch(() => {});
    ok('Popup informa quantos leads (2)', /tem 2 leads/.test(await adm.locator('[data-testid=popup-excluir-acao]').innerText()));
    ok('Botão só liga depois de escolher o destino', await adm.locator('[data-testid=transferir-e-excluir]').isDisabled());
    await adm.click('[data-testid=destino-excluir]');
    ok('Ação que será excluída não é opção', (await adm.locator('[data-testid="opcao-Origem 110"]').count()) === 0);
    await adm.click('[data-testid="opcao-Destino 110"]');
    await adm.click('[data-testid=transferir-e-excluir]');
    ok('Pede "Tem certeza?"', /Tem certeza/.test(await adm.locator('[data-testid=popup-excluir-acao]').innerText()));
    await adm.click('[data-testid=certeza-excluir]'); await espera(1500);
    ok('Avisa do telefone repetido antes de descartar', (await adm.locator('[data-testid=descartar-excluir]').count()) === 1);
    ok('Nada foi excluído ainda', sql(`select count(*) from "SdrAcao" where id='t110-a'`) === '1');
    await adm.click('[data-testid=descartar-excluir]'); await espera(2000);
    ok('Ação excluída', sql(`select count(*) from "SdrAcao" where id='t110-a'`) === '0');
    ok('Lead Dois foi para o destino', sql(`select "sdrAcaoId" from "SdrLead" where id='t110-l2'`) === 't110-b');
    ok('Lead repetido (mesmo telefone) foi descartado, o do destino ficou', sql(`select count(*) from "SdrLead" where id='t110-l3'`) === '0' && sql(`select count(*) from "SdrLead" where id='t110-d3'`) === '1');
    ok('Ação padrão ficou vazia', sql(`select coalesce("sdrAcaoPadraoId",'vazio') from "Empresa" where id='${EMP}'`) === 'vazio');
    // ----- Excluir Ação sem leads
    await adm.goto(BASE + '/sdr/acoes', { waitUntil: 'networkidle' });
    await adm.locator('[data-testid="acao-Pausada 110"]').locator('[data-testid=excluir-acao]').click();
    ok('Sem leads: confirmação simples (sem Listbox)', (await adm.locator('[data-testid=destino-excluir]').count()) === 0);
    await adm.click('[data-testid=confirmar-excluir]'); await espera(1500);
    ok('Ação sem leads excluída', sql(`select count(*) from "SdrAcao" where id='t110-c'`) === '0');
    // ----- Servidor recusa: excluir com leads sem destino / destino rascunho
  } finally { await b.close(); limpar(); }
  console.log(res.join('\n'));
  process.exit(res.some((x) => x.startsWith('FALHOU')) ? 1 : 0);
})();
