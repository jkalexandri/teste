// Teste da decisão #243, adaptado à #452: o script de atendimento agora é o "Script da recepção" (Atendimento IA > Recepção).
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
    // Decisão #452: o script saiu do menu ⋮ de Conversas IA e virou o "Script da recepção" (Atendimento IA > Recepção)
    await p.goto(BASE + '/conversas'); await espera(1000);
    await p.click('[data-testid=abrir-menu-pc]'); await espera(300);
    ok('O botão "Script de Atendimento" saiu do menu ⋮ de Conversas IA (#452)', (await p.locator('[data-testid=botao-script-atendimento]').count()) === 0);
    await p.goto(BASE + '/atendimento-ia/recepcao', { waitUntil: 'networkidle' });
    const caixa = p.locator('[data-testid=script-recepcao-texto]'); const salvar = p.locator('[data-testid=script-recepcao-salvar]');
    ok('Conta individual vê o Script da recepção, com o selo "vazio"', (await caixa.count()) === 1 && /vazio/.test(await p.locator('[data-testid=script-recepcao]').innerText()));
    ok('Sem mudança o Salvar fica desativado', await salvar.isDisabled());
    await caixa.fill('Cumprimente pelo nome. Faça uma pergunta por vez. SCRIPT-E2E-243');
    ok('O contador de letras acompanha o texto', /\d+ de 20\.000 letras/.test(await p.locator('[data-testid=script-recepcao]').innerText()));
    await salvar.click();
    ok('Salvar grava o script na ficha da conta', await ate(() => db() === 'Cumprimente pelo nome. Faça uma pergunta por vez. SCRIPT-E2E-243'));
    await p.reload({ waitUntil: 'networkidle' });
    ok('Depois de recarregar a caixa traz o texto salvo e o selo "em uso"', (await caixa.inputValue()).includes('SCRIPT-E2E-243') && /em uso/.test(await p.locator('[data-testid=script-recepcao]').innerText()));
    await caixa.fill(''); await salvar.click();
    ok('Salvar com a caixa vazia apaga o script', await ate(() => db() === ''));
    ok('A caixa limita o texto a 20.000 letras', (await caixa.getAttribute('maxlength')) === '20000');

    // Quem não edita a ficha (Usuário de uma empresa) não altera o script
    const pa = await entrar('ana@empresaexemplo.com.br', 'User@12345678', 'Módulo Business');
    await pa.goto(BASE + '/atendimento-ia/recepcao', { waitUntil: 'networkidle' });
    const caixaAna = pa.locator('[data-testid=script-recepcao-texto]');
    ok('Usuário de empresa (não administrador) não altera o script', (await caixaAna.count()) === 0 || ((await caixaAna.isDisabled()) && (await pa.locator('[data-testid=script-recepcao-salvar]').count()) === 0));
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { sql(`update "FichaEmpresa" set "scriptAtendimento"='${antes.replace(/'/g, "''")}' where "empresaId"='${EMP_IND}'`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
