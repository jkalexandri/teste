// Menus flutuantes fecham ao tocar fora ou ao focar/digitar em outro campo: menu ⋯ da nova campanha (celular),
// menu da foto do perfil e menu ⋮ da barra de seleção das conversas.
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa112-menus-fecham-fora.e2e.cjs
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const limpar = () => { sql(`delete from "Lead" where id like 't112-%'`); sql(`delete from "FotoUsuario"`); sql(`update "Usuario" set "fotoEm"=null`); };
(async () => {
  limpar();
  for (let i = 1; i <= 2; i++) sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","ultimaMensagemEm","naoLidas","atualizadoEm") values ('t112-${i}','T112${i}','Contato ${i}','551198${i}0000${i}','${U}',9${i}00,now(),0,now())`);
  const b = await chromium.launch();
  try {
    const login = async (p) => { await p.goto(BASE + '/login'); await p.fill('input[type=email]', 'usuario@disparopro.com.br'); await p.fill('input[type=password]', 'User@12345678'); await p.click('button[type=submit]:has-text("Entrar")'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }); };
    const limpa = (p) => p.evaluate(() => { document.querySelector('[data-testid=popup-sem-conexao]')?.remove(); document.querySelector('nextjs-portal')?.remove(); });
    // ----- Celular: nova campanha -----
    const m = await (await b.newContext({ ...devices['Pixel 7'], viewport: { width: 360, height: 780 } })).newPage();
    await login(m);
    await m.goto(BASE + '/campanhas?aba=nova'); await m.waitForSelector('[data-testid=menu-mais-campanha]'); await limpa(m);
    await m.click('[data-testid=menu-mais-campanha]');
    ok('Menu ⋯ abre', await m.locator('[data-testid=menu-mais-lista]').isVisible());
    await m.mouse.click(180, 400); await m.waitForTimeout(300);
    ok('Tocar fora fecha o menu ⋯', (await m.locator('[data-testid=menu-mais-lista]').count()) === 0);
    await m.click('[data-testid=menu-mais-campanha]');
    await m.locator('input, textarea').first().focus(); await m.waitForTimeout(300);
    ok('Focar outro campo fecha o menu ⋯', (await m.locator('[data-testid=menu-mais-lista]').count()) === 0);
    await m.click('[data-testid=menu-mais-campanha]'); await m.click('[data-testid=menu-mais-campanha]'); await m.waitForTimeout(200);
    ok('Tocar no ⋯ de novo ainda alterna (abre/fecha)', (await m.locator('[data-testid=menu-mais-lista]').count()) === 0);
    await m.click('[data-testid=menu-mais-campanha]'); await m.click('[data-testid=cancelar-campanha-menu]'); await m.waitForTimeout(400);
    await m.waitForURL(/aba=rascunho/, { timeout: 8000 }).catch(() => {});
    ok('Item do menu continua funcionando (campanha vazia: sai para Rascunhos)', /aba=rascunho/.test(m.url()));
    // ----- Celular: seleção nas conversas -----
    await m.goto(BASE + '/conversas'); await m.waitForSelector('[data-testid=conversa-linha]'); await limpa(m);
    await m.locator('[data-testid=conversa-linha][data-lead=t112-1]').click({ delay: 700 }); await m.waitForTimeout(300);
    await m.click('[data-testid=sel-mais]'); 
    ok('Menu da barra de seleção abre', await m.locator('[data-testid=menu-sel-lista]').isVisible());
    await m.locator('[data-testid=qtd-selecionadas]').click({ force: true }); await m.waitForTimeout(300);
    ok('Tocar fora do menu fecha só o menu (seleção continua)', (await m.locator('[data-testid=menu-sel-lista]').count()) === 0 && (await m.locator('[data-testid=barra-selecao]').count()) === 1);
    // ----- Computador: foto do perfil -----
    const pc = await (await b.newContext({ viewport: { width: 1280, height: 700 } })).newPage();
    await login(pc); await pc.goto(BASE + '/dashboard'); await pc.waitForSelector('[data-testid=foto-perfil]'); await limpa(pc);
    await pc.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').fillRect(0, 0, 64, 64);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8)); const dt = new DataTransfer(); dt.items.add(new File([blob], 'x.jpg', { type: 'image/jpeg' }));
      const i = document.querySelector('[data-testid=foto-perfil-arquivo]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await pc.waitForSelector('[data-testid=foto-perfil] img', { timeout: 15000 });
    await pc.click('[data-testid=foto-perfil]');
    ok('Menu da foto abre', await pc.locator('[data-testid=remover-foto]').isVisible());
    await pc.mouse.click(700, 450); await pc.waitForTimeout(300);
    ok('Tocar fora fecha o menu da foto', (await pc.locator('[data-testid=remover-foto]').count()) === 0);
  } finally { await b.close(); limpar(); }
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})().catch((e) => { console.error(e); try { limpar(); } catch {} process.exit(1); });
