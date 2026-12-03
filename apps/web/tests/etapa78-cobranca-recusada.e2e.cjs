// Teste do item A1 do Módulo 3: cartão recusado na cobrança automática avisa o dono, o Super Admin e o log (uma vez só).
// Requer: app em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa78-cobranca-recusada.e2e.cjs
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, v = 40) => { for (let i = 0; i < v; i++) { if (await fn()) return true; await espera(250); } return false; };

(async () => {
  const EMP = 'teste-conta-individual', SUB = 'sub_teste_a1', COB = 'pay_teste_a1';
  // Token do aviso (guardado criptografado): se ainda não existe, cria com o próprio sistema
  const dec = (c) => execSync(`node_modules/.bin/tsx -e "import('@filapro/ia').then(m=>process.stdout.write(m.descriptografar(process.argv[1])))" -- '${c}'`, { cwd: __dirname + '/..' }).toString();
  let cifrado = sql(`select coalesce("asaasTokenWebhook",'') from "ConfigVenda" where id='config'`);
  if (!cifrado) {
    execSync(`node_modules/.bin/tsx -e "import('@filapro/ia').then(async m=>{const {prisma}=await import('@filapro/db');await prisma.configVenda.upsert({where:{id:'config'},update:{asaasTokenWebhook:m.criptografar('fp_teste_a1')},create:{id:'config',asaasTokenWebhook:m.criptografar('fp_teste_a1')}});process.exit(0)})"`, { cwd: __dirname + '/..' });
    cifrado = sql(`select "asaasTokenWebhook" from "ConfigVenda" where id='config'`);
  }
  const token = dec(cifrado);
  const antes = sql(`select coalesce("asaasAssinaturaId",'') from "Empresa" where id='${EMP}'`);
  sql(`delete from "AvisoAsaas" where "cobrancaId"='${COB}'`);
  sql(`delete from "Log" where texto like '%não paga%'`);
  sql(`update "Empresa" set "asaasAssinaturaId"='${SUB}' where id='${EMP}'`);
  const enviar = (event, id) => fetch(BASE + '/api/asaas/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': token }, body: JSON.stringify({ id, event, payment: { id: COB, value: 99.9, subscription: SUB, billingType: 'CREDIT_CARD', dueDate: '2026-12-10' } }) });

  const r1 = await enviar('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'evt_a1_1');
  ok('Webhook aceita o aviso de cartão recusado', r1.status === 200);
  ok('Aviso processado: dono e Super Admin avisados', await ate(() => sql(`select resultado from "AvisoAsaas" where "eventoId"='evt_a1_1'`).startsWith('Cobrança não paga (cartão recusado)')), sql(`select resultado from "AvisoAsaas" where "eventoId"='evt_a1_1'`));
  ok('Log em Pagamentos', sql(`select count(*) from "Log" where tipo='PAGAMENTOS' and texto like '%não paga%'`) === '1');
  // Atraso da mesma cobrança: não avisa de novo
  await enviar('PAYMENT_OVERDUE', 'evt_a1_2');
  ok('Atraso da mesma cobrança não repete o aviso', await ate(() => sql(`select resultado from "AvisoAsaas" where "eventoId"='evt_a1_2'`).startsWith('Ignorado: esta cobrança já foi avisada')) && sql(`select count(*) from "Log" where texto like '%não paga%'`) === '1');
  // Evento repetido (mesmo id): nada novo
  await enviar('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'evt_a1_1');
  await espera(800);
  ok('Mesmo aviso repetido não duplica', sql(`select count(*) from "AvisoAsaas" where "eventoId"='evt_a1_1'`) === '1' && sql(`select count(*) from "Log" where texto like '%não paga%'`) === '1');
  // Assinatura sem conta: ignorada
  sql(`update "Empresa" set "asaasAssinaturaId"=null where id='${EMP}'`);
  sql(`delete from "AvisoAsaas" where "cobrancaId"='${COB}'`);
  await enviar('PAYMENT_REPROVED_BY_RISK_ANALYSIS', 'evt_a1_3');
  ok('Assinatura sem conta é ignorada', await ate(() => sql(`select resultado from "AvisoAsaas" where "eventoId"='evt_a1_3'`).startsWith('Ignorado: cobrança da assinatura sem conta')));

  sql(`delete from "AvisoAsaas" where "cobrancaId"='${COB}'`);
  sql(`delete from "Log" where texto like '%não paga%'`);
  sql(`update "Empresa" set "asaasAssinaturaId"=${antes ? `'${antes}'` : 'null'} where id='${EMP}'`);
  console.log(res.join('\n')); process.exit(res.some((l) => l.startsWith('FALHOU')) ? 1 : 0);
})();
