// Treinamento da IA do SDR e entrada de leads na Ação padrão (v1.134.0, decisão #312).
// Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const antes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
const limpar = () => {
  sql(`update "Empresa" set "sdrAcaoPadraoId"=null where id='${EMP}'`);
  sql(`delete from "SdrAcao" where "empresaId"='${EMP}'`); sql(`delete from "SdrScript" where "empresaId"='${EMP}'`);
  sql(`delete from "FichaEmpresa" where "sdrEmpresaId"='${EMP}'`); sql(`delete from "Produto" where nome in ('Produto Fila 109')`);
};
async function entrar(b, email, senha) {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1100 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t109-s','${EMP}','${ADM}','S109','Passo 1: abrir','ATIVO',now())`);
  sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId","produtoOrigem",status,"nomeAtendenteIA") values ('t109-a','${EMP}','${ADM}','Padrão 109','t109-s','Apto Centro','ATIVA','Bia')`);
  sql(`update "Empresa" set "sdrAcaoPadraoId"='t109-a' where id='${EMP}'`);
  const b = await chromium.launch();
  try {
    // Produto já treinado no FilaPro (Empresa | IA) para testar a cópia
    const fichaFila = sql(`select id from "FichaEmpresa" where "empresaId"='${EMP}'`) || (sql(`insert into "FichaEmpresa"(id,"empresaId",nome,"atualizadoEm") values ('t109-f','${EMP}','Empresa Exemplo',now())`), 't109-f');
    sql(`insert into "Produto"(id,"fichaId",nome) values ('t109-pf','${fichaFila}','Produto Fila 109')`);
    sql(`insert into "MaterialIA"(id,"fichaId","produtoId",tipo,origem,status,conteudo,resumo) values ('t109-mf','${fichaFila}','t109-pf','TEXTO','texto','PRONTO','Studio de 25m2','Studio compacto')`);

    const adm = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await adm.goto(BASE + '/sdr/treinamento', { waitUntil: 'networkidle' }); await espera(500);
    ok('Admin abre o Treinamento da IA do SDR', /Treinamento da IA/.test(await adm.locator('body').innerText()));
    ok('Menu do SDR tem Treinamento da IA', (await adm.locator('aside a[href="/sdr/treinamento"]').count()) > 0);
    ok('Não mostra dados da empresa (só produtos)', (await adm.locator('[data-testid=dados-empresa-compacto]').count()) === 0);
    // Criar produto na tela do SDR
    await adm.click('text=Novo produto'); await adm.fill('[data-testid=produto-nome]', 'Studio SDR 109'); await adm.click('[data-testid=produto-criar]'); await adm.waitForURL(/sdr\/treinamento\?produto=/, { timeout: 10000 });
    ok('Produto criado fica na ficha do SDR (não na do FilaPro)', sql(`select count(*) from "Produto" p join "FichaEmpresa" f on f.id=p."fichaId" where p.nome='Studio SDR 109' and f."sdrEmpresaId"='${EMP}'`) === '1' && sql(`select count(*) from "Produto" p join "FichaEmpresa" f on f.id=p."fichaId" where p.nome='Studio SDR 109' and f."empresaId"='${EMP}'`) === '0');
    // Não vaza para o Empresa | IA do FilaPro
    await adm.goto(BASE + '/empresa-ia', { waitUntil: 'networkidle' });
    ok('O produto do SDR não aparece no Empresa | IA', !(await adm.locator('body').innerText()).includes('Studio SDR 109'));
    // Copiar do FilaPro
    await adm.goto(BASE + '/sdr/treinamento', { waitUntil: 'networkidle' });
    await adm.selectOption('[data-testid=copiar-produto]', 't109-pf'); await adm.click('[data-testid=copiar-btn]'); await espera(2000);
    ok('Copiou o produto e o material lido do FilaPro', sql(`select count(*) from "MaterialIA" m join "Produto" p on p.id=m."produtoId" join "FichaEmpresa" f on f.id=p."fichaId" where p.nome='Produto Fila 109' and f."sdrEmpresaId"='${EMP}' and m.status='PRONTO'`) === '1');
    ok('O original no FilaPro continua', sql(`select count(*) from "Produto" p join "FichaEmpresa" f on f.id=p."fichaId" where p.nome='Produto Fila 109' and f."empresaId"='${EMP}'`) === '1');
    // Equipe não treina
    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    const r = await ana.goto(BASE + '/sdr/treinamento', { waitUntil: 'networkidle' });
    ok('Equipe não abre o Treinamento do SDR', r.status() === 404 || !/Treinamento da IA/.test(await ana.locator('body').innerText()), String(r.status()));
    // Aviso sem produto lido (só o "Studio SDR 109" sem material e a cópia... a cópia tem material: apaga para testar o aviso)
    sql(`delete from "MaterialIA" where "produtoId" in (select p.id from "Produto" p join "FichaEmpresa" f on f.id=p."fichaId" where f."sdrEmpresaId"='${EMP}')`);
    await adm.goto(BASE + '/sdr', { waitUntil: 'networkidle' });
    ok('Dashboard avisa que falta treinar a IA', (await adm.locator('[data-testid=sdr-aviso-treino]').count()) === 1);
    // Cadastrar lead na Ação padrão: entra AGUARDANDO
    await adm.goto(BASE + '/sdr/leads', { waitUntil: 'networkidle' });
    ok('Tela Leads tem a entrada rápida na Ação padrão', (await adm.locator('[data-testid=adicionar-leads-sdr]').count()) === 1);
    await adm.click('[data-testid=aba-manual]');
    await adm.fill('[data-testid=pm-nome]', 'Lead Rápido 109'); await adm.fill('[data-testid=pm-tel]', '11988870109'); await adm.locator('input[placeholder^="Data de entrada"]').pressSequentially('11102026');
    ok('Data ganha barras', (await adm.locator('input[placeholder^="Data de entrada"]').inputValue()) === '11/10/2026');
    await adm.click('[data-testid=pm-add]'); await espera(2000);
    ok('Lead entrou na Ação padrão, aguardando, com a data informada', sql(`select status||'|'||origem||'|'||"dataEntrada"::date from "SdrLead" where "sdrAcaoId"='t109-a' and nome='Lead Rápido 109'`) === 'AGUARDANDO|MANUAL|2026-10-11');
    // Sem Ação padrão: orienta a configurar
    sql(`update "Empresa" set "sdrAcaoPadraoId"=null where id='${EMP}'`);
    await adm.goto(BASE + '/sdr/leads', { waitUntil: 'networkidle' });
    ok('Sem Ação padrão a entrada rápida orienta a configurar', (await adm.locator('[data-testid=adicionar-sem-padrao]').count()) === 1);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    limpar(); sql(`delete from "FichaEmpresa" where id='t109-f'`);
    sql(`update "Empresa" set "sdrAte"=${antes ? `'${antes}'` : 'null'} where id='${EMP}'`); await b.close();
  }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
