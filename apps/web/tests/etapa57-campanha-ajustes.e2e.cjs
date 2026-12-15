// Teste de ponta a ponta da decisão #226 (Passo 6 da #128): ajustes menores da criação de campanha.
// Uso: node apps/web/tests/etapa57-campanha-ajustes.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T57 %'`); sql(`delete from "Arquivo" where nome like 't57-%'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 1200, height: 1000 } }); const p = await c.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);

    // B1: um só "Passo X de 4"
    // A tela tem duas cópias do cabeçalho (celular e PC): conta só a que aparece, não a escondida
    ok('"Passo 1 de 4" aparece uma vez só', (await p.locator('text=/Passo 1 de 4/ >> visible=true').count()) === 1);
    // M3: sem "Limpar edição"
    await p.fill('#assunto', 'T57 Ajustes'); await p.selectOption('#produto-campanha', '__sem_vinculo'); await espera(2500);
    ok('Sem o botão "Limpar edição" (o Cancelar campanha faz esse papel)', (await p.locator('button:has-text("Limpar edição")').count()) === 0);

    // B5 + B4: envio de arquivo com barra de progresso e lista que cresce na hora
    const cdp = await c.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 50, downloadThroughput: -1, uploadThroughput: 250 * 1024 }); // ~250 KB/s
    const grande = Buffer.alloc(1500 * 1024, 7);
    await p.setInputFiles('input[aria-label="Escolher arquivo para anexar"]', { name: 't57-progresso.png', mimeType: 'image/png', buffer: grande });
    await p.locator('[data-testid=progresso-anexo]').waitFor({ timeout: 8000 });
    ok('Aparece a barra de progresso do envio', (await p.locator('[role=progressbar]').count()) === 1);
    let maior = 0; for (let i = 0; i < 40; i++) { const t = await p.locator('[data-testid=progresso-anexo]').innerText().catch(() => ''); const m = /(\d+)%/.exec(t); if (m) maior = Math.max(maior, Number(m[1])); if (!t) break; await espera(250); }
    ok('A porcentagem sobe durante o envio', maior > 0 && maior <= 100, `maior visto: ${maior}%`);
    await p.screenshot({ path: `${OUT}/etapa57-progresso.png` }).catch(() => undefined);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await p.locator('text=t57-progresso.png').first().waitFor({ timeout: 20000 });
    ok('Depois do envio o arquivo aparece anexado', sql(`select count(*) from "Arquivo" where nome='t57-progresso.png'`) === '1');
    await p.click('button:has-text("Remover")'); await espera(400);
    const opcoes = await p.locator('select[aria-label="Usar um arquivo já enviado"] option').allInnerTexts();
    ok('O arquivo novo já está na lista "já enviados" sem recarregar (B5)', opcoes.some((o) => o.includes('t57-progresso.png')), opcoes.join(' | '));

    // B3: popups com "Fechar" em vez de "Cancelar"
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(500);
    await p.click('button:has-text("Editar")').catch(() => undefined); await espera(400);
    const dlg = await p.locator('[aria-label="Texto de cancelamento"]').innerText().catch(() => '');
    ok('Popup do texto de cancelamento usa "Fechar sem salvar" (não "Cancelar")', /Fechar sem salvar/.test(dlg) && !/\bCancelar\b/.test(dlg), dlg.replace(/\s+/g, ' ').slice(0, 100));
    await p.click('button:has-text("Fechar sem salvar")');

    // B2: Prévia sem "Revisar mensagem"; só Voltar
    await p.fill('#assunto', 'T57 Ajustes').catch(() => undefined); await p.selectOption('#produto-campanha', '__sem_vinculo', { timeout: 2000 }).catch(() => undefined);
    await p.click('[role=tab]:has-text("Prévia|envio")'); await espera(1000);
    ok('Prévia|envio sem o botão "Revisar mensagem" (duplicava o Voltar)', (await p.locator('button:has-text("Revisar mensagem")').count()) === 0 && (await p.locator('[data-testid=voltar-passo]').count()) === 1);
    ok('"Passo 4 de 4" também aparece uma vez só', (await p.locator('text=/Passo 4 de 4/ >> visible=true').count()) === 1);
  } finally { limpar(); await b.close(); }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
