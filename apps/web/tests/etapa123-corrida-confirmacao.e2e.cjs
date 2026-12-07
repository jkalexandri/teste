// Módulo 3, item M6 (v1.159.0, decisão #342): confirmações simultâneas de pedido não geram erro técnico.
// Limite: pelo navegador a corrida real é rara e este teste não a reproduziu sem a correção; ele protege o resultado (uma só conta, sem erro técnico).
// Requer: app em :3005 e Postgres com seed (plano visível pago). Uso: node apps/web/tests/etapa123-corrida-confirmacao.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const S = Date.now().toString().slice(-6), EM = `t123-${S}@x.com`;
const limpa = () => { sql(`delete from "Pedido" where email like 't123-%'`); sql(`delete from "Empresa" where id in (select "empresaId" from "Usuario" where email like 't123-%')`); };
const GRAVA = () => { window.__vistos = ''; new MutationObserver(() => { window.__vistos += ' ' + document.body.innerText; }).observe(document.body, { childList: true, subtree: true, characterData: true }); };
const logar = async (b) => {
  const p = await (await b.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
};
(async () => {
  limpa();
  const plano = sql(`select id||'|'||nome||'|'||modulo||'|'||"prazoDias" from "Plano" where visivel and not gratis and modulo='INDIVIDUAL' and "precoAtual" is not null limit 1`).split('|');
  if (!plano[0]) { console.log('FALHOU — sem plano individual pago visível (rode antes a etapa4a)'); process.exit(1); }
  const novoPedido = (cod, email) => sql(`insert into "Pedido"(id,codigo,"planoId","planoNome",modulo,"prazoDias",valor,nome,email,whatsapp,"pixCopiaECola","expiraEm") values ('${cod}','${cod}','${plano[0]}','${plano[1]}','${plano[2]}',${plano[3]},10,'Teste 123','${email}','11999990000','x',now()+interval '1 day')`);
  const b = await chromium.launch();
  try {
    const todos = await Promise.all([1, 2, 3, 4, 5, 6].map(() => logar(b))); const [p1, p2] = todos; // 6 telas apertam juntas para a corrida acontecer de verdade
    for (const p of todos) p.on('dialog', (d) => d.accept());
    const vistos = (p) => p.evaluate(() => window.__vistos || '');
    // 1) O MESMO pedido confirmado por dois lados ao mesmo tempo
    novoPedido('T123A', EM);
    for (const p of todos) { await p.goto(BASE + '/pedidos', { waitUntil: 'networkidle' }); await p.locator('tr', { hasText: EM }).first().waitFor({ timeout: 30000 }); await p.evaluate(GRAVA); }
    await Promise.all(todos.map((p) => p.locator('tr', { hasText: EM }).first().locator('text=Confirmar pagamento').click()));
    await new Promise((r) => setTimeout(r, 6000));
    const corpos = await Promise.all(todos.map(vistos));
    ok('Só uma conta criada para o mesmo pedido', sql(`select count(*) from "Usuario" where email='${EM}'`) === '1' && sql(`select count(*) from "Pedido" where codigo='T123A' and status='PAGO'`) === '1');
    ok('Nenhuma tela mostra erro técnico', corpos.every((c) => !/Unique constraint|PrismaClient|Application error|Pedido já processado/i.test(c)));
    ok('Quem perdeu a corrida (ou chegou depois) lê mensagem clara', corpos.some((c) => /Este pedido já foi confirmado|Pedido confirmado|confirmado/i.test(c)));
    // 2) Dois pedidos diferentes, mesmo e-mail, confirmados juntos
    const EM2 = `t123-b-${S}@x.com`;
    novoPedido('T123B', EM2); novoPedido('T123C', EM2);
    for (const p of [p1, p2]) { await p.goto(BASE + '/pedidos', { waitUntil: 'networkidle' }); await p.locator('tr', { hasText: 'T123B' }).first().waitFor({ timeout: 30000 }); await p.evaluate(GRAVA); }
    await Promise.all([p1.locator('tr', { hasText: 'T123B' }).first().locator('text=Confirmar pagamento').click(), p2.locator('tr', { hasText: 'T123C' }).first().locator('text=Confirmar pagamento').click()]);
    await new Promise((r) => setTimeout(r, 6000));
    const c2 = await Promise.all([p1, p2].map(vistos));
    ok('Mesmo e-mail em dois pedidos: só uma conta', sql(`select count(*) from "Usuario" where email='${EM2}'`) === '1');
    ok('Exatamente um dos dois pedidos fica PAGO', sql(`select count(*) from "Pedido" where email='${EM2}' and status='PAGO'`) === '1');
    ok('Sem erro técnico; o outro recebe "já tem acesso"', c2.every((c) => !/Unique constraint|PrismaClient|Application error/i.test(c)) && c2.some((c) => /já tem acesso/i.test(c)));
  } catch (e) { ok('Execução sem erro', false, String(e).slice(0, 220)); }
  finally { await b.close(); limpa(); }
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
