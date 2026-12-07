// Troca de e-mail e senha provisória (v1.153.0, decisão #336): Super Admin (individual) e Admin da Empresa (equipe).
// Requer: app em :3005 e Postgres com seed; log do site em /var/tmp/web.log. Uso: node apps/web/tests/etapa122-email-senha-provisoria.e2e.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const esp = (ms) => new Promise((r) => setTimeout(r, ms));
const log = () => fs.readFileSync('/var/tmp/web.log', 'utf8');
const IND = 'usuario@disparopro.com.br', NOVO = 'usuario-novo-t122@x.com', SENHA = 'User@12345678';
const logar = async (b, email, senha, aba) => {
  const p = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
  if (aba) await p.click(`text=${aba}`);
  await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
};
const limpa = () => { sql(`update "Usuario" set email='${IND}' where email='${NOVO}'`); sql(`update "Usuario" set "senhaTempHash"=null,"senhaTempExpiraEm"=null,"tentativasFalhas"=0,"bloqueadoAte"=null where email='${IND}'`); sql(`delete from "TentativaLogin"`); };
(async () => {
  limpa();
  const hashOriginal = sql(`select "senhaHash" from "Usuario" where email='${IND}'`);
  const b = await chromium.launch();
  try {
    const p = await logar(b, 'superadmin@disparopro.com.br', 'Super@12345678');
    await p.goto(BASE + '/usuarios-individuais', { waitUntil: 'networkidle' }); await p.fill('input[placeholder^=Buscar]', 't122-ou-usuario@dispa'.includes('x') ? 'usuario' : '');
    const linha = () => p.locator('tbody', { hasText: IND });
    // Trocar e-mail
    p.once('dialog', (d) => d.accept(NOVO));
    const antes = log().length;
    await linha().locator('[data-testid=trocar-email]').click();
    await esp(2500);
    ok('Super Admin troca o e-mail do individual', sql(`select count(*) from "Usuario" where email='${NOVO}'`) === '1');
    ok('E-mail antigo recebe o aviso da troca', new RegExp(`Para: ${IND}[\\s\\S]*foi alterado`).test(log().slice(antes)));
    ok('Registrado nos Logs', Number(sql(`select count(*) from "Log" where texto like '%alterado: ${IND}%'`)) >= 1);
    // E-mail repetido é recusado
    await p.goto(BASE + '/usuarios-individuais', { waitUntil: 'networkidle' }); await p.fill('input[placeholder^=Buscar]', 't122-ou-usuario@dispa'.includes('x') ? 'usuario' : '');
    p.once('dialog', (d) => d.accept('superadmin@disparopro.com.br'));
    await p.locator('tbody', { hasText: NOVO }).locator('[data-testid=trocar-email]').click(); await esp(1500);
    ok('E-mail já em uso é recusado', sql(`select count(*) from "Usuario" where email='${NOVO}'`) === '1');
    // Senha provisória
    await p.goto(BASE + '/usuarios-individuais', { waitUntil: 'networkidle' }); await p.fill('input[placeholder^=Buscar]', 't122-ou-usuario@dispa'.includes('x') ? 'usuario' : '');
    p.once('dialog', (d) => d.accept());
    const antes2 = log().length;
    await p.locator('tbody', { hasText: NOVO }).locator('[data-testid=senha-provisoria]').click(); await esp(2500);
    const novo = log().slice(antes2);
    const m = /Para: usuario-novo-t122@x\.com[\s\S]*?provisória para você entrar no FilaPro Leads:\s+(\S+)/.exec(novo);
    ok('Senha provisória sai só por e-mail', !!m);
    const lin = sql(`select "senhaHash" is null, "senhaTempHash" is not null, extract(epoch from ("senhaTempExpiraEm"-now()))/3600 from "Usuario" where email='${NOVO}'`).split('|');
    ok('Senha antiga deixa de valer e a provisória vale ~24 h', lin[0] === 't' && lin[1] === 't' && Number(lin[2]) > 23 && Number(lin[2]) <= 24.1);
    if (m) {
      const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.77' }, body: JSON.stringify({ email: NOVO, senha: m[1], modulo: 'individual' }) });
      const c = await r.json().catch(() => ({}));
      ok('Entra com a provisória e é levado a criar a definitiva', r.status === 200 && c.destino === '/primeiro-acesso', JSON.stringify(c));
    }
    ok('Senha antiga não entra mais', (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.78' }, body: JSON.stringify({ email: NOVO, senha: SENHA, modulo: 'individual' }) })).status !== 200);
    // Admin da Empresa: botão de senha provisória na equipe
    const a = await logar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business');
    await a.goto(BASE + '/usuarios', { waitUntil: 'networkidle' });
    ok('Admin da Empresa vê "Senha provisória" na equipe', (await a.locator('[data-testid=senha-provisoria]').count()) >= 1);
    // Paridade: o Super Admin troca e-mail e envia senha provisória a usuário da equipe de uma empresa
    const EQ = 'ana@empresaexemplo.com.br', EQ2 = 'ana-novo-t122@x.com';
    await p.goto(BASE + '/empresas', { waitUntil: 'networkidle' });
    while (await p.locator('button:has-text("Ver usuários")').count()) await p.locator('button:has-text("Ver usuários")').first().click();
    const li = (em) => p.locator('li', { hasText: em });
    p.once('dialog', (d) => d.accept(EQ2));
    await li(EQ).locator('[data-testid=trocar-email]').click(); await esp(2500);
    ok('Super Admin troca o e-mail de usuário da equipe', sql(`select count(*) from "Usuario" where email='${EQ2}'`) === '1');
    await p.goto(BASE + '/empresas', { waitUntil: 'networkidle' });
    while (await p.locator('button:has-text("Ver usuários")').count()) await p.locator('button:has-text("Ver usuários")').first().click();
    p.once('dialog', (d) => d.accept());
    const antes3 = log().length;
    await li(EQ2).locator('[data-testid=senha-provisoria]').click(); await esp(2500);
    ok('Super Admin envia senha provisória a usuário da equipe', new RegExp(`Para: ${EQ2}[\\s\\S]*provisória`).test(log().slice(antes3)));
    sql(`update "Usuario" set email='${EQ}' where email='${EQ2}'`);
  } catch (e) { ok('Execução sem erro', false, String(e).slice(0, 200)); }
  finally { await b.close(); sql(`update "Usuario" set email='ana@empresaexemplo.com.br' where email='ana-novo-t122@x.com'`); limpa(); sql(`update "Usuario" set "senhaHash"='${hashOriginal}' where email='${IND}'`); }
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
