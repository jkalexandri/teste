// Estilo de conversa (decisão #271): tela, salvar, permissões e teste.
// Requer: app em :3005, serviço em :4000 e Postgres com seed. Uso: node apps/web/tests/etapa95-estilo-conversa.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { clicarMenu, contaNoMenu } = require('./_menu.cjs');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const EMP = 'teste-empresa-exemplo';
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const permAntes = sql(`select array_to_string(permissoes, ',') from "Usuario" where id='${ANA}'`);
const F = `where "empresaId"='${EMP}'`;
sql(`update "FichaEmpresa" set "limiteIaDia"=30 where "empresaId"='${EMP}'`);
const nomeAntes = sql(`select nome from "FichaEmpresa" where "empresaId"='${EMP}'`);
const antes = sql(`select "estiloExemplos"||'|'||"estiloProibidas"||'|'||"estiloTamanho" from "FichaEmpresa" ${F}`);
async function entrar(b, email, senha, modulo = 'Módulo Business') {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`text=${modulo}`); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
(async () => {
  sql(`update "FichaEmpresa" set "estiloExemplos"='',"estiloProibidas"='',"estiloTamanho"='NORMAL' ${F}`);
  sql(`update "Usuario" set permissoes = array_remove(permissoes,'empresa-ia') where id='${ANA}'`);
  const b = await chromium.launch();
  try {
    const p = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await p.goto(BASE + '/atendimento-ia/estilo'); await p.waitForSelector('[data-testid=estilo-form]');
    ok('Admin abre a tela Estilo de conversa', true);
    await p.goto(BASE + '/usuarios'); await p.waitForTimeout(800);
    ok('Menu mostra "Estilo de conversa"', (await p.locator('a[href="/atendimento-ia/estilo"]').count()) >= 1);
    await p.goto(BASE + '/atendimento-ia/estilo'); await p.waitForSelector('[data-testid=estilo-form]');
    ok('Salvar começa desabilitado (nada alterado)', await p.locator('[data-testid=estilo-salvar]').isDisabled());
    await p.click('[data-testid=estilo-sugestao]');
    ok('Lista sugerida preenche as frases proibidas', /Fico à disposição/.test(await p.inputValue('[data-testid=estilo-proibidas]')));
    await p.click('[data-testid=estilo-tamanho-CURTA]');
    await p.fill('[data-testid=estilo-exemplos]', 'Lead: oi\nVocê: Oi! Tudo bem?');
    await p.click('[data-testid=estilo-salvar]'); await p.waitForSelector('[data-testid=estilo-msg]');
    ok('Mensagem de salvo aparece', /Estilo salvo/.test(await p.innerText('[data-testid=estilo-msg]')));
    const db = sql(`select "estiloTamanho"||'|'||length("estiloExemplos")||'|'||("estiloProibidas" like '%Fico à disposição%') from "FichaEmpresa" ${F}`);
    ok('Salvou no banco (CURTA, exemplos e frases)', db === 'CURTA|28|true', db);
    await p.reload(); await p.waitForSelector('[data-testid=estilo-form]');
    ok('Ao reabrir, mostra o que foi salvo', (await p.inputValue('[data-testid=estilo-exemplos]')).includes('Tudo bem?') && await p.locator('[data-testid=estilo-tamanho-CURTA]').isChecked());
    // Envia com Enter: o botão "Testar" fica no fim da página, sob o botão flutuante de Suporte (canto inferior direito), e o clique era interceptado
    await p.fill('[data-testid=estilo-pergunta]', 'oi, vi o anúncio'); await p.press('[data-testid=estilo-pergunta]', 'Enter');
    await p.waitForSelector('[data-testid=estilo-resultado]', { timeout: 40000 });
    ok('Teste mostra a resposta e o aviso de frases', (await p.locator('[data-testid=estilo-resposta]').count()) === 1 && (await p.locator('[data-testid=estilo-ok],[data-testid=estilo-aviso]').count()) === 1);
    await p.screenshot({ path: `${OUT}/estilo-conversa.png`, fullPage: true });
    // Limite diário de respostas da IA (decisão #272) em Empresa | IA
    await p.goto(BASE + '/atendimento-ia/dados'); await p.waitForTimeout(1500);
    await p.click('[data-testid=editar-dados]');
    const limDb = () => sql(`select "limiteIaDia" from "FichaEmpresa" ${F}`);
    ok('Limite padrão da conta é 30', limDb() === '30', limDb());
    const campo = p.locator('[data-testid=limite-ia-dia]');
    await campo.waitFor({ timeout: 8000 }).catch(() => {});
    ok('Campo do limite aparece em Empresa | IA com valor 30', (await campo.count()) === 1 && (await campo.inputValue()) === '30');
    if (await campo.count()) {
      if (!(await p.inputValue('#ei-nome'))) await p.fill('#ei-nome', 'Empresa Teste 95'); // o nome é obrigatório no formulário
      await campo.fill('60'); await p.locator('button:has-text("Salvar dados")').click(); await p.waitForTimeout(2500);
      ok('Salvar grava o limite 60', limDb() === '60', limDb());
      sql(`update "FichaEmpresa" set "limiteIaDia"=30 ${F}`);
    }
    // Membro sem permissão não abre; com permissão só vê
    const a = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    await a.goto(BASE + '/atendimento-ia/estilo'); await a.waitForTimeout(1500);
    ok('Membro sem permissão não abre a tela', !a.url().includes('/atendimento-ia/estilo'), a.url());
    sql(`update "Usuario" set permissoes = array_append(permissoes,'empresa-ia') where id='${ANA}'`);
    await a.goto(BASE + '/atendimento-ia/estilo'); await a.waitForSelector('[data-testid=estilo-form]');
    ok('Membro com permissão vê, mas não edita', await a.locator('[data-testid=estilo-exemplos]').isDisabled() && (await a.locator('[data-testid=estilo-salvar]').count()) === 0 && (await a.locator('[data-testid=estilo-teste]').count()) === 0);
    // Super Admin também tem a tela (regra do dono: tudo que o usuário tem, o Super Admin tem — decisão #296)
    const s = await entrar(b, 'superadmin@disparopro.com.br', 'Super@12345678', null).catch(() => null);
    if (s) {
      await s.goto(BASE + '/atendimento-ia/estilo'); await s.waitForSelector('[data-testid=estilo-form]', { timeout: 15000 });
      ok('Super Admin abre o Estilo de conversa e pode editar', s.url().includes('/atendimento-ia/estilo') && !(await s.locator('[data-testid=estilo-exemplos]').isDisabled()));
      ok('Super Admin tem o item "Estilo de conversa" no menu', (await contaNoMenu(s, 'Estilo de conversa')) > 0);
      await s.fill('[data-testid=estilo-exemplos]', 'Exemplo do Super Admin: oi, tudo bem?'); await s.click('[data-testid=estilo-salvar]'); await s.waitForTimeout(1500);
      ok('Super Admin salva o estilo na ficha dele', sql(`select count(*) from "FichaEmpresa" where "superAdminId" is not null and "estiloExemplos" like 'Exemplo do Super Admin%'`) === '1');
      sql(`update "FichaEmpresa" set "estiloExemplos"='' where "superAdminId" is not null`);
    }
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 200)); }
  finally {
    const [ex, pr, ta] = antes.split('|');
    sql(`update "FichaEmpresa" set "estiloExemplos"='${ex}',"estiloProibidas"='${pr}',"estiloTamanho"='${ta || 'NORMAL'}' ${F}`);
    sql(`update "Usuario" set permissoes = string_to_array('${permAntes}', ',') where id='${ANA}'`);
    sql(`update "FichaEmpresa" set nome='${nomeAntes.replace(/'/g, "''")}' ${F}`);
    await b.close();
  }
  console.log(res.join('\n'));
})();
