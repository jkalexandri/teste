// Teste do item A4 do Módulo 3: o webhook só confirma o pedido com o valor certo.
// Requer: site em http://localhost:3005 e Postgres com seed (CHAVE_CRIPTO do .env.local no ambiente).
// Uso: set -a; . apps/web/.env.local; set +a; node apps/web/tests/etapa80-valor-pago.e2e.cjs
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const suf = Date.now().toString().slice(-6);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, v = 60) => { for (let i = 0; i < v; i++) { if (await fn()) return true; await espera(250); } return false; };
const tsx = (codigo) => execSync(`node_modules/.bin/tsx -e "${codigo}"`, { cwd: __dirname + '/..' }).toString();

(async () => {
  const PLANO = sql(`select id from "Plano" where nome='Individual' and modulo='INDIVIDUAL'`);
  const antes = sql(`select visivel::text||'|'||coalesce("precoAtual"::text,'null') from "Plano" where id='${PLANO}'`).split('|');
  sql(`update "Plano" set visivel=true, "precoAtual"=2990 where id='${PLANO}'`);
  // PIX manual ligado só durante o teste (sem Asaas, a compra exige a chave PIX)
  const pixAntes = sql(`select coalesce("chavePix",'')||'|'||coalesce("nomeRecebedor",'')||'|'||coalesce("cidadeRecebedor",'') from "ConfigVenda" where id='config'`).split('|');
  sql(`update "ConfigVenda" set "chavePix"='teste@pix.com', "nomeRecebedor"='TESTE', "cidadeRecebedor"='SAO PAULO' where id='config'`);
  let cifrado = sql(`select coalesce("asaasTokenWebhook",'') from "ConfigVenda" where id='config'`);
  if (!cifrado) { tsx(`import('@filapro/ia').then(async m=>{const {prisma}=await import('@filapro/db');await prisma.configVenda.upsert({where:{id:'config'},update:{asaasTokenWebhook:m.criptografar('fp_teste_a4')},create:{id:'config',asaasTokenWebhook:m.criptografar('fp_teste_a4')}});process.exit(0)})`); cifrado = sql(`select "asaasTokenWebhook" from "ConfigVenda" where id='config'`); }
  const token = tsx(`import('@filapro/ia').then(m=>process.stdout.write(m.descriptografar('${cifrado}')))`);

  const criar = async (n, forma, parcelas, valor) => {
    const email = `a4-${n}-${suf}@x.com`;
    await fetch(BASE + '/api/pedidos', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.1.${n}.${suf.slice(-3, -1)}` }, body: JSON.stringify({ planoId: PLANO, nome: 'Teste Quatro Silva', email, whatsapp: '11987650004' }) });
    sql(`update "Pedido" set forma='${forma}', parcelas=${parcelas}, valor=${valor} where email='${email}'`);
    return sql(`select codigo from "Pedido" where email='${email}'`);
  };
  const aviso = (event, id, cod, value, extra = {}) => fetch(BASE + '/api/asaas/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': token }, body: JSON.stringify({ id, event, payment: { id: 'pay_' + id, value, externalReference: cod, billingType: 'PIX', ...extra } }) });
  const st = (cod) => sql(`select status from "Pedido" where codigo='${cod}'`);
  const res_ = (id) => sql(`select coalesce(resultado,'') from "AvisoAsaas" where "eventoId"='${id}'`);

  const c1 = await criar(1, 'PIX', 1, 2990), c2 = await criar(2, 'PIX', 1, 2990), c3 = await criar(3, 'PIX', 1, 2990), c4 = await criar(4, 'BOLETO', 1, 3050), c5 = await criar(5, 'CARTAO', 3, 9000);
  ok('5 pedidos criados', [c1, c2, c3, c4, c5].every(Boolean));

  await aviso('PAYMENT_RECEIVED', `e1_${suf}`, c1, 19.9);
  await ate(() => res_(`e1_${suf}`) !== '');
  ok('Valor menor: não confirma e avisa', st(c1) === 'AGUARDANDO' && res_(`e1_${suf}`).startsWith('Valor diferente (menor)'), res_(`e1_${suf}`));
  ok('Log do valor menor', sql(`select count(*) from "Log" where tipo='PAGAMENTOS' and texto like '%${c1}%valor pago%não confirmado%'`) === '1');
  // Mesma cobrança, outro evento: sem alerta duplicado
  await aviso('PAYMENT_CONFIRMED', `e1b_${suf}`, c1, 19.9, { id: 'pay_e1_' + suf });
  await ate(() => res_(`e1b_${suf}`) !== '');
  ok('Mesma cobrança de novo: um alerta só', sql(`select count(*) from "Log" where tipo='PAGAMENTOS' and texto like '%${c1}%valor pago%'`) === '1' && st(c1) === 'AGUARDANDO');

  await aviso('PAYMENT_RECEIVED', `e2_${suf}`, c2, 35);
  await ate(() => res_(`e2_${suf}`) !== '');
  ok('Valor maior: confirma e avisa', st(c2) === 'PAGO' && res_(`e2_${suf}`).startsWith('Valor diferente (maior)'), res_(`e2_${suf}`).slice(0, 80));

  await aviso('PAYMENT_RECEIVED', `e3_${suf}`, c3, 29.9);
  await ate(() => res_(`e3_${suf}`) !== '');
  ok('Valor igual: confirma sem alerta', st(c3) === 'PAGO' && !res_(`e3_${suf}`).startsWith('Valor diferente'));

  await aviso('PAYMENT_RECEIVED', `e4_${suf}`, c4, 30.5, { billingType: 'BOLETO' });
  await ate(() => res_(`e4_${suf}`) !== '');
  ok('Boleto com os 2%: confirma', st(c4) === 'PAGO');

  await aviso('PAYMENT_CONFIRMED', `e5_${suf}`, c5, 30, { billingType: 'CREDIT_CARD', installment: 'ins_a4' });
  await ate(() => res_(`e5_${suf}`) !== '');
  ok('Cartão parcelado: confirma pela parcela', st(c5) === 'PAGO' && !res_(`e5_${suf}`).startsWith('Valor diferente'));

  // Limpeza
  const cods = [c1, c2, c3, c4, c5].map((c) => `'${c}'`).join(',');
  sql(`delete from "Lancamento" where "pedidoId" in (select id from "Pedido" where codigo in (${cods}))`);
  sql(`delete from "Log" where tipo='PAGAMENTOS' and texto like '%valor pago%'`);
  sql(`delete from "AvisoAsaas" where "eventoId" like 'e%_${suf}'`);
  sql(`delete from "Pedido" where email like 'a4-%-${suf}@x.com'`);
  sql(`update "ConfigVenda" set "chavePix"='${pixAntes[0]}', "nomeRecebedor"='${pixAntes[1]}', "cidadeRecebedor"='${pixAntes[2]}' where id='config'`);
  sql(`update "Plano" set visivel=${antes[0]}, "precoAtual"=${antes[1]} where id='${PLANO}'`);
  console.log(res.join('\n')); process.exit(res.some((l) => l.startsWith('FALHOU')) ? 1 : 0);
})().catch((e) => { console.error(e); console.log(res.join('\n')); process.exit(1); });
