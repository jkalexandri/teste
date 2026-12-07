// Medidas rápidas da VPS a cada 1 minuto (v1.150.0, decisão #333): vigia-medidas.sh envia só CPU/RAM/disco e o painel mostra.
// Requer: app em :3005 com CRON_SECRET=segredo-teste e Postgres com seed. Uso: node apps/web/tests/etapa121-medidas-rapidas.e2e.cjs
const { execSync } = require('child_process');
const fs = require('fs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
(async () => {
  sql(`delete from "MedidaVps"`);
  const relAntes = sql(`select coalesce(max(contagem),0) from "AlertaServico" where id='vps:relatorio'`);
  const r = await fetch(BASE + '/api/cron/vps', { method: 'POST', headers: { authorization: 'Bearer segredo-teste', 'content-type': 'application/json' }, body: JSON.stringify({ itens: [], medidas: { cpu: 12, ram: 34, disco: 56, uptimeS: 1000 } }) });
  const j = await r.json();
  ok('Envio leve (sem itens) responde "medidas"', r.status === 200 && j.acao === 'medidas', JSON.stringify(j));
  ok('Medida gravada', sql(`select cpu||'|'||ram||'|'||disco from "MedidaVps"`) === '12|34|56');
  ok('Envio leve não conta como relatório completo', sql(`select coalesce(max(contagem),0) from "AlertaServico" where id='vps:relatorio'`) === relAntes);
  const r2 = await fetch(BASE + '/api/cron/vps', { method: 'POST', headers: { authorization: 'Bearer segredo-teste', 'content-type': 'application/json' }, body: JSON.stringify({ itens: [] }) });
  ok('Sem itens e sem medidas: relatório vazio segue o caminho normal (200)', r2.status === 200);
  // O script de verdade, apontando para o app de teste
  const pasta = fs.mkdtempSync('/tmp/vm-'); fs.mkdirSync(pasta + '/app/apps/web', { recursive: true });
  fs.writeFileSync(pasta + '/app/apps/web/.env.production', 'CRON_SECRET="segredo-teste"\n');
  sql(`delete from "MedidaVps"`);
  execSync(`FILAPRO_RAIZ=${pasta} FILAPRO_VIGIA_URL=${BASE}/api/cron/vps FILAPRO_CPU_ESPERA=0.2 bash deploy/vigia-medidas.sh`, { cwd: process.cwd() });
  ok('O script vigia-medidas.sh envia e o site grava', sql(`select count(*) from "MedidaVps"`) === '1');
  const so = JSON.parse(execSync(`FILAPRO_RAIZ=${pasta} FILAPRO_CPU_ESPERA=0.2 bash deploy/vigia-medidas.sh --mostrar`).toString());
  ok('--mostrar imprime só medidas (sem itens)', so.itens.length === 0 && 'cpu' in so.medidas && 'ram' in so.medidas);
  fs.rmSync(pasta, { recursive: true, force: true });
  sql(`delete from "MedidaVps"`);
  console.log(res.join('\n')); process.exit(res.some((x) => x.startsWith('FALHOU')) ? 1 : 0);
})();
