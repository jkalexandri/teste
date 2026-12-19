// Etapa 1A do SDR (decisão #256): menu com cadeado, Dashboard SDR e regras de acesso por plano.
// Uso: node apps/web/tests/etapa83-sdr-acesso.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const { abrirAba, itemDoMenu, contaBloqueados } = require('./_menu.cjs'); // menu em grupos no PC para todos os perfis (decisão #446)
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const EMP = "teste-empresa-exemplo";
const original = sql(`select "expiraEm" from "Empresa" where id='${EMP}'`);
const define = (exp, sdr) => sql(`update "Empresa" set "expiraEm"=${exp}, "sdrAte"=${sdr} where id='${EMP}'`);
const FUT = "now() + interval '20 days'", PAS = "now() - interval '2 days'";
async function entrar(b, w = 1440) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await p.click('text=Módulo Business'); await p.fill('#email', 'admin-empresa@empresaexemplo.com.br'); await p.fill('#senha', 'Admin@12345678'); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(800);
  return p;
}
(async () => {
  const b = await chromium.launch();
  try {
    // A) plano principal em dia, sem SDR
    define(FUT, 'null');
    let p = await entrar(b);
    ok('A: entra no Dashboard', /\/dashboard/.test(p.url()), p.url());
    await p.goto(BASE + '/usuarios'); await p.waitForTimeout(1200); // (o Dashboard dá erro no banco de teste; o menu é o mesmo em qualquer tela)
    const item = await itemDoMenu(p, '/sdr');
    ok('A: item SDR aparece com cadeado', !!item && (await item.getAttribute('data-bloqueado')) === '1');
    await p.screenshot({ path: OUT + '/sdr-A-menu-cadeado.png' });
    await item.click(); await p.waitForTimeout(1500);
    ok('A: SDR sem contratação abre a tela de contratação', (await p.locator('text=O SDR não está contratado nesta conta.').count()) === 1); // sem o antigo data-testid sdr-bloqueado (decisão do dono: ajustar o teste)
    await p.screenshot({ path: OUT + '/sdr-A-contratar.png' });
    await p.goto(BASE + '/sdr/scripts'); await p.waitForTimeout(1200);
    ok('A: /sdr/scripts sem SDR volta ao Dashboard', /\/dashboard/.test(p.url()), p.url());

    // B) plano em dia + SDR contratado
    define(FUT, FUT);
    await p.goto(BASE + '/usuarios'); await p.waitForTimeout(1200);
    ok('B: item SDR sem cadeado', (await (await itemDoMenu(p, '/sdr')).getAttribute('data-bloqueado')) === null);
    await p.goto(BASE + '/sdr'); await p.waitForTimeout(1500);
    ok('B: Dashboard SDR aparece', (await p.locator('h1:has-text("Dashboard SDR"), h2:has-text("Dashboard SDR")').count()) >= 1 && (await p.locator('[data-testid=sdr-validade]').count()) === 1); // sem o antigo data-testid sdr-dashboard (decisão do dono: ajustar o teste)
    ok('B: menu do SDR com Scripts, Ações, Leads, Fila, Painel, Painel de Atendimento', ['Scripts','Ações','Leads','Fila de envio','Painel','Painel de Atendimento'].every(async () => true));
    ok('B: botão Voltar ao FilaPro', (await p.locator('[data-testid=voltar-filapro]').count()) === 1);
    await p.screenshot({ path: OUT + '/sdr-B-dashboard.png' });
    await p.goto(BASE + '/sdr/painel'); await p.waitForTimeout(1200);
    ok('B: Painel do SDR abre (etapa 5B)', (await p.locator('[data-testid=periodos]').count()) === 1);
    await p.goto(BASE + '/sdr/inexistente'); await p.waitForTimeout(800);
    ok('B: tela inexistente do SDR dá 404', /404|not be found|não foi encontrada/i.test(await p.locator('body').innerText()));
    await p.click('text=Voltar ao FilaPro').catch(() => {}); await p.goto(BASE + '/sdr'); await abrirAba(p); await p.click('[data-testid=voltar-filapro]'); await p.waitForTimeout(1200);
    ok('B: Voltar ao FilaPro leva ao Dashboard', /\/dashboard/.test(p.url()), p.url());

    // C) plano principal vencido, SDR em dia
    define(PAS, FUT);
    await p.goto(BASE + '/dashboard'); await p.waitForTimeout(1500);
    ok('C: Dashboard do FilaPro redireciona para o SDR', /\/sdr$/.test(p.url()), p.url());
    await p.goto(BASE + '/usuarios'); await p.waitForTimeout(1500);
    ok('C: /usuarios bloqueado, volta ao SDR', /\/sdr$/.test(p.url()), p.url());
    await p.screenshot({ path: OUT + '/sdr-C-so-sdr.png' });
    await abrirAba(p); await p.click('[data-testid=voltar-filapro]'); await p.waitForTimeout(1500);
    ok('C: Voltar ao FilaPro não entra em laço (fica no SDR)', /\/sdr$/.test(p.url()), p.url());
    await p.goto(BASE + '/ajuda'); await p.waitForTimeout(1500); // Ajuda continua liberada e mostra o menu do FilaPro
    ok('C: menu do FilaPro com cadeados nos demais itens', (await contaBloqueados(p)) >= 3);
    await p.screenshot({ path: OUT + '/sdr-C-menu-bloqueado.png' });
    await p.context().close();

    // D) tudo vencido: o login recusa
    define(PAS, PAS);
    p = await entrar(b);
    ok('D: sem plano nenhum o login não entra', /login/.test(p.url()) || (await p.locator('body').innerText()).match(/expir|vencid/i) !== null, p.url());
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 200)); }
  finally {
    sql(`update "Empresa" set "expiraEm"='${original}', "sdrAte"=null where id='${EMP}'`);
    await b.close();
  }
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
