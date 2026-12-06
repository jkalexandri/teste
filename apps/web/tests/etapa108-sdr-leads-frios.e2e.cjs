// Leads frios do FilaPro → SDR (v1.133.0, decisão #307): Configurações do SDR (só o dono) e botão "Enviar ao SDR".
// Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const antes = sql(`select coalesce("sdrAte"::text,'')||'|'||"sdrFrioAuto"||'|'||"sdrFrioHoras" from "Empresa" where id='${EMP}'`);
const limpar = () => {
  sql(`update "Empresa" set "sdrAcaoPadraoId"=null where id='${EMP}'`);
  sql(`delete from "SdrAcao" where "empresaId"='${EMP}'`); sql(`delete from "SdrScript" where "empresaId"='${EMP}'`); sql(`delete from "Lead" where id like 't108-%'`);
};
async function entrar(b, email, senha) {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1100 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days', "sdrFrioAuto"=true, "sdrFrioHoras"=120 where id='${EMP}'`);
  sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t108-s','${EMP}','${ADM}','S108','Passo 1: abrir','ATIVO',now())`);
  sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId","produtoOrigem",status,"nomeAtendenteIA") values ('t108-a','${EMP}','${ADM}','Padrão 108','t108-s','Apto Centro','ATIVA','Bia')`);
  sql(`insert into "Lead"(id,codigo,nome,telefone,status,"usuarioId","empresaId","codigoUsuario","atualizadoEm") values ('t108-l','t108-l','Frio 108','5511944400001','NOVO','${ANA}','${EMP}','U',now())`);
  sql(`insert into "Mensagem"(id,"leadId",autor,texto,"criadoEm") values ('t108-m','t108-l','CAMPANHA','Oi, tudo bem? Ainda procura apartamento?', now() - interval '2 days')`);
  const b = await chromium.launch();
  try {
    const adm = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await adm.goto(BASE + '/sdr/configuracoes', { waitUntil: 'networkidle' }); await espera(500);
    ok('Admin vê as Configurações do SDR', (await adm.locator('[data-testid=config-sdr]').count()) === 1);
    ok('Padrão: ligado e 120 horas', (await adm.locator('[data-testid=cfg-ligado]').isChecked()) && (await adm.locator('[data-testid=cfg-horas]').inputValue()) === '120');
    ok('Menu do SDR tem Configurações', (await adm.locator('aside a[href="/sdr/configuracoes"]').count()) > 0);
    await adm.selectOption('[data-testid=cfg-acao]', 't108-a'); await adm.fill('[data-testid=cfg-horas]', '72'); await adm.click('[data-testid=cfg-salvar]'); await espera(1500);
    ok('Salvou Ação padrão e 72 horas', sql(`select "sdrAcaoPadraoId"||'|'||"sdrFrioHoras"||'|'||"sdrFrioAuto" from "Empresa" where id='${EMP}'`) === 't108-a|72|true');
    await adm.uncheck('[data-testid=cfg-ligado]'); await adm.click('[data-testid=cfg-salvar]'); await espera(1500);
    ok('Desligar o automático grava', sql(`select "sdrFrioAuto" from "Empresa" where id='${EMP}'`) === 'f');
    // Equipe: não configura
    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    const r = await ana.goto(BASE + '/sdr/configuracoes', { waitUntil: 'networkidle' });
    ok('Equipe não abre as Configurações do SDR', r.status() === 404 || !ana.url().endsWith('/sdr/configuracoes'), String(r.status()));
    // Equipe envia o lead frio ao SDR a qualquer momento
    await ana.goto(BASE + '/leads?q=Frio+108', { waitUntil: 'networkidle' }); await espera(800);
    ana.on('dialog', (d) => d.accept());
    await ana.locator('[data-testid=enviar-sdr]').first().click(); await espera(2500);
    ok('Lead sumiu do FilaPro Leads', sql(`select count(*) from "Lead" where id='t108-l'`) === '0');
    ok('Lead está no SDR (Ação padrão) com o histórico', sql(`select count(*) from "SdrLead" where "sdrAcaoId"='t108-a' and telefone='5511944400001' and "historicoFilapro"::text like '%Ainda procura apartamento%'`) === '1');
    await ana.goto(BASE + '/leads?q=Frio+108', { waitUntil: 'networkidle' });
    ok('A lista de Leads não mostra mais o lead', !(await ana.locator('body').innerText()).includes('Frio 108'));
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    limpar(); const [a, f, h] = antes.split('|');
    sql(`update "Empresa" set "sdrAte"=${a ? `'${a}'` : 'null'}, "sdrFrioAuto"=${f}, "sdrFrioHoras"=${h} where id='${EMP}'`); await b.close();
  }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
