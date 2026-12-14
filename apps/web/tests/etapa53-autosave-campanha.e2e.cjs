// Teste de ponta a ponta da decisão #219 (Passo 2 da #128): salvamento automático da criação de campanha.
// Uso: node apps/web/tests/etapa53-autosave-campanha.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ASSUNTO = 'T53 Autosave';
const camp = (c) => sql(`select ${c} from "Campanha" where assunto like 'T53 %' order by "criadoEm" desc limit 1`);
const limpar = () => sql(`delete from "Campanha" where assunto like 'T53 %'`);
const ind = (p) => p.locator('[data-testid=indicador-salvamento]:visible');
const salvo = (p) => p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
const abrir = async (b) => {
  const c = await b.newContext({ viewport: { width: 1200, height: 900 } }); const p = await c.newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
  return [c, p];
};
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const b = await chromium.launch();
  try {
    const [c, p] = await abrir(b);
    const t0 = sql(`select now()`);
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    ok('Sem botão "Salvar rascunho" (o salvamento é automático)', (await p.locator('button:has-text("Salvar rascunho")').count()) === 0);
    await espera(2000);
    ok('Tela vazia não cria rascunho', sql(`select count(*) from "Campanha" where "usuarioId" in (select id from "Usuario" where email='ana@empresaexemplo.com.br') and "criadoEm" > '${t0}'`) === '0');

    // 1) Salva sozinho, sem clicar
    await p.locator('input').first().fill(ASSUNTO);
    await salvo(p);
    ok('Salva sozinho depois de escrever', camp('status') === 'RASCUNHO' && camp('assunto') === ASSUNTO);
    ok('Mostra "Salvo às HH:MM"', /Salvo às \d{2}:\d{2}/.test(await ind(p).innerText()));
    // O router.replace roda logo depois do indicador "Salvo": espera a URL mudar em vez de conferir no mesmo instante (corrida do teste)
    await p.waitForURL(/editar=/, { timeout: 5000 }).catch(() => {});
    ok('A URL passa a apontar para o rascunho (recarregar volta nele)', /editar=/.test(p.url()));
    const id = camp('id');
    await p.waitForTimeout(2500);
    ok('Continuar escrevendo não cria um segundo rascunho', sql(`select count(*) from "Campanha" where assunto like 'T53 %'`) === '1');

    // 2) Troca de passo salva na hora e guarda o passo; recarregar volta EXATAMENTE para lá
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(1500);
    ok('Guarda o passo em que o usuário estava', camp('"passoRascunho"') === '2');
    await p.reload(); await espera(1500);
    ok('Recarregar volta para o mesmo passo (Antibloqueio)', (await p.locator('[role=tab][aria-selected=true]').innerText()).includes('Antibloqueio'));
    await p.click('[role=tab]:has-text("Mensagem")'); await espera(800);
    ok('Os campos continuam preenchidos', (await p.locator('input').first().inputValue()) === ASSUNTO);
    await p.screenshot({ path: `${OUT}/etapa53-salvo.png` });

    // 3) Sem internet: avisa e salva quando voltar
    await c.setOffline(true); await espera(500);
    await p.locator('input').first().fill(ASSUNTO + ' offline'); await espera(2200);
    const t1 = await ind(p).innerText();
    ok('Sem internet mostra erro claro', /Erro ao salvar/.test(t1) && /Sem internet/.test(t1), t1);
    ok('Sem internet não perde o que foi digitado na tela', (await p.locator('input').first().inputValue()) === ASSUNTO + ' offline');
    await c.setOffline(false); await salvo(p); await espera(500);
    ok('Quando a internet volta, salva sozinho', camp('assunto') === ASSUNTO + ' offline');

    // 4) Duas abas: a segunda detecta que o rascunho mudou
    const p2 = await c.newPage(); await p2.goto(BASE + '/campanhas?aba=nova&editar=' + id); await espera(1500);
    await p.locator('input').first().fill('T53 Versão da aba 1'); await salvo(p); await espera(300);
    await p2.locator('input').first().fill('T53 Versão da aba 2'); await espera(2500);
    ok('Segunda aba avisa que foi alterada em outra aba', (await p2.locator('[data-testid=conflito-rascunho]').count()) === 1);
    ok('E NÃO sobrescreve sozinha', camp('assunto') === 'T53 Versão da aba 1');
    await p2.click('button:has-text("Manter o que estou editando")'); await espera(1500);
    ok('"Manter o que estou editando" grava a versão da aba 2', camp('assunto') === 'T53 Versão da aba 2');
    ok('Depois disso o aviso some e volta "Salvo às"', (await p2.locator('[data-testid=conflito-rascunho]').count()) === 0 && /Salvo às/.test(await ind(p2).innerText()));
    await p2.screenshot({ path: `${OUT}/etapa53-conflito.png` });

    // 5) Rascunho aparece na lista
    await p.goto(BASE + '/campanhas?aba=rascunho'); await espera(1000);
    ok('O rascunho aparece na aba Rascunho', (await p.locator('text=T53 Versão da aba 2').count()) >= 1);
  } finally { limpar(); await b.close(); }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
