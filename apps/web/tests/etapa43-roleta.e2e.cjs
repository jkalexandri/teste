// Teste de ponta a ponta da decisão #198 (Etapa 3): tela da Roleta do Admin da Empresa, endereço da empresa, participantes e fila.
// Uso: node apps/web/tests/etapa43-roleta.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { clicarMenu, contaNoMenu } = require('./_menu.cjs');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await espera(300); } return false; };

(async () => {
  const EMP = sql(`select "empresaId" from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
  const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
  const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
  const antes = sql(`select "redesSociais"||'|'||coalesce((select "tokenAnuncios" from "Usuario" where id='${ADM}'),'') from "Empresa" where id='${EMP}'`);
  sql(`update "Empresa" set "redesSociais"=false where id='${EMP}'`);
  sql(`update "Usuario" set "naRoleta"=false, "tokenAnuncios"=null where id in ('${ADM}','${ANA}')`);
  sql(`delete from "LeadAnuncio" where "usuarioId"='${ADM}'`);
  const b = await chromium.launch();
  const novo = async () => { const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage(); p.on('dialog', (d) => d.accept()); return [c, p]; };
  const entrar = async (p, email, senha, modulo) => { await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`text=${modulo}`); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard'); };
  try {
    const [c, p] = await novo(); await entrar(p, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business');
    ok('Admin da Empresa tem "Roleta" no menu', (await contaNoMenu(p, 'Roleta')) === 1);
    await p.goto(BASE + '/roleta'); await espera(800);
    ok('Plano sem Redes Sociais: a tela explica que a roleta não está incluída', (await p.locator('[data-testid=roleta-fora-do-plano]').count()) === 1);
    // O endereço do Admin sem o recurso recusa leads
    sql(`update "Usuario" set "tokenAnuncios"='tokenRoletaTeste1234567890abc' where id='${ADM}'`);
    const r0 = await fetch(BASE + '/api/anuncios/tokenRoletaTeste1234567890abc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: 'Sem plano', telefone: '(11) 98888-1111' }) });
    ok('Endereço do Admin sem Redes Sociais no plano recusa (402)', r0.status === 402);
    sql(`update "Usuario" set "tokenAnuncios"=null where id='${ADM}'`);

    // Plano com Redes Sociais
    sql(`update "Empresa" set "redesSociais"=true where id='${EMP}'`);
    await p.goto(BASE + '/roleta'); await espera(800);
    ok('Com Redes Sociais a tela mostra endereço, participantes, fila e entregas', (await p.locator('[data-testid=participantes]').count()) === 1 && (await p.locator('[data-testid=fila-roleta]').count()) === 1 && (await p.locator('[data-testid=historico-roleta]').count()) === 1 && (await p.locator('[data-testid=gerar-endereco-roleta]').count()) === 1);
    await p.click('[data-testid=gerar-endereco-roleta]');
    ok('Gerar o endereço da empresa', await ate(async () => { await p.reload(); await espera(500); return (await p.locator('[data-testid=endereco-roleta]').count()) === 1; }));
    const url = await p.locator('[data-testid=endereco-roleta]').inputValue();
    ok('O endereço é da empresa (/api/anuncios/…) e fica no Admin', /\/api\/anuncios\/[A-Za-z0-9_-]{20,}$/.test(url) && sql(`select "tokenAnuncios" is not null from "Usuario" where id='${ADM}'`) === 't');
    ok('A lista de participantes mostra os usuários da empresa', (await p.locator(`[data-testid=participa-${ANA}]`).count()) === 1);

    // Participantes: marcar a Ana; quem entra agora vai para o final da fila
    const rodada = sql(`select "roletaRodada" from "Empresa" where id='${EMP}'`);
    await p.locator(`[data-testid=participa-${ANA}]`).check(); await p.click('[data-testid=salvar-participantes]');
    ok('Marcar participante grava e coloca no final da fila (conta como já recebeu na rodada)', await ate(() => sql(`select "naRoleta"||'|'||"roletaRodada" from "Usuario" where id='${ANA}'`) === `true|${rodada}`));
    await p.screenshot({ path: OUT + '/roleta-tela.png', fullPage: true });

    // Lead chega: sem participante disponível (ninguém logado com WhatsApp) → fica na fila
    const caminho = new URL(url).pathname;
    const r1 = await fetch(BASE + caminho, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: 'Lead Roleta E2E', telefone: '(11) 98888-2222', assunto: 'Veio do Instagram' }) });
    ok('Lead no endereço da empresa é recebido', r1.status === 200);
    ok('Sem ninguém disponível, o lead espera na fila da roleta', await ate(() => sql(`select status from "LeadAnuncio" where "usuarioId"='${ADM}' and nome='Lead Roleta E2E'`) === 'AGUARDANDO_ROLETA'));
    await p.reload(); await espera(800);
    ok('A fila mostra o lead', /Lead Roleta E2E/.test(await p.locator('[data-testid=fila-roleta]').innerText()) && /Fila de espera \(1\)/.test(await p.locator('[data-testid=fila-roleta]').innerText()));
    ok('Telefone inválido não entra', (await (await fetch(BASE + caminho, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: 'Sem tel' }) })).json()).mensagem.includes('sem telefone'));

    // Desmarcar tira da roleta
    await p.locator(`[data-testid=participa-${ANA}]`).uncheck(); await p.click('[data-testid=salvar-participantes]');
    ok('Desmarcar tira o usuário da roleta', await ate(() => sql(`select "naRoleta" from "Usuario" where id='${ANA}'`) === 'f'));
    await c.close();

    // Usuário comum não vê nem abre a roleta
    const [cu, pu] = await novo(); await entrar(pu, 'ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business');
    ok('Usuário comum não tem "Roleta" no menu', (await contaNoMenu(pu, 'Roleta')) === 0);
    await pu.goto(BASE + '/roleta'); await espera(800);
    ok('Usuário comum não abre a tela da Roleta', !pu.url().includes('/roleta'));
    await cu.close();
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally {
    const [rs, tk] = antes.split('|');
    sql(`delete from "LeadAnuncio" where "usuarioId"='${ADM}'`);
    sql(`update "Empresa" set "redesSociais"=${rs} where id='${EMP}'`);
    sql(`update "Usuario" set "naRoleta"=false, "tokenAnuncios"=${tk ? `'${tk}'` : 'null'} where id in ('${ADM}','${ANA}')`);
    await b.close();
  }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
