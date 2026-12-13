// Tela de Planos (layout B, decisão #419): abas, lista, painel "Seu plano" (números, prazo, total) e um botão só; sem estouro com textos longos (1366, 1024 e 320 px).
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -qAtc "${q}"`).toString().trim();
let falhas = 0;
const ok = (n, c) => { console.log((c ? 'PASSOU' : 'FALHOU') + ' — ' + n); if (!c) falhas++; };
const SAIDA = process.env.SAIDA || '/tmp';
(async () => {
  const ind = sql(`select id from \\"Plano\\" where nome='Individual'`);
  const antes = sql(`select \\"maxWhatsapps\\"||'|'||frase||'|'||nome||'|'||coalesce(\\"descontosPrazo\\"::text,'') from \\"Plano\\" where id='${ind}'`);
  const longo = 'Plano com um nome muito longo para testar a quebra de linha sem espaços: SupercalifragilisticoexpialidosoSupercalifragilisticoexpialidoso';
  sql(`update \\"Plano\\" set \\"maxWhatsapps\\"=4, frase='${longo}', \\"descontosPrazo\\"=ARRAY[5,10,15] where id='${ind}'`);
  const b = await chromium.launch();
  const abrir = async (c) => {
    const p = await c.newPage();
    await p.goto('http://localhost:3005/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual'); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard', { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.evaluate(() => window.dispatchEvent(new CustomEvent('filapro:abrir-upgrade')));
    return p;
  };
  try {
    const c = await b.newContext({ viewport: { width: 1366, height: 800 } });
    const p = await abrir(c);
    // O popup abre pelo aviso/selo; se o evento não existir, usa o chip de vencimento
    if (!(await p.locator('[data-testid=popup-upgrade]').count())) { await p.click('[data-testid=chip-expira]'); await p.click('[data-testid=botao-upgrade]'); }
    await p.waitForSelector('[data-testid=tela-planos]', { timeout: 20000 });
    ok('Abre a tela de Planos nova', (await p.locator('[data-testid=lista-planos] article').count()) >= 1);
    ok('Só um botão de ação (Continuar para o pagamento)', (await p.locator('[data-testid=tela-planos] [data-testid=continuar-plano]').count()) === 1 && (await p.locator('[data-testid=tela-planos] article button').count()) === 0);
    await p.locator('[data-testid=lista-planos] article:has-text("Individual")').first().click();
    const t1 = await p.locator('[data-testid=total-plano]').innerText();
    await p.click('[data-testid=qtd-2]');
    const t2 = await p.locator('[data-testid=total-plano]').innerText();
    ok('Mudar o número de WhatsApp muda o total', t1 !== t2);
    await p.click('[data-testid=prazo-3]');
    const t3 = await p.locator('[data-testid=total-plano]').innerText();
    ok('Escolher 3 meses muda o total e mostra o desconto', t3 !== t2 && /−5/.test(await p.locator('[data-testid=prazo-3]').innerText()));
    await p.screenshot({ path: SAIDA + '/planos-pc.png' });
    ok('PC 1366: sem estouro', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.setViewportSize({ width: 1024, height: 768 });
    ok('PC 1024: sem estouro', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await p.screenshot({ path: SAIDA + '/planos-1024.png' });
    await c.close();
    const m = await b.newContext({ viewport: { width: 320, height: 800 }, userAgent: devices['Pixel 7'].userAgent, hasTouch: true, isMobile: true });
    const q = await abrir(m);
    if (!(await q.locator('[data-testid=popup-upgrade]').count())) { await q.click('[data-testid=chip-expira]'); await q.click('[data-testid=botao-upgrade]'); }
    await q.waitForSelector('[data-testid=tela-planos]', { timeout: 20000 });
    await q.locator('[data-testid=lista-planos] article:has-text("Individual")').first().click();
    ok('Celular 320 px: sem estouro com texto longo', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const bt = await q.locator('[data-testid=continuar-plano]').boundingBox();
    ok('Botão principal com 48 px ou mais', !!bt && bt.height >= 47.5);
    await q.screenshot({ path: SAIDA + '/planos-cel.png' });
    await m.close();
  } finally {
    const [mw, fr, nm] = antes.split('|');
    sql(`update \\"Plano\\" set \\"maxWhatsapps\\"=${mw}, frase='${fr.replace(/'/g, "''")}' where id='${ind}'`);
    await b.close();
  }
  console.log(falhas ? `${falhas} falha(s)` : 'TUDO OK'); process.exit(falhas ? 1 : 0);
})();
