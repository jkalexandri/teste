// Teste de ponta a ponta da decisão #221 (Passo 4 da #128): botão Cancelar campanha em todas as etapas.
// Uso: node apps/web/tests/etapa55-cancelar-campanha.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const total = () => sql(`select count(*) from "Campanha" where "usuarioId"='${ANA}'`);
const rasc = () => sql(`select count(*) from "Campanha" where assunto like 'T55 %'`);
const limpar = () => sql(`delete from "Campanha" where assunto like 'T55 %'`);
const salvo = (p) => p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const antes = total(); const leadsAntes = sql(`select count(*) from "Lead" where "usuarioId"='${ANA}'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);

    // 1) Visível em todos os passos
    for (const passo of ['Mensagem', 'Leads', 'Antibloqueio', 'Prévia|envio']) {
      await p.click(`[role=tab]:has-text("${passo}")`); await espera(300);
      ok(`Botão Cancelar campanha visível no passo ${passo}`, (await p.locator('[data-testid=cancelar-campanha]').isVisible()));
    }
    await p.click('[role=tab]:has-text("Mensagem")');

    // 2) Campanha vazia: sai direto, sem modal e sem criar nada
    await p.click('[data-testid=cancelar-campanha]'); await p.waitForURL('**/campanhas?aba=rascunho', { timeout: 8000 });
    ok('Campanha vazia: sai direto para a aba Rascunho, sem modal', (await p.locator('[data-testid=modal-cancelar]').count()) === 0);
    ok('Campanha vazia: nada foi criado', total() === antes);

    // 3) Com conteúdo: modal com as 3 saídas; "Continuar editando" não muda nada
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.locator('input').first().fill('T55 Cancelar teste'); await salvo(p);
    await p.click('[data-testid=cancelar-campanha]');
    ok('Abre a confirmação "Deseja cancelar toda a campanha?"', (await p.locator('[data-testid=modal-cancelar]').innerText()).includes('Deseja cancelar toda a campanha?'));
    ok('Três saídas: manter, excluir e continuar editando', (await p.locator('[data-testid=cancelar-manter]').count()) === 1 && (await p.locator('[data-testid=cancelar-excluir]').count()) === 1 && (await p.locator('[data-testid=cancelar-continuar]').count()) === 1);
    await p.screenshot({ path: `${OUT}/etapa55-modal.png` });
    await p.click('[data-testid=cancelar-continuar]'); await espera(400);
    ok('"Continuar editando" fecha a confirmação e fica na campanha', (await p.locator('[data-testid=modal-cancelar]').count()) === 0 && /campanhas\?aba=nova/.test(p.url()) && rasc() === '1');

    // 4) Sair e manter: guarda o que acabou de ser digitado (mesmo sem esperar o salvamento)
    await p.locator('input').first().fill('T55 Cancelar teste final');
    await p.click('[data-testid=cancelar-campanha]'); await p.click('[data-testid=cancelar-manter]');
    await p.waitForURL('**/campanhas?aba=rascunho', { timeout: 10000 });
    ok('Sair e manter leva para a aba Rascunho', true);
    ok('O rascunho guarda o último texto digitado', sql(`select assunto from "Campanha" where assunto like 'T55 %'`) === 'T55 Cancelar teste final' && sql(`select status from "Campanha" where assunto like 'T55 %'`) === 'RASCUNHO');
    ok('A campanha mantida aparece na lista de rascunhos', (await p.locator('text=T55 Cancelar teste final').count()) >= 1);
    const id = sql(`select id from "Campanha" where assunto like 'T55 %'`);

    // 5) Excluir: apaga o rascunho, nada recria, leads continuam
    await p.goto(BASE + '/campanhas?aba=nova&editar=' + id); await espera(1200);
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(500);
    await p.click('[data-testid=cancelar-campanha]'); await p.click('[data-testid=cancelar-excluir]');
    await p.waitForURL('**/campanhas?aba=rascunho', { timeout: 10000 });
    ok('Excluir apaga a campanha', rasc() === '0');
    await espera(3500);
    ok('Nenhum salvamento automático recria a campanha excluída', rasc() === '0' && total() === antes);
    ok('Leads continuam na base (excluir não apaga leads)', sql(`select count(*) from "Lead" where "usuarioId"='${ANA}'`) === leadsAntes);
    await p.screenshot({ path: `${OUT}/etapa55-depois.png` });

    // 6) Cancelar a partir do último passo (Prévia|envio)
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.locator('input').first().fill('T55 Do ultimo passo'); await salvo(p);
    await p.click('[role=tab]:has-text("Prévia|envio")'); await espera(600);
    await p.click('[data-testid=cancelar-campanha]'); await p.click('[data-testid=cancelar-manter]');
    await p.waitForURL('**/campanhas?aba=rascunho', { timeout: 10000 });
    ok('Cancelar também funciona no passo Prévia|envio (campanha continua RASCUNHO)', sql(`select status from "Campanha" where assunto='T55 Do ultimo passo'`) === 'RASCUNHO');
    ok('Cancelada nunca vira enviada: nenhuma fila criada', sql(`select count(*) from "Envio" e join "Campanha" c on c.id=e."campanhaId" where c.assunto like 'T55 %'`) === '0');
  } finally { limpar(); await b.close(); }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
