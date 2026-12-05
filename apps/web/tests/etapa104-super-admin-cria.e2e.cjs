// Super Admin cria empresa com SDR liberado e usuário dentro da empresa (decisão #297).
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa104-super-admin-cria.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const E1 = 'e2e104-admin@teste.com.br', E2 = 'e2e104-user@teste.com.br';
const limpar = () => {
  sql(`delete from "Usuario" where email in ('${E1}','${E2}')`);
  sql(`delete from "Empresa" where nome='E2E104 Empresa'`);
};
(async () => {
  limpar();
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
    p.on('dialog', (d) => d.accept());
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/empresas', { waitUntil: 'networkidle' });
    await p.click('text=Criar empresa');
    await p.fill('#nomeEmpresa', 'E2E104 Empresa'); await p.fill('#adminNome', 'Admin E2E'); await p.fill('#adminEmail', E1);
    ok('Caixinha "Liberar SDR" aparece ao criar empresa', await p.locator('[data-testid=criar-liberar-sdr]').count() === 1);
    await p.check('[data-testid=criar-liberar-sdr]');
    await p.click('text=Criar empresa e enviar acesso');
    await p.waitForSelector('text=E2E104 Empresa', { timeout: 15000 });
    const sdr = sql(`select ("sdrAte" > now())::text from "Empresa" where nome='E2E104 Empresa'`);
    ok('Empresa criada já com SDR liberado', sdr === 'true', sdr);
    const card = p.locator('article', { hasText: 'E2E104 Empresa' });
    await card.locator('[data-testid=novo-usuario-empresa]').click();
    await card.locator('#nome').fill('Usuário E2E'); await card.locator('#email').fill(E2); await card.locator('#whatsapp').fill('11999990000');
    await card.locator('text=Ilimitado').first().click().catch(() => {});
    await card.locator('text=Criar usuário e enviar acesso').click();
    await p.waitForTimeout(2500);
    const u = sql(`select cargo||'|'||(select nome from "Empresa" e where e.id=u."empresaId") from "Usuario" u where email='${E2}'`);
    ok('Usuário criado dentro da empresa escolhida', u === 'USUARIO|E2E104 Empresa', u);
    // Limite: pacote cheio recusa
    sql(`update "Empresa" set "limiteUsuarios"=1 where nome='E2E104 Empresa'`);
    await p.reload({ waitUntil: 'networkidle' });
    const card2 = p.locator('article', { hasText: 'E2E104 Empresa' });
    await card2.locator('[data-testid=novo-usuario-empresa]').click();
    await card2.locator('#nome').fill('Outro'); await card2.locator('#email').fill('e2e104-x@teste.com.br'); await card2.locator('#whatsapp').fill('11999990001');
    await card2.locator('text=Criar usuário e enviar acesso').click();
    await p.waitForSelector('text=Limite do pacote atingido', { timeout: 8000 }).then(() => ok('Limite do pacote é respeitado', true)).catch(() => ok('Limite do pacote é respeitado', false));
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 200)); }
  finally { limpar(); await b.close(); }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
