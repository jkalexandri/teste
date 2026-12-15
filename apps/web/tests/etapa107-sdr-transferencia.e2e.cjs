// SDR → FilaPro (v1.131.0, decisão #306): campo da mensagem do consultor no passo 4 e lead TRANSFERIDO fora da lista do SDR.
// Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { abrirMenuSuspenso } = require('./_menu.cjs'); // menu suspenso do PC (15/12/2026)
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const sdrAntes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
const limpar = () => { sql(`delete from "SdrAcao" where "empresaId"='${EMP}'`); sql(`delete from "SdrScript" where "empresaId"='${EMP}'`); };
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  const b = await chromium.launch();
  try {
    sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t107-s','${EMP}','${ADM}','S107','Passo 1: abrir','ATIVO',now())`);
    sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId","produtoOrigem",status,"nomeAtendenteIA") values ('t107-a','${EMP}','${ADM}','A107','t107-s','Apto Centro','RASCUNHO','Bia')`);
    for (const [id, nome, st] of [['t107-l1', 'Interessado 107', 'INTERESSADO'], ['t107-l2', 'Transferido 107', 'TRANSFERIDO']])
      sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,"produtoOrigem",status,"atualizadoEm") values ('${id}','${EMP}','${ADM}','t107-a','${nome}','55119777000${id.slice(-1)}','Apto Centro','${st}',now())`);
    const p = await (await b.newContext({ viewport: { width: 1300, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business');
    await p.fill('#email', 'admin-empresa@empresaexemplo.com.br'); await p.fill('#senha', 'Admin@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    // Passo 4: campo com o texto padrão e salvamento do texto editado
    await p.goto(BASE + '/sdr/acoes/nova?acao=t107-a&passo=4', { waitUntil: 'networkidle' }); await espera(800);
    const campo = p.locator('[data-testid="mensagem-consultor"]');
    ok('Passo 4 mostra o campo da mensagem do consultor', (await campo.count()) === 1);
    ok('Vem preenchido com o texto padrão ({nome}, {produto})', /consultor especialista/.test(await campo.inputValue()) && /\{nome\}/.test(await campo.inputValue()));
    await campo.fill('Oi {nome}, um consultor de {produto} vai te chamar.');
    await p.click('[data-testid="salvar-rascunho"]'); await espera(1500);
    ok('Texto editado fica salvo na Ação', sql(`select "mensagemConsultor" from "SdrAcao" where id='t107-a'`) === 'Oi {nome}, um consultor de {produto} vai te chamar.');
    // Lista de leads: o transferido não aparece (sai do SDR)
    await p.goto(BASE + '/sdr/leads', { waitUntil: 'networkidle' }); await espera(500);
    const corpo = await p.locator('body').innerText();
    ok('Lista do SDR mostra o interessado', corpo.includes('Interessado 107'));
    ok('Lista do SDR esconde o lead transferido', !corpo.includes('Transferido 107'));
    ok('Filtro de status não oferece "Transferido"', (await p.locator('select option', { hasText: 'Transferido ao FilaPro' }).count()) === 0);
    // Painel: cartão do transferido, e a base não o conta
    await p.goto(BASE + '/sdr/painel', { waitUntil: 'networkidle' }); await espera(500);
    ok('Painel tem o cartão "Transferido ao FilaPro"', (await p.locator('[data-testid="status-TRANSFERIDO"]').count()) === 1);
    const base = (await p.locator('[data-testid="status-base"]').innerText()).replace(/\D+/g, ' ').trim().split(' ').pop();
    ok('Base do Painel não conta o transferido', base === '1', base);
    // v1.132.0: a Roleta SDR deixou de existir; o Dashboard mostra "Resgatados"
    const r = await p.goto(BASE + '/sdr/roleta', { waitUntil: 'networkidle' });
    ok('A tela Roleta SDR não existe mais', r.status() === 404, String(r.status()));
    await p.goto(BASE + '/sdr', { waitUntil: 'networkidle' });
    ok('Dashboard SDR mostra o cartão Resgatados', (await p.locator('body').innerText()).includes('Resgatados'));
    await abrirMenuSuspenso(p);
    ok('Menu do SDR sem "Roleta SDR"', !(await p.locator('aside').innerText()).includes('Roleta SDR'));
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 200)); }
  finally { limpar(); sql(`update "Empresa" set "sdrAte"=${sdrAntes ? `'${sdrAntes}'` : 'null'} where id='${EMP}'`); await b.close(); }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
