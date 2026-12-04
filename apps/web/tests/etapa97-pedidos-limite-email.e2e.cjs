// Módulo 3, item M1 (decisão #274): o limite de pedidos por e-mail é POR HORA; pedido aguardando não bloqueia mais por dias.
// Requer: site em http://localhost:3005 (Asaas de mentira não é necessário: PIX manual). Uso: node apps/web/tests/etapa97-pedidos-limite-email.e2e.cjs
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const suf = Date.now().toString().slice(-6);
const EMAIL = `m1-${suf}@x.com`;
let ipN = 0;
const criar = async (email) => {
  const ip = `10.97.${suf.slice(-3)}.${++ipN}`; // endereço diferente a cada chamada: só o limite por e-mail é testado
  const r = await fetch(BASE + '/api/pedidos', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ planoId: PLANO, nome: 'Teste M1', email, whatsapp: '11988887777', quantidade: 1, forma: 'PIX' }) });
  return { status: r.status, corpo: await r.json().catch(() => ({})) };
};
let PLANO;
(async () => {
  PLANO = sql(`select id from "Plano" where visivel and not gratis and not personalizado and "precoAtual">0 and modulo='INDIVIDUAL' order by ordem limit 1`);
  try {
    const rs = [];
    for (let i = 0; i < 3; i++) rs.push(await criar(EMAIL));
    ok('3 pedidos do mesmo e-mail na hora são aceitos', rs.every((r) => r.status === 200), rs.map((r) => r.status).join(','));
    const q = await criar(EMAIL);
    ok('O 4º na mesma hora é recusado (429) com mensagem de limite por hora', q.status === 429 && /última hora/.test(q.corpo.erro || ''), `${q.status} ${q.corpo.erro || ''}`.slice(0, 120));
    // Pedidos aguardando com mais de 1 hora não bloqueiam (antes bloqueavam por até 6 dias)
    sql(`update "Pedido" set "criadoEm" = now() - interval '2 hours' where email='${EMAIL}'`);
    const d = await criar(EMAIL);
    ok('Pedidos aguardando de mais de 1 hora atrás não bloqueiam mais', d.status === 200, String(d.status));
    // Outro e-mail não é afetado
    const o = await criar(`m1-outro-${suf}@x.com`);
    ok('Outro e-mail não é afetado', o.status === 200, String(o.status));
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 200)); }
  finally { sql(`delete from "Pedido" where email like 'm1-%${suf}@x.com' or email like 'm1-outro-${suf}@x.com'`); }
  console.log(res.join('\n'));
})();
