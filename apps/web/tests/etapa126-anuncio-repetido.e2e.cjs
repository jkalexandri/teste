// Etapa 126 (Módulo 5, A1): o mesmo telefone de anúncio em menos de 10 minutos vira "Repetido" (sem novo atendimento).
// Uso: node apps/web/tests/etapa126-anuncio-repetido.e2e.cjs
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const TOKEN = 'tokenRepetido126abcdefghij';
const post = (corpo) => fetch(`${BASE}/api/anuncios/${TOKEN}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) }).then((r) => r.status);
(async () => {
  const SA = sql(`select id from "Usuario" where email='superadmin@disparopro.com.br'`);
  sql(`update "Usuario" set "tokenAnuncios"='${TOKEN}' where id='${SA}'`);
  sql(`delete from "LeadAnuncio" where "usuarioId"='${SA}' and telefone like '5511977%'`);
  const s1 = await post({ nome: 'Rep Um', telefone: '11977001261' });
  const s2 = await post({ nome: 'Rep Um', telefone: '11977001261' });
  const s3 = await post({ nome: 'Outro', telefone: '11977001262' });
  ok('As três chamadas respondem 200', s1 === 200 && s2 === 200 && s3 === 200, `${s1}/${s2}/${s3}`);
  const por = sql(`select status from "LeadAnuncio" where "usuarioId"='${SA}' and telefone='5511977001261' order by "recebidoEm", id`).split('\n');
  ok('O primeiro segue e o segundo vira REPETIDO', por.length === 2 && por[0] !== 'REPETIDO' && por[1] === 'REPETIDO', por.join(','));
  ok('Telefone diferente não é repetido', sql(`select status from "LeadAnuncio" where "usuarioId"='${SA}' and telefone='5511977001262'`) !== 'REPETIDO');
  // 10 minutos depois conta como novo
  sql(`update "LeadAnuncio" set "recebidoEm"=now()-interval '11 minutes' where "usuarioId"='${SA}' and telefone='5511977001261'`);
  await post({ nome: 'Rep Um', telefone: '11977001261' });
  const novo = sql(`select status from "LeadAnuncio" where "usuarioId"='${SA}' and telefone='5511977001261' order by "recebidoEm" desc limit 1`);
  ok('Passados 10 minutos, o mesmo telefone volta a ser atendido', novo !== 'REPETIDO', novo);
  sql(`delete from "LeadAnuncio" where "usuarioId"='${SA}' and telefone like '5511977%'`);
  sql(`update "Usuario" set "tokenAnuncios"=null where id='${SA}'`);
  console.log(res.join('\n')); process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
