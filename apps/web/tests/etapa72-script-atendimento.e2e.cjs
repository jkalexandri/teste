// Teste da decisão #243: botão "Script de Atendimento" em Conversas IA (popup com Limpar e Salvar) e o campo novo que a IA lê.
// Requer: site em http://localhost:3005 e Postgres com seed.
// Uso: node apps/web/tests/etapa72-script-atendimento.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const EMP_IND = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
const db = () => sql(`select "scriptAtendimento" from "FichaEmpresa" where "empresaId"='${EMP_IND}'`);
(async () => {
  sql(`delete from "TentativaLogin"`);
  const antes = db();
  sql(`update "FichaEmpresa" set "scriptAtendimento"='' where "empresaId"='${EMP_IND}'`);
  const b = await chromium.launch();
  try {
    const entrar = async (email, senha, modulo) => {
      const p = await (await b.newContext({ viewport: { width: 1250, height: 900 } })).newPage(); p.on('dialog', (d) => d.accept());
      await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`text=${modulo}`);
      await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
      return p;
    };
    const p = await entrar('usuario@disparopro.com.br', 'User@12345678');
    await p.goto(BASE + '/conversas'); await espera(1000);
    // Computador (decisão #434): o Script de Atendimento fica no menu ⋮ do topo da lista
    await p.click('[data-testid=abrir-menu-pc]'); await espera(300);
    const botao = p.locator('[data-testid=script-menu-pc] [data-testid=botao-script-atendimento]');
    // Abre o menu ⋮ quando ele estiver fechado (depois de recarregar ou de fechar o popup)
    const abrirMenu = async () => { if (!(await botao.isVisible())) { await p.click('[data-testid=abrir-menu-pc]'); await espera(300); } };
    ok('Conta individual vê o botão "Script de Atendimento" em Conversas IA', (await botao.count()) === 1 && /Script de Atendimento/.test(await botao.innerText()));
    ok('Com o script vazio o botão avisa "(vazio)"', /vazio/.test(await botao.innerText()));
    await botao.click(); await espera(400);
    const popup = p.locator('[data-testid=popup-script-atendimento]'); const caixa = p.locator('[data-testid=texto-script-atendimento]');
    ok('O botão abre um popup com a caixa de texto, Limpar e Salvar', (await popup.count()) === 1 && (await caixa.count()) === 1 && (await p.locator('[data-testid=limpar-script-atendimento]').count()) === 1 && (await p.locator('[data-testid=salvar-script-atendimento]').count()) === 1);
    ok('Com a caixa vazia o Limpar fica desativado', await p.locator('[data-testid=limpar-script-atendimento]').isDisabled());
    await caixa.fill('Cumprimente pelo nome. Faça uma pergunta por vez. SCRIPT-E2E-243');
    ok('O contador de caracteres acompanha o texto', /\d+ de 20\.000 caracteres/.test(await p.locator('[data-testid=contador-script]').innerText()));
    await p.screenshot({ path: `${OUT}/etapa72-popup.png`, fullPage: false });
    await p.click('[data-testid=salvar-script-atendimento]');
    ok('Salvar grava o script na ficha da conta e fecha o popup', await ate(() => db() === 'Cumprimente pelo nome. Faça uma pergunta por vez. SCRIPT-E2E-243') && await ate(async () => (await popup.count()) === 0));
    await p.reload({ waitUntil: 'networkidle' }); await espera(800);
    await abrirMenu();
    ok('Depois de recarregar o botão deixa de dizer "(vazio)" e o popup traz o texto salvo', !/vazio/.test(await botao.innerText()) && (await (async () => { await botao.click(); await espera(300); return caixa.inputValue(); })()).includes('SCRIPT-E2E-243'));
    await p.click('[data-testid=limpar-script-atendimento]'); await espera(200);
    ok('Limpar esvazia a caixa, mas só apaga de verdade ao Salvar', (await caixa.inputValue()) === '' && db().includes('SCRIPT-E2E-243'));
    await p.click('[data-testid=salvar-script-atendimento]');
    ok('Salvar com a caixa vazia apaga o script', await ate(() => db() === ''));
    // Limite de caracteres
    await abrirMenu(); await botao.click(); await espera(300);
    ok('A caixa limita o texto a 20.000 caracteres', (await caixa.getAttribute('maxlength')) === '20000');
    await p.keyboard.press('Escape'); await espera(300);

    // Quem não edita a ficha (Usuário de uma empresa) não vê o botão
    const pa = await entrar('ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business');
    await pa.goto(BASE + '/conversas'); await espera(1000);
    await pa.click('[data-testid=abrir-menu-pc]'); await espera(300);
    ok('Usuário de empresa (não administrador) não vê o botão', (await pa.locator('[data-testid=botao-script-atendimento]').count()) === 0);
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { sql(`update "FichaEmpresa" set "scriptAtendimento"='${antes.replace(/'/g, "''")}' where "empresaId"='${EMP_IND}'`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
