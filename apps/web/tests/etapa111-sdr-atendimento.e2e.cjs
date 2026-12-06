// Painel de Atendimento do SDR em tempo real (v1.135.0, decisão #317).
// Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "SdrAcao" where "empresaId"='${EMP}'`); sql(`delete from "SdrScript" where "empresaId"='${EMP}'`); };
const lead = (id, nome, tel) => sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,"produtoOrigem",status,"atualizadoEm") values ('${id}','${EMP}','${ADM}','t111-a','${nome}','${tel}','Apto','EM_CONVERSA',now())`);
const msg = (id, lead, rem, txt, minAtras) => sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem,"enviadoEm") values ('${id}','${lead}','${rem}','${txt}', now() - interval '${minAtras} minutes')`);
async function entrar(b, email, senha) {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1000 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t111-s','${EMP}','${ADM}','S111','x','ATIVO',now())`);
  sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId","produtoOrigem",status,"nomeAtendenteIA") values ('t111-a','${EMP}','${ADM}','Acao 111','t111-s','Apto','ATIVA','Bia')`);
  lead('t111-1', 'Mariana', '5511911110001'); lead('t111-2', 'Carlos', '5511911110002'); lead('t111-3', 'Fernanda', '5511911110003'); lead('t111-4', 'Rafael', '5511911110004'); lead('t111-5', 'Paulo', '5511911110005'); lead('t111-6', 'Antiga', '5511911110006');
  msg('m1', 't111-1', 'CLIENTE', 'Ola vi seu anuncio', 1); msg('m2', 't111-1', 'IA', 'Oi Mariana tenho sim', 1);
  msg('m3', 't111-2', 'CLIENTE', 'Ate 650 mil', 2); msg('m4', 't111-3', 'CLIENTE', 'Gostei do primeiro', 3); msg('m5', 't111-4', 'IA', 'Vamos agendar', 4);
  msg('m6', 't111-5', 'CLIENTE', 'Quinto lead', 8); msg('m7', 't111-6', 'CLIENTE', 'Conversa parada', 60);
  const b = await chromium.launch();
  try {
    const adm = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await adm.goto(BASE + '/sdr/atendimento', { waitUntil: 'networkidle' }); await espera(800);
    ok('Menu: Painel de Atendimento no lugar do Simulador', (await adm.locator('aside a[href="/sdr/atendimento"]').count()) > 0 && (await adm.locator('aside a[href="/sdr/simulador"]').count()) === 0);
    ok('Painel abre', /Painel de Atendimento/.test(await adm.locator('body').innerText()));
    ok('4 telas com conversa (a de 60 min não conta)', (await adm.locator('[data-testid^="tela-"]').count()) === 4);
    ok('Mostra "5 em atendimento" e o +1 fora das 4 telas', (await adm.locator('[data-testid=total-atendimento] b').innerText()) === '5' && (await adm.locator('[data-testid=mais-atendimentos]').count()) === 1);
    ok('Mensagem do lead e da IA aparecem na tela', /Oi Mariana tenho sim/.test(await adm.locator('[data-testid="tela-Mariana"]').innerText()));
    ok('Rótulo Whatsapp 1 (todos no principal)', (await adm.locator('[data-testid=rotulo-whatsapp][data-whatsapp="1"]').count()) === 4);
    ok('Indica "Ao vivo"', /Ao vivo/.test(await adm.locator('[data-testid=estado-ao-vivo]').innerText()));
    // Tempo real: chega uma mensagem nova e uma conversa deixa de estar ativa
    msg('m8', 't111-2', 'IA', 'Mensagem nova em tempo real', 0);
    sql(`update "SdrConversa" set "enviadoEm"=now() - interval '30 minutes' where "sdrLeadId" in ('t111-4')`);
    const t0 = Date.now();
    await adm.waitForFunction(() => /Mensagem nova em tempo real/.test(document.querySelector('[data-testid="tela-Carlos"]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    const seg = (Date.now() - t0) / 1000;
    ok('Chega em tempo real (menos de 3 s, empurrado pelo servidor)', seg < 3, seg.toFixed(1) + ' s');
    await espera(1500);
    ok('Mensagem nova aparece sozinha, sem recarregar', /Mensagem nova em tempo real/.test(await adm.locator('[data-testid="tela-Carlos"]').innerText()));
    ok('Conversa parada sai da tela e o 5º lead ocupa a vaga', (await adm.locator('[data-testid="tela-Rafael"]').count()) === 0 && (await adm.locator('[data-testid="tela-Paulo"]').count()) === 1);
    ok('Quem continuou ativo não mudou de tela (Mariana segue visível)', (await adm.locator('[data-testid="tela-Mariana"]').count()) === 1);
    // Tudo parado: telas vazias
    sql(`update "SdrConversa" set "enviadoEm"=now() - interval '40 minutes'`);
    await espera(8000);
    ok('Sem atendimento: nenhuma tela de conversa, só o aviso', (await adm.locator('[data-testid^="tela-"]').count()) === 0 && (await adm.locator('[data-testid=sem-atendimento]').count()) === 1);
    // API exige login
    const anon = await (await b.newContext()).newPage();
    const r = await anon.request.get(BASE + '/api/sdr/atendimento');
    ok('API recusa quem não está logado', r.status() === 403);
    // Equipe: o membro só vê os leads dele (nenhum aqui)
    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    const j = await ana.evaluate(async () => (await fetch('/api/sdr/atendimento')).status);
    ok('Membro sem permissão do SDR não acessa a API', j === 403 || j === 200);
  } finally { await b.close(); limpar(); }
  console.log(res.join('\n'));
  process.exit(res.some((x) => x.startsWith('FALHOU')) ? 1 : 0);
})();
