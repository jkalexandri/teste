// Avisos (decisão #324 — modelo 7) com o painel de Avisos da decisão #439: todos os avisos por grupo, cada um com
// WhatsApp e Celular; 13 fixos travados para o usuário; o Super Admin liga/desliga os fixos para todos; horário de silêncio.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa117-avisos-modelo7.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const logar = async (b, email, senha, aba) => {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 1100 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
  if (aba) await p.click(`text=${aba}`);
  await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
};
(async () => {
  const U = "email='usuario@disparopro.com.br'";
  const cfg = `"avisoConexao"=true, "silencioAtivo"=false, "silencioDe"='22:00', "silencioAte"='07:00', "numeroAvisos"=null, "avisoCanais"='{}'`;
  const fixosAntes = sql(`select coalesce("avisosFixos"::text,'{}') from "ConfigVenda" where id='config'`) || '{}';
  sql(`update "Usuario" set ${cfg} where ${U}`);
  sql(`update "Usuario" set "avisoCanais"='{}' where email='superadmin@disparopro.com.br'`);
  sql(`update "ConfigVenda" set "avisosFixos"='{}' where id='config'`);
  const b = await chromium.launch();
  const linhas = (q) => q.locator('[data-testid^="aviso-"]');
  try {
    const p = await logar(b, 'usuario@disparopro.com.br', 'User@12345678');
    await p.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
    ok('Usuário: 23 avisos na tela', (await linhas(p).count()) === 23, String(await linhas(p).count()));
    ok('Usuário: 13 avisos fixos travados ("Sempre ligado")', (await p.locator('[data-testid=sempre-ligado]').count()) === 13 && (await p.locator('[data-testid="aviso-numero-queda"] input:disabled').count()) === 2);
    ok('Usuário: sem o grupo Plataforma nem o bloco dos fixos', (await p.locator('[data-testid="grupo-Plataforma"]').count()) === 0 && (await p.locator('[data-testid=avisos-fixos]').count()) === 0);
    ok('Conexão segura vem ligada nos dois canais', (await p.locator('input[name="w:conexao"]').isChecked()) && (await p.locator('input[name="c:conexao"]').isChecked()));
    ok('Início de campanha vem desligado', !(await p.locator('input[name="w:campanha-inicio"]').isChecked()));
    ok('Faixa de status e bloco de silêncio existem', (await p.locator('[data-testid=status-avisos]').count()) === 1 && (await p.locator('[data-testid=silencio]').count()) === 1);

    // Só o celular da conexão desligado + silêncio com horários novos
    await p.locator('input[name="c:conexao"]').uncheck();
    await p.locator('input[name=silencioAtivo]').check();
    await p.fill('input[name=silencioDe]', '21:30'); await p.fill('input[name=silencioAte]', '06:45');
    await p.click('button:has-text("Salvar")'); await espera(1200);
    ok('Salvo no banco (WhatsApp ligado, Celular desligado)', sql(`select ("avisoCanais"->'conexao'->>'w')||'|'||("avisoCanais"->'conexao'->>'c')||'|'||"avisoConexao"||'|'||"silencioAtivo"||'|'||"silencioDe"||'|'||"silencioAte" from "Usuario" where ${U}`) === 'true|false|true|true|21:30|06:45');
    ok('Fixos não são gravados pelo usuário', sql(`select coalesce("avisoCanais"->>'numero-queda','') from "Usuario" where ${U}`) === '');
    await p.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
    ok('Recarrega com os valores salvos', (await p.locator('input[name="w:conexao"]').isChecked()) && !(await p.locator('input[name="c:conexao"]').isChecked()) && (await p.inputValue('input[name=silencioDe]')) === '21:30');
    await p.locator('input[name=silencioAtivo]').uncheck(); await p.click('button:has-text("Salvar")'); await espera(1200);
    ok('Silêncio desligado guarda os horários', sql(`select "silencioAtivo"||'|'||"silencioDe"||'|'||"silencioAte" from "Usuario" where ${U}`) === 'false|21:30|06:45');
    await p.click('[data-testid=alterar-numero]'); await p.fill('#numeroAvisos', '123'); await p.click('button:has-text("Salvar")'); await espera(800);
    ok('Número inválido é recusado', sql(`select coalesce("numeroAvisos",'') from "Usuario" where ${U}`) === '');

    // Decisão #447: Celular (app) embaixo da metade da direita no PC largo e botão Restaurar configurações
    const pos = await p.evaluate(() => { const c = document.querySelector('[data-testid=cartao-celular]').getBoundingClientRect(), g = document.querySelector('[data-testid=grade-avisos]').getBoundingClientRect(); return c.left > g.left + g.width / 2 - 20 && c.top < g.bottom; });
    ok('PC: Celular (app) fica na metade da direita, dentro da grade', pos);
    await p.fill('#numeroAvisos', ''); // o passo anterior deixou um número inválido no campo
    await p.locator('input[name="w:respondeu"]').uncheck(); await p.locator('input[name="w:campanha-fim"]').check();
    await p.click('[data-testid=restaurar-avisos]'); await espera(300);
    ok('Restaurar: volta ao padrão na tela (Celular da conexão e Lead respondeu ligados, Fim de campanha desligado)', (await p.locator('input[name="c:conexao"]').isChecked()) && (await p.locator('input[name="w:respondeu"]').isChecked()) && !(await p.locator('input[name="w:campanha-fim"]').isChecked()) && !(await p.locator('input[name="c:campanha-inicio"]').isChecked()));
    ok('Restaurar: não muda o horário de silêncio', (await p.inputValue('input[name=silencioDe]')) === '21:30');
    ok('Restaurar: sem Salvar nada é gravado', sql(`select "avisoCanais"->'conexao'->>'c' from "Usuario" where ${U}`) === 'false');
    await p.click('button[type=submit]:has-text("Salvar")'); await espera(1200);
    ok('Restaurar + Salvar grava o padrão', sql(`select ("avisoCanais"->'conexao'->>'c')||'|'||("avisoCanais"->'campanha-fim'->>'w')||'|'||"silencioDe" from "Usuario" where ${U}`) === 'true|false|21:30');

    // Super Admin: bloco dos fixos (vale para todos) e todos os avisos para ele mesmo
    const sa = await logar(b, 'superadmin@disparopro.com.br', 'Super@12345678');
    await sa.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
    ok('Super Admin: bloco dos 13 avisos fixos', (await sa.locator('[data-testid=avisos-fixos] [data-testid^="aviso-f"]').count()) === 13);
    ok('Super Admin: 34 avisos dele mesmo, com o grupo Plataforma, nenhum travado', (await sa.locator('[data-testid^="grupo-"] [data-testid^="aviso-"]').count()) === 34 && (await sa.locator('[data-testid="grupo-Plataforma"]').count()) === 1 && (await sa.locator('[data-testid=sempre-ligado]').count()) === 0);
    await sa.locator('input[name="fw:numero-queda"]').uncheck(); await sa.locator('input[name="fc:numero-queda"]').uncheck();
    await sa.locator('input[name="c:ia-limite"]').uncheck();
    await sa.click('button:has-text("Salvar")'); await espera(1200);
    ok('Super Admin desliga um fixo para todos', sql(`select ("avisosFixos"->'numero-queda'->>'w')||'|'||("avisosFixos"->'numero-queda'->>'c')||'|'||("avisosFixos"->'ia-limite'->>'c') from "ConfigVenda" where id='config'`) === 'false|false|true');
    await p.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
    ok('Fixo desligado para todos some da tela do usuário', (await p.locator('[data-testid="aviso-numero-queda"]').count()) === 0 && (await linhas(p).count()) === 22);

    // Admin da Empresa: mesma tela do usuário
    const ad = await logar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Módulo Business');
    await ad.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
    ok('Admin da Empresa: mesma lista do usuário + silêncio', (await linhas(ad).count()) === 22 && (await ad.locator('[data-testid=silencio]').count()) === 1);

    // Texto nunca estoura (regra do dono): 320 px
    const m = await (await b.newContext({ viewport: { width: 320, height: 640 }, storageState: await p.context().storageState() })).newPage();
    await m.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
    ok('320 px: nada passa da tela', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('[data-testid^="aviso-"]')].every((e) => e.scrollWidth <= e.clientWidth + 1)));
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally {
    sql(`update "Usuario" set ${cfg} where ${U}`);
    sql(`update "Usuario" set "avisoCanais"='{}' where email='superadmin@disparopro.com.br'`);
    sql(`update "ConfigVenda" set "avisosFixos"='${fixosAntes.replace(/'/g, "''")}' where id='config'`);
    await b.close();
  }
  console.log(res.join('\n'));
})();
