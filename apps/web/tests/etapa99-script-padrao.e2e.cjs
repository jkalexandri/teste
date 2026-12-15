// Script padrão do Conversas IA (decisão #279): o Super Admin define; o botão "Script padrão" coloca o texto na caixa de qualquer cliente.
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa99-script-padrao.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const TEXTO = 'PADRAO-99: Você é [NOME DA IA]. Cumprimente e pergunte o que o lead procura.';
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const EMP = sql(`select "empresaId" from "Usuario" where id='${U}'`);
const padraoAntes = sql(`select coalesce("scriptPadraoAtendimento",'') from "ConfigVenda" where id='config'`);
const scriptAntes = sql(`select "scriptAtendimento" from "FichaEmpresa" where "empresaId"='${EMP}'`);
const qualAntes = sql(`select coalesce("sugestaoQualificar",'') from "ConfigVenda" where id='config'`);
async function entrar(b, email, senha, modulo) {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); if (modulo) await p.click(`text=${modulo}`); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
// Computador (decisão #434): o Script de Atendimento fica no menu ⋮ do topo da lista
async function abrirScript(p) {
  await p.click('[data-testid=abrir-menu-pc]');
  await p.click('[data-testid=script-menu-pc] [data-testid=botao-script-atendimento]');
}
(async () => {
  sql(`update "ConfigVenda" set "scriptPadraoAtendimento"=null where id='config'`);
  sql(`update "FichaEmpresa" set "scriptAtendimento"='' where "empresaId"='${EMP}'`);
  const b = await chromium.launch();
  try {
    const c = await entrar(b, 'usuario@disparopro.com.br', 'User@12345678', 'Módulo Individual');
    await c.goto(BASE + '/conversas'); await abrirScript(c);
    ok('Sem script padrão definido: o botão fica desativado', await c.locator('[data-testid=script-padrao-botao]').isDisabled());
    ok('Cliente não vê o botão de definir o padrão', (await c.locator('[data-testid=definir-script-padrao]').count()) === 0);
    await c.close();

    const s = await entrar(b, 'superadmin@disparopro.com.br', 'Super@12345678');
    await s.goto(BASE + '/conversas'); await abrirScript(s);
    await s.fill('[data-testid=texto-script-atendimento]', TEXTO);
    ok('Super Admin vê o botão "Definir como script padrão"', (await s.locator('[data-testid=definir-script-padrao]').count()) === 1);
    await s.click('[data-testid=definir-script-padrao]'); await s.waitForTimeout(2000);
    ok('Definiu no banco (campo próprio do Conversas IA)', sql(`select "scriptPadraoAtendimento" from "ConfigVenda" where id='config'`) === TEXTO);
    ok('Não mexeu no texto sugestão do "Como qualificar" nem no script do próprio Super Admin', sql(`select coalesce("sugestaoQualificar",'') from "ConfigVenda" where id='config'`) === qualAntes && !sql(`select "scriptAtendimento" from "FichaEmpresa" where "superAdminId" is not null limit 1`).includes('PADRAO-99'));
    await s.close();

    const c2 = await entrar(b, 'usuario@disparopro.com.br', 'User@12345678', 'Módulo Individual');
    await c2.goto(BASE + '/conversas'); await abrirScript(c2);
    ok('Com script padrão definido: o botão do cliente fica ativo', await c2.locator('[data-testid=script-padrao-botao]').isEnabled());
    await c2.click('[data-testid=script-padrao-botao]');
    ok('O botão coloca o texto padrão na caixa', (await c2.inputValue('[data-testid=texto-script-atendimento]')) === TEXTO);
    ok('Ainda não salvou o script do cliente (só depois de Salvar)', sql(`select "scriptAtendimento" from "FichaEmpresa" where "empresaId"='${EMP}'`) === '');
    await c2.screenshot({ path: `${OUT}/script-padrao.png` });
    await c2.fill('[data-testid=texto-script-atendimento]', TEXTO.replace('[NOME DA IA]', 'Júlia'));
    await c2.click('[data-testid=salvar-script-atendimento]'); await c2.waitForTimeout(1500);
    ok('Cliente ajusta e salva: fica o texto dele', sql(`select "scriptAtendimento" from "FichaEmpresa" where "empresaId"='${EMP}'`).includes('Júlia'));
    // Segurança: o cliente não consegue definir o padrão (ação do servidor recusa)
    ok('O padrão global não mudou com o salvamento do cliente', sql(`select "scriptPadraoAtendimento" from "ConfigVenda" where id='config'`) === TEXTO);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 200)); }
  finally {
    sql(`update "ConfigVenda" set "scriptPadraoAtendimento"=${padraoAntes ? `'${padraoAntes.replace(/'/g, "''")}'` : 'null'} where id='config'`);
    sql(`update "FichaEmpresa" set "scriptAtendimento"='${scriptAntes.replace(/'/g, "''")}' where "empresaId"='${EMP}'`);
    await b.close();
  }
  console.log(res.join('\n'));
})();
