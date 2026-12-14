// Teste de ponta a ponta das decisões #199 e #201: fundo animado do login em TODAS as telas do Super Admin (e só nele).
// Uso: node apps/web/tests/etapa44-fundo-super-admin.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
// Decisão #430: o fundo de circuitos continua no HTML mas fica oculto (display:none) nas telas com cor da Aparência; "sem fundo" = não visível.
const semFundo = async (pg) => !(await pg.locator('[data-testid=fundo-circuitos]').first().isVisible().catch(() => false));
const { clicarMenu } = require('./_menu.cjs');
const { execSync } = require('child_process');
const sqlx = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  const entrar = async (p, email, senha, modulo) => { await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`text=${modulo}`); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard'); };
  try {
    for (const tema of ['light', 'dark']) {
      const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
      await p.addInitScript((t) => { try { localStorage.setItem('filapro-theme', t); } catch (e) { /* sem armazenamento */ } }, tema);
      await entrar(p, 'superadmin@disparopro.com.br', 'Super@12345678');
      for (const r of ['dashboard', 'online', 'atendimento', 'comunicados', 'logs', 'seguranca', 'ajuda', 'pedidos', 'empresas', 'campanhas', 'leads', 'conversas', 'planos', 'financeiro', 'despesas-ia', 'whatsapp', 'avisos', 'usuarios-individuais', 'relatorios/campanhas']) {
        await p.goto(BASE + '/' + r); await espera(900);
        ok(`${tema}: /${r} tem o fundo animado`, (await p.locator('[data-testid=fundo-circuitos]').count()) === 1);
      }
      if (tema === 'light') {
        await p.goto(BASE + '/dashboard'); await espera(1200);
        ok('O fundo é animado: tem os circuitos e os feixes de luz do login', (await p.locator('[data-testid=fundo-circuitos] svg.login-circuit').count()) === 1 && (await p.locator('[data-testid=fundo-circuitos] .light-beams, [data-testid=fundo-circuitos] [class*=beam]').count()) >= 1);
        ok('O fundo está atrás do conteúdo e não bloqueia cliques', await p.evaluate(() => { const f = document.querySelector('[data-testid=fundo-circuitos]'); const z = getComputedStyle(f); const m = document.querySelector('main').getBoundingClientRect(); const el = document.elementFromPoint(m.left + 40, m.top + 40); return z.position === 'fixed' && z.pointerEvents === 'none' && !f.contains(el); }));
        await clicarMenu(p, 'Online'); await p.waitForURL('**/online'); await espera(500);
        ok('Navegar pelo menu continua funcionando com o fundo', p.url().includes('/online'));
        await p.screenshot({ path: OUT + '/fundo-claro-online.png' });
      } else { await p.goto(BASE + '/dashboard'); await espera(1200); await p.screenshot({ path: OUT + '/fundo-escuro-dashboard.png' }); }
      await c.close();
    }
    // Tema escuro é o padrão do Super Admin (decisão #202); quem escolheu outro tema mantém a escolha; os outros perfis seguem claro
    const cd = await b.newContext({ viewport: { width: 1440, height: 900 } }); const pd = await cd.newPage();
    await entrar(pd, 'superadmin@disparopro.com.br', 'Super@12345678'); await espera(1200);
    ok('Super Admin sem preferência salva: o tema padrão é o escuro', (await pd.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark' && (await pd.evaluate(() => localStorage.getItem('filapro-theme'))) === null);
    await pd.goto(BASE + '/online'); await espera(800);
    ok('O padrão escuro vale em todas as telas do Super Admin (sem piscar claro)', (await pd.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'dark');
    await pd.click('[aria-label="Alternar tema claro e escuro"]'); await espera(500);
    ok('O Super Admin pode trocar para o claro e a escolha fica salva', (await pd.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'light' && (await pd.evaluate(() => localStorage.getItem('filapro-theme'))) === 'light');
    await pd.reload({ waitUntil: 'networkidle' }); await espera(800);
    ok('Ao recarregar continua no claro (a escolha vence o padrão)', (await pd.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'light');
    await cd.close();

    // Admin da Empresa e Usuário no tema claro (padrão) não têm o fundo
    const [a, u] = [await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()];
    await entrar(a, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business'); await espera(800);
    ok('Admin da Empresa segue no tema claro por padrão', (await a.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'light');
    ok('Admin da Empresa no tema claro (padrão) não tem o fundo animado', (await semFundo(a)));
    await entrar(u, 'ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business'); await espera(800);
    ok('Usuário no tema claro (padrão) não tem o fundo animado', (await semFundo(u)));
    // Decisões #203 e #204: Admin da Empresa e Usuário com o fundo azul em todas as telas, só no tema escuro; o claro fica como está
    for (const [nome, email, senha, modulo, rota] of [['Admin da Empresa', 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business', 'leads'], ['Usuário', 'ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business', 'leads']]) {
      const cx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const px = await cx.newPage();
      await entrar(px, email, senha, modulo); await espera(1000);
      ok(`${nome}: no tema claro continua sem o fundo (como está)`, (await semFundo(px)));
      await px.click('[aria-label="Alternar tema claro e escuro"]'); await espera(900);
      ok(`${nome}: no tema escuro o Dashboard tem o fundo animado na variação azul`, (await px.locator('[data-testid=fundo-circuitos][data-variacao=azul]').count()) === 1 && (await px.evaluate(() => getComputedStyle(document.querySelector('[data-testid=fundo-circuitos]')).filter)) !== 'none');
      await px.goto(BASE + '/' + rota); await espera(900);
      ok(`${nome}: no tema escuro as outras telas também têm o fundo azul`, (await px.locator('[data-testid=fundo-circuitos][data-variacao=azul]').count()) === 1);
      await px.click('[aria-label="Alternar tema claro e escuro"]'); await espera(700);
      ok(`${nome}: no tema claro as outras telas continuam sem o fundo`, (await semFundo(px)));
      await px.click('[aria-label="Alternar tema claro e escuro"]'); await espera(700);
      await px.goto(BASE + '/dashboard'); await espera(900);
      await px.screenshot({ path: OUT + `/fundo-dashboard-${nome.startsWith('Admin') ? 'admin' : 'usuario'}-escuro.png` });
      await px.click('[aria-label="Alternar tema claro e escuro"]'); await espera(700);
      ok(`${nome}: voltando ao tema claro o fundo some`, (await semFundo(px)));
      await cx.close();
    }
    // Super Admin no tema escuro: o fundo também usa a variação azul
    const cs = await b.newContext({ viewport: { width: 1440, height: 900 } }); const ps = await cs.newPage();
    await entrar(ps, 'superadmin@disparopro.com.br', 'Super@12345678'); await espera(1200);
    ok('Super Admin no tema escuro (padrão): fundo na variação azul', (await ps.locator('[data-testid=fundo-circuitos][data-variacao=azul]').count()) === 1);
    await ps.click('[aria-label="Alternar tema claro e escuro"]'); await espera(900);
    ok('Super Admin no tema claro: fundo na variação verde, como antes', (await ps.locator('[data-testid=fundo-circuitos][data-variacao=verde]').count()) === 1);
    await cs.close();
    // Texto do botão "Salvar leads colados" sempre visível (decisão #205): cor do texto diferente da cor de fundo, em todos os perfis e temas
    for (const [email, senha, modulo] of [['superadmin@disparopro.com.br', 'Super@12345678', null], ['ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business']]) {
      for (const tema of ['light', 'dark']) {
        const cb = await b.newContext({ viewport: { width: 1440, height: 900 } }); const pb = await cb.newPage();
        await pb.addInitScript((tm) => { try { localStorage.setItem('filapro-theme', tm); } catch (e) { /* sem armazenamento */ } }, tema);
        await entrar(pb, email, senha, modulo); await pb.goto(BASE + '/leads'); await espera(1200);
        // O botão fica dentro da janela "Adicionar leads" (aba Colar): abre antes de medir
        await pb.locator('button:has-text("Adicionar leads")').last().click(); await pb.click('[data-testid=aba-colar]'); await espera(400);
        const cores = await pb.locator('button:has-text("Salvar leads colados")').evaluate((e) => { const s = getComputedStyle(e); return { fundo: s.backgroundColor, texto: s.color }; });
        const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) * (m[3] === undefined ? 1 : m[3]); };
        ok(`"Salvar leads colados" visível (${email.startsWith('super') ? 'Super Admin' : 'Usuário'}, tema ${tema === 'light' ? 'claro' : 'escuro'})`, !/rgba\(0, 0, 0, 0\)|transparent/.test(cores.texto) && Math.abs(lum(cores.fundo) - lum(cores.texto)) > 120, JSON.stringify(cores));
        await cb.close();
      }
    }
    // Texto do cliente nos balões de mensagem sempre visível (decisão #207): Atendimento → Interessados, nos dois temas
    sqlx(`delete from "Interessado" where id='int-t207'`);
    sqlx(`insert into "Interessado"(id,"tokenHash",nome,whatsapp,"aceitouEm") values ('int-t207','hash-t207','Visitante T207','5511999990000',now())`);
    sqlx(`insert into "InteressadoMensagem"(id,"interessadoId",autor,texto,"criadoEm") values ('im1-t207','int-t207','VISITANTE','Olá, quanto custa? TEXTO-DO-CLIENTE-207',now()-interval '2 min'),('im2-t207','int-t207','IA','Resposta da IA',now()-interval '1 min')`);
    try {
      for (const tema of ['light', 'dark']) {
        const cb = await b.newContext({ viewport: { width: 1440, height: 900 } }); const pb = await cb.newPage();
        await pb.addInitScript((tm) => { try { localStorage.setItem('filapro-theme', tm); } catch (e) { /* sem armazenamento */ } }, tema);
        await entrar(pb, 'superadmin@disparopro.com.br', 'Super@12345678');
        await pb.goto(BASE + '/atendimento?aba=interessados&interessado=int-t207'); await espera(1500);
        const cores = await pb.locator('[data-autor=VISITANTE]').first().evaluate((e) => { const s = getComputedStyle(e); return { fundo: s.backgroundColor, texto: s.color }; });
        const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) * (m[3] === undefined ? 1 : m[3]); };
        ok(`Texto do cliente (Interessados) legível no tema ${tema === 'light' ? 'claro' : 'escuro'}`, /TEXTO-DO-CLIENTE-207/.test(await pb.locator('[data-autor=VISITANTE]').first().innerText()) && Math.abs(lum(cores.fundo) - lum(cores.texto)) > 120, JSON.stringify(cores));
        await cb.close();
      }
    } finally { sqlx(`delete from "Interessado" where id='int-t207'`); }
    // Reduzir movimento: os feixes ficam desligados
    const cr = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }); const pr = await cr.newPage();
    await entrar(pr, 'superadmin@disparopro.com.br', 'Super@12345678'); await espera(1000);
    ok('Com "reduzir movimento" os feixes de luz ficam desligados', await pr.evaluate(() => { const l = document.querySelector('[data-testid=fundo-circuitos] .light-beams'); return !l || getComputedStyle(l).display === 'none'; }));
  } catch (e) { ok('Erro inesperado', false, String(e.message).split('\n')[0].slice(0, 160)); }
  finally { await b.close(); }
  const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(res.join('\n')); console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
  process.exit(f ? 1 : 0);
})();
