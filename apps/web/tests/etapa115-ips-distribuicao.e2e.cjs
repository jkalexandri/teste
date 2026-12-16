// IPs dos WhatsApp (etapa 2, v1.139.0, decisão #321): tela com vagas em uso, aguardando, legados e "Migrar aos poucos".
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa115-ips-distribuicao.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
  const cfgAnt = sql(`select coalesce("ipsAtivadoEm"::text,'') from "ConfigVenda" where id='config'`);
  sql(`delete from "WhatsappSessao" where id like 't115-%'`);
  sql(`delete from "IpWhatsapp"`);
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 1440, height: 1100 } }); const a = await c.newPage();
    a.on('dialog', (d) => d.accept());
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await a.fill('#email', 'superadmin@disparopro.com.br'); await a.fill('#senha', 'Super@12345678'); await a.click('button[type=submit]'); await a.waitForURL('**/dashboard');

    // Dados de teste: 1 IP Individual (2 vagas), 1 número usando, 1 aguardando, 2 legados
    sql(`insert into "IpWhatsapp"(id,endereco,porta,tipo,vagas,"atualizadoEm") values ('t115-ip1','10.115.0.1',8000,'INDIVIDUAL',2,now())`);
    sql(`insert into "WhatsappSessao"(id,"usuarioId","ipId","atualizadoEm") values ('t115-a','${U}','t115-ip1',now())`);
    sql(`insert into "WhatsappSessao"(id,"usuarioId","aguardandoIp","atualizadoEm") values ('t115-b','${U}',true,now())`);
    sql(`insert into "WhatsappSessao"(id,"usuarioId","ipLegado",creds,"atualizadoEm") values ('t115-c','${U}',true,'v1:x',now()),('t115-d','${U}',true,'v1:y',now()),('t115-e','${U}',true,null,now())`); // "e" não tem login: não conta

    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    ok('Vagas usadas reais (1 / 2)', (await a.locator('[data-testid=total-vagas]').innerText()).replace(/\s/g, '') === '1/2');
    ok('Cartão Aguardando liberação = 1', (await a.locator('[data-testid=total-aguardando]').innerText()) === '1');
    ok('Aviso de aguardando aparece', (await a.locator('[data-testid=aviso-aguardando]').count()) === 1);
    ok('IP mostra 1 "em uso" e 1 "livre"', (await a.locator('[data-testid="ip-10.115.0.1"]').innerText()).includes('em uso') && (await a.locator('[data-testid="ip-10.115.0.1"]').innerText()).includes('livre'));
    ok('IP mostra quem usa', (await a.locator('[data-testid="quem-10.115.0.1"]').count()) === 1);
    ok('Aviso de legados (2 números no IP da VPS)', /2 números ainda usam/.test(await a.locator('[data-testid=aviso-legados]').innerText()), (await a.locator('[data-testid=aviso-legados]').innerText()).slice(0, 120));
    ok('IP em uso não pode ser removido (botão travado)', await a.locator('[data-testid="remover-10.115.0.1"]').isDisabled());

    await a.click('[data-testid=migrar-aos-poucos]'); await espera(1500);
    ok('Migrar aos poucos põe os 2 legados na fila', sql(`select count(*) from "WhatsappSessao" where id like 't115-%' and "ipLegado" and "migrarIp"`) === '2');
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    ok('Tela mostra "2 na fila da migração"', /2 na fila da migração/.test(await a.locator('[data-testid=aviso-legados]').innerText()));
    ok('Botão fica travado com tudo na fila', await a.locator('[data-testid=migrar-aos-poucos]').isDisabled());
    ok('Log registra a migração', sql(`select count(*) from "Log" where texto like 'Migração aos poucos para os IPs iniciada%' and "criadoEm" > now() - interval '5 minutes'`) !== '0');

    // Sem IP ativo o botão fica travado
    sql(`update "IpWhatsapp" set ativo=false`);
    sql(`update "WhatsappSessao" set "migrarIp"=false where id like 't115-%'`);
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    ok('Sem IP ativo, o botão Migrar fica travado', await a.locator('[data-testid=migrar-aos-poucos]').isDisabled());
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally {
    sql(`update "WhatsappSessao" set "migrarIp"=false, "ipLegado"=false where "migrarIp" or "ipLegado"`);
    sql(`delete from "WhatsappSessao" where id like 't115-%'`);
    sql(`delete from "IpWhatsapp"`);
    sql(`update "ConfigVenda" set "ipsAtivadoEm"=${cfgAnt ? `'${cfgAnt}'` : 'null'} where id='config'`);
    await b.close();
  }
  console.log(res.join('\n'));
})();
