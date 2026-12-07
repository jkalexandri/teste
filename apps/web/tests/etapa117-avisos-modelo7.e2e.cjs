// Avisos modelo 7 (v1.142.0, decisão #324): cartões por aviso, conexão segura com liga/desliga e horário de silêncio.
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
  const cfg = `"avisoConexao"=true, "silencioAtivo"=false, "silencioDe"='22:00', "silencioAte"='07:00', "numeroAvisos"=null`;
  sql(`update "Usuario" set ${cfg} where ${U}`);
  const b = await chromium.launch();
  try {
    const p = await logar(b, 'usuario@disparopro.com.br', 'User@12345678');
    await p.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
    ok('6 cartões de aviso', (await p.locator('[data-testid^=aviso-aviso]').count()) === 6);
    ok('Cartão Conexão segura (IP) com selo NOVO e exemplo', /NOVO/.test(await p.locator('[data-testid=aviso-avisoConexao]').innerText()) && /Trocando seu IP/.test(await p.locator("[data-testid=aviso-avisoConexao]").innerText()));
    ok('Conexão segura vem ligada', await p.locator('input[name=avisoConexao]').isChecked());
    ok('Faixa de status e bloco de silêncio existem', (await p.locator('[data-testid=status-avisos]').count()) === 1 && (await p.locator('[data-testid=silencio]').count()) === 1);
    ok('Silêncio vem desligado', !(await p.locator('input[name=silencioAtivo]').isChecked()));

    // Desliga conexão e liga silêncio com horários novos
    await p.locator('input[name=avisoConexao]').uncheck();
    ok('Cartão desligado mostra "Desligado"', /Desligado/.test(await p.locator('[data-testid=aviso-avisoConexao]').innerText()));
    await p.locator('input[name=silencioAtivo]').check();
    await p.fill('input[name=silencioDe]', '21:30'); await p.fill('input[name=silencioAte]', '06:45');
    ok('Com silêncio ligado: Quente "Espera o silêncio"', /Espera o silêncio/.test(await p.locator('[data-testid=aviso-avisoQuente]').innerText()));
    await p.click('button:has-text("Salvar")'); await espera(1200);
    ok('Salvo no banco', sql(`select "avisoConexao"||'|'||"silencioAtivo"||'|'||"silencioDe"||'|'||"silencioAte" from "Usuario" where ${U}`) === 'false|true|21:30|06:45');
    await p.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
    ok('Recarrega com os valores salvos', !(await p.locator('input[name=avisoConexao]').isChecked()) && (await p.locator('input[name=silencioAtivo]').isChecked()) && (await p.inputValue('input[name=silencioDe]')) === '21:30');
    await p.locator('input[name=avisoConexao]').check();
    ok('Conexão ligada com silêncio: "Ignora o silêncio"', /Ignora o silêncio/.test(await p.locator('[data-testid=aviso-avisoConexao]').innerText()));

    // Desligar o silêncio mantém os horários salvos
    await p.locator('input[name=silencioAtivo]').uncheck(); await p.click('button:has-text("Salvar")'); await espera(1200);
    ok('Silêncio desligado guarda os horários', sql(`select "silencioAtivo"||'|'||"silencioDe"||'|'||"silencioAte" from "Usuario" where ${U}`) === 'false|21:30|06:45');
    // Número inválido continua recusado
    await p.click('[data-testid=alterar-numero]'); await p.fill('#numeroAvisos', '123'); await p.click('button:has-text("Salvar")'); await espera(800);
    ok('Número inválido é recusado', sql(`select coalesce("numeroAvisos",'') from "Usuario" where ${U}`) === '');

    // Paridade: Admin da Empresa e Super Admin têm a mesma tela
    for (const [em, se, nome, aba] of [['admin-empresa@empresaexemplo.com.br', 'Admin@12345678', 'Admin da Empresa', 'Módulo Business'], ['superadmin@disparopro.com.br', 'Super@12345678', 'Super Admin', null]]) {
      const q = await logar(b, em, se, aba);
      await q.goto(BASE + '/avisos', { waitUntil: 'networkidle' });
      ok(`${nome}: mesma tela (6 cartões + silêncio)`, (await q.locator('[data-testid^=aviso-aviso]').count()) === 6 && (await q.locator('[data-testid=silencio]').count()) === 1);
    }
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally { sql(`update "Usuario" set ${cfg} where ${U}`); await b.close(); }
  console.log(res.join('\n'));
})();
