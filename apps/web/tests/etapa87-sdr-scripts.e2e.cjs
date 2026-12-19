// SDR Etapa 2: Scripts (CRUD, regra de aprovar) e Simulador (conversa, passo, outro dia, reiniciar).
// Requer: app em :3005, serviço 24/7 em :4000 (IA simulada) e Postgres com seed.
// Uso: node apps/web/tests/etapa87-sdr-scripts.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { itemDoMenu } = require('./_menu.cjs'); // menu em grupos no PC para todos os perfis (decisão #446)
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const sdrAntes = sql(`select coalesce("sdrAte"::text,'') from "Empresa" where id='${EMP}'`);
const convAntes = sql(`select count(*) from "SdrConversa"`);
const usoAntes = Number(sql(`select count(*) from "UsoIA"`));
const SCRIPT = 'Passo 1: Abertura\nPasso 2: Região\nPasso 3: Opção\n  texto   com   espaços  e acentuação ção';
async function entrar(b, email, senha) {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 1000 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
(async () => {
  sql(`delete from "SdrScript" where "empresaId"='${EMP}'`);
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  const b = await chromium.launch();
  try {
    // Equipe (não dona): sem Scripts/Simulador no menu e sem acesso direto
    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    await ana.goto(BASE + '/sdr'); await espera(800);
    ok('Equipe não vê Scripts no menu do SDR', (await itemDoMenu(ana, '/sdr/scripts')) === null);
    const r1 = await ana.goto(BASE + '/sdr/scripts').catch(() => null); await espera(1200);
    ok('Equipe não abre /sdr/scripts', !ana.url().endsWith('/sdr/scripts') || (r1 && r1.status() === 404), ana.url());

    const p = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await p.goto(BASE + '/sdr'); await espera(800);
    ok('Admin vê Scripts e Painel de Atendimento no menu (o Simulador abre por "Testar Script")', (await p.locator('a[href="/sdr/scripts"]').count()) > 0 && (await p.locator('a[href="/sdr/atendimento"]').count()) > 0 && (await p.locator('aside a[href="/sdr/simulador"]').count()) === 0);
    await p.goto(BASE + '/sdr/scripts'); await espera(1000);
    await p.click('[data-testid=novo-script]');
    ok('Textarea tem pelo menos 400px', (await p.locator('#sc-texto').evaluate((e) => e.getBoundingClientRect().height)) >= 399);
    // Validações
    await p.click('button:has-text("Salvar script")'); await espera(700);
    ok('Nome e script são obrigatórios', (await p.locator('[data-testid=form-script]').count()) === 1 && sql(`select count(*) from "SdrScript" where "empresaId"='${EMP}'`) === '0');
    await p.fill('#sc-nome', 'Script A'); await p.fill('#sc-prod', 'Apartamento');
    await p.fill('#sc-texto', SCRIPT);
    ok('Contador de caracteres', /\d+ \/ 30\.000/.test(await p.locator('[data-testid=contador]').innerText()));
    // Importar .txt
    require('fs').writeFileSync('/tmp/script87.txt', 'Linha 1\nLinha 2');
    await p.setInputFiles('[data-testid=importar-txt]', '/tmp/script87.txt'); await espera(400);
    ok('Importar .txt preenche o campo', (await p.inputValue('#sc-texto')) === 'Linha 1\nLinha 2');
    await p.fill('#sc-texto', SCRIPT);
    await p.click('button:has-text("Salvar script")'); await espera(1500);
    ok('Script salvo EXATAMENTE como colado', sql(`select "conteudoScript" = E'${SCRIPT.replace(/\n/g, '\\n')}' from "SdrScript" where nome='Script A'`) === 't');
    ok('Script novo nasce INATIVO', sql(`select status from "SdrScript" where nome='Script A'`) === 'INATIVO');
    // Ativar sem testar: bloqueado
    await p.click('[data-testid="script-Script A"] button:has-text("Ativar")'); await espera(1000);
    ok('Ativar sem teste é recusado', sql(`select status from "SdrScript" where nome='Script A'`) === 'INATIVO');
    // Limite de 30.000
    await p.click('[data-testid="script-Script A"] button:has-text("Editar")');
    await p.fill('#sc-texto', 'x'.repeat(30001)); await espera(300);
    ok('Acima de 30.000 desabilita salvar', await p.locator('button:has-text("Salvar script")').isDisabled());
    await p.click('button:has-text("Cancelar")');
    // Duplicar
    await p.click('[data-testid="script-Script A"] button:has-text("Duplicar")'); await espera(1200);
    ok('Duplicar cria "Cópia de Script A" inativa', sql(`select status from "SdrScript" where nome='Cópia de Script A'`) === 'INATIVO');

    // Simulador
    await p.click('[data-testid="script-Script A"] a:has-text("Testar Script")'); await p.waitForURL(/simulador\?script=/); await espera(1200);
    ok('Simulador abre o script escolhido', (await p.locator('[data-testid=sel-script] option:checked').innerText()).startsWith('Script A'));
    ok('Aprovar começa desabilitado', await p.locator('[data-testid=aprovar]').isDisabled());
    await p.click('[data-testid=exemplo]');
    ok('Preencher exemplo', (await p.inputValue('[data-testid=lead-nome]')) === 'Carlos Silva');
    await p.click('[data-testid=iniciar]'); await p.waitForSelector('[data-testid=msg-ia]', { timeout: 30000 });
    ok('IA manda a 1ª mensagem (Passo 1 de 3)', /1 de 3/.test(await p.locator('[data-testid=p-passo]').innerText()));
    await p.fill('[data-testid=msg-campo]', 'sim, ainda procuro'); await p.click('[data-testid=enviar]');
    await p.waitForFunction(() => document.querySelectorAll('[data-testid=msg-ia]').length === 2, null, { timeout: 30000 });
    ok('Passo avança para 2 de 3', /2 de 3/.test(await p.locator('[data-testid=p-passo]').innerText()));
    await p.click('[data-testid=outro-dia]');
    await p.fill('[data-testid=msg-campo]', 'voltei, zona sul'); await p.click('[data-testid=enviar]');
    await p.waitForFunction(() => document.querySelectorAll('[data-testid=msg-ia]').length === 3, null, { timeout: 30000 });
    ok('Outro dia retoma (passo 3 de 3) e mostra separador de dia', /3 de 3/.test(await p.locator('[data-testid=p-passo]').innerText()) && /Dia 2/.test(await p.locator('[data-testid=chat]').innerText()));
    ok('Opção 1 apresentada no passo 3', (await p.locator('[data-testid=p-opcao]').innerText()).trim() === '1');
    ok('Teste registrado no script', sql(`select "testadoEm" is not null from "SdrScript" where nome='Script A'`) === 't');
    ok('Conversa não é gravada no banco', sql(`select count(*) from "SdrConversa"`) === convAntes);
    await p.screenshot({ path: OUT + '/sdr-simulador.png' });
    await p.click('[data-testid=aprovar]'); await espera(1500);
    ok('Aprovar deixa o script ATIVO', sql(`select status from "SdrScript" where nome='Script A'`) === 'ATIVO');
    await p.click('[data-testid=reiniciar]'); await espera(300);
    ok('Reiniciar limpa a conversa', (await p.locator('[data-testid=msg-ia]').count()) === 0);
    ok('Uso de IA registrado na conta (tarefa conversar)', Number(sql(`select count(*) from "UsoIA"`)) > usoAntes);

    // Editar script ATIVO: teste anterior deixa de valer; inativar e tentar ativar de novo é recusado
    await p.goto(BASE + '/sdr/scripts'); await espera(1000);
    await p.click('[data-testid="script-Script A"] button:has-text("Editar")');
    await p.fill('#sc-texto', SCRIPT + '\nPasso 4: novo'); await p.click('button:has-text("Salvar script")'); await espera(1500);
    await p.click('[data-testid="script-Script A"] button:has-text("Inativar")'); await espera(1000);
    await p.click('[data-testid="script-Script A"] button:has-text("Ativar")'); await espera(1000);
    ok('Depois de editar, ativar exige novo teste', sql(`select status from "SdrScript" where nome='Script A'`) === 'INATIVO');
    // Arquivar / filtro
    await p.click('[data-testid="script-Cópia de Script A"] button:has-text("Arquivar")'); await espera(1000);
    ok('Arquivado some da lista', (await p.locator('[data-testid="script-Cópia de Script A"]').count()) === 0);
    await p.check('text=Mostrar arquivados'); await espera(300);
    ok('Mostrar arquivados traz de volta', (await p.locator('[data-testid="script-Cópia de Script A"]').count()) === 1);
    await p.screenshot({ path: OUT + '/sdr-scripts.png' });
    ok('Logs do SDR gravados', Number(sql(`select count(*) from "Log" where tipo='SDR'`)) >= 5);
  } catch (e) { ok('erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    sql(`delete from "SdrScript" where "empresaId"='${EMP}'`);
    sql(sdrAntes ? `update "Empresa" set "sdrAte"='${sdrAntes}' where id='${EMP}'` : `update "Empresa" set "sdrAte"=null where id='${EMP}'`);
    await b.close();
  }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
