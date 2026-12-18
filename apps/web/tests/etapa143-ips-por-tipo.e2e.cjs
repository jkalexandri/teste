// WhatsApp por IP (pedido do dono, 18/12/2026; prévia docs/previas/ips-por-ip-*.png): números por IP do Individual e da Empresa,
// protegidos com "Alterar"; vale na hora para todos os IPs do tipo; diminuir não tira quem já está conectado; SDR fica de fora.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa143-ips-por-tipo.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => { const l = `${c ? 'PASSOU' : 'FALHOU'} — ${n}${!c && x ? ' (' + x + ')' : ''}`; res.push(l); console.error(l); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const vagasIp = (id) => sql(`select vagas from "IpWhatsapp" where id='${id}'`);

(async () => {
  const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
  // Guarda os valores atuais para devolver no fim
  const [indAntes, empAntes] = sql(`select "ipsVagasIndividual"||','||"ipsVagasEmpresa" from "ConfigVenda" where id='config'`).split(',');
  const limpar = () => { sql(`delete from "WhatsappSessao" where id like 't143-%'`); sql(`delete from "IpWhatsapp" where id like 't143-%' or endereco like '10.143.%'`); };
  limpar();
  sql(`update "ConfigVenda" set "ipsVagasIndividual"=2, "ipsVagasEmpresa"=2 where id='config'`);
  // 2 IPs Individuais, 1 de Empresa e 1 de SDR (4 vagas); o IP Individual 1 tem 2 números conectados
  sql(`insert into "IpWhatsapp"(id,endereco,porta,tipo,vagas,"atualizadoEm") values ('t143-i1','10.143.0.1',8000,'INDIVIDUAL',2,now()),('t143-i2','10.143.0.2',8000,'INDIVIDUAL',2,now()),('t143-e1','10.143.0.3',8000,'EMPRESA',2,now()),('t143-s1','10.143.0.4',8000,'SDR',4,now())`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId","ipId","atualizadoEm") values ('t143-a','${U}','t143-i1',now()),('t143-b','${U}','t143-i1',now())`);

  const b = await chromium.launch();
  try {
    const c = await b.newContext({ viewport: { width: 1440, height: 1000 } }); const p = await c.newPage();
    p.on('dialog', (d) => d.accept());
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/ips', { waitUntil: 'networkidle' });

    // Cartão protegido
    ok('Cartão "WhatsApp por IP" aparece', (await p.locator('[data-testid=whatsapp-por-ip]').count()) === 1);
    ok('Individual mostra "2 números por IP"', /2 números por IP/.test(await p.locator('[data-testid=valor-por-ip-INDIVIDUAL]').innerText()));
    ok('Empresa mostra "2 números por IP"', /2 números por IP/.test(await p.locator('[data-testid=valor-por-ip-EMPRESA]').innerText()));
    ok('Diz para quantos IPs vale (2 Individuais)', /os 2 IPs Individuais/.test(await p.locator('[data-testid=por-ip-INDIVIDUAL]').innerText()));
    ok('Protegido: sem campo até clicar em Alterar', (await p.locator('[data-testid^=campo-por-ip-]').count()) === 0);

    // Cancelar não salva
    await p.click('[data-testid=alterar-por-ip-INDIVIDUAL]');
    ok('Alterar abre o campo com o valor atual', (await p.locator('[data-testid=campo-por-ip-INDIVIDUAL]').inputValue()) === '2');
    ok('Enquanto altera um, o outro fica travado', await p.locator('[data-testid=alterar-por-ip-EMPRESA]').isDisabled());
    await p.fill('[data-testid=campo-por-ip-INDIVIDUAL]', '7'); await p.click('[data-testid=cancelar-por-ip-INDIVIDUAL]'); await espera(500);
    ok('Cancelar não salva', sql(`select "ipsVagasIndividual" from "ConfigVenda" where id='config'`) === '2' && vagasIp('t143-i1') === '2');

    // Aumentar o Individual: vale para todos os IPs Individuais; Empresa e SDR não mudam
    await p.click('[data-testid=alterar-por-ip-INDIVIDUAL]'); await p.fill('[data-testid=campo-por-ip-INDIVIDUAL]', '3');
    await p.click('[data-testid=salvar-por-ip-INDIVIDUAL]'); await espera(1500);
    ok('Salvar grava o valor do Individual', sql(`select "ipsVagasIndividual" from "ConfigVenda" where id='config'`) === '3');
    ok('Todos os IPs Individuais passam a ter 3 vagas', vagasIp('t143-i1') === '3' && vagasIp('t143-i2') === '3');
    ok('IP de Empresa e de SDR não mudam', vagasIp('t143-e1') === '2' && vagasIp('t143-s1') === '4');
    ok('Tela volta protegida com "3 números por IP"', /3 números por IP/.test(await p.locator('[data-testid=valor-por-ip-INDIVIDUAL]').innerText()) && (await p.locator('[data-testid^=campo-por-ip-]').count()) === 0);
    ok('Fica registrado nos Logs', sql(`select count(*) from "Log" where texto like 'WhatsApp por IP (Individual): 2 → 3%' and "criadoEm" > now() - interval '5 minutes'`) !== '0');

    // Empresa
    await p.click('[data-testid=alterar-por-ip-EMPRESA]'); await p.fill('[data-testid=campo-por-ip-EMPRESA]', '4');
    await p.click('[data-testid=salvar-por-ip-EMPRESA]'); await espera(1500);
    ok('Empresa: grava e atualiza o IP de Empresa', sql(`select "ipsVagasEmpresa" from "ConfigVenda" where id='config'`) === '4' && vagasIp('t143-e1') === '4');
    ok('Empresa não mexe nos Individuais', vagasIp('t143-i1') === '3');

    // Diminuir abaixo do que está em uso: ninguém sai do IP
    await p.click('[data-testid=alterar-por-ip-INDIVIDUAL]'); await p.fill('[data-testid=campo-por-ip-INDIVIDUAL]', '1');
    await p.click('[data-testid=salvar-por-ip-INDIVIDUAL]'); await espera(1500);
    ok('Diminuir para 1: os 2 números continuam no IP', sql(`select count(*) from "WhatsappSessao" where "ipId"='t143-i1'`) === '2' && vagasIp('t143-i1') === '1');
    await p.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    ok('O IP mostra "1 acima do limite"', /1 acima do limite/.test(await p.locator('[data-testid="acima-10.143.0.1"]').innerText().catch(() => '')));
    ok('Vagas livres do Individual não ficam negativas (só o IP vazio conta: 1)', /1 vaga livre/.test(await p.locator('[data-testid=vagas-INDIVIDUAL]').innerText()), await p.locator('[data-testid=vagas-INDIVIDUAL]').innerText());
    await p.screenshot({ path: OUT + '/ips-por-tipo-pc.png', fullPage: true });

    // Formulários: Individual/Empresa sem campo de vagas (valor do tipo); SDR com campo
    await p.click('[data-testid=novo-ip]'); await espera(400);
    const popup = p.locator('[data-testid=popup-ip]');
    ok('Adicionar IP (Individual): mostra o valor do tipo, sem campo', (await popup.locator('[data-testid=vagas-do-tipo]').innerText()).includes('1') && (await popup.locator('input[name=vagas]').count()) === 0);
    await popup.locator('select[name=tipo]').selectOption('SDR');
    ok('Adicionar IP (SDR): campo de vagas continua', (await popup.locator('input[name=vagas]').count()) === 1);
    await p.keyboard.press('Escape'); await espera(300);
    if (await popup.count()) await popup.locator('button:has-text("Cancelar")').click().catch(() => {});

    await p.click('[data-testid=colar-ips]'); await espera(400);
    const colar = p.locator('[data-testid=popup-colar]');
    await colar.locator('select[name=tipo]').selectOption('EMPRESA');
    await p.fill('[data-testid=linhas-ips]', '10.143.0.9:8000:u:s');
    await p.click('[data-testid=salvar-colados]'); await espera(1500);
    ok('Colar vários (Empresa): IP novo nasce com o valor da Empresa (4)', sql(`select vagas from "IpWhatsapp" where endereco='10.143.0.9'`) === '4');

    // Celular e 320 px: nada passa da tela
    for (const w of [390, 320]) {
      const cc = await b.newContext({ viewport: { width: w, height: 800 }, isMobile: true, hasTouch: true }); const m = await cc.newPage();
      await m.goto(BASE + '/login', { waitUntil: 'networkidle' });
      await m.fill('#email', 'superadmin@disparopro.com.br'); await m.fill('#senha', 'Super@12345678'); await m.click('button[type=submit]'); await m.waitForURL('**/dashboard');
      await m.goto(BASE + '/ips', { waitUntil: 'networkidle' });
      await m.click('[data-testid=alterar-por-ip-INDIVIDUAL]'); await espera(300);
      const t = await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
      const alt = await m.locator('[data-testid=cancelar-por-ip-INDIVIDUAL]').boundingBox();
      ok(`${w} px: nada passa da tela (alterando)`, t.sw <= t.iw, JSON.stringify(t));
      ok(`${w} px: botões com 48 px de altura`, alt && alt.height >= 47.5, JSON.stringify(alt));
      if (w === 390) { await m.locator('[data-testid=whatsapp-por-ip]').scrollIntoViewIfNeeded(); await m.screenshot({ path: OUT + '/ips-por-tipo-cel.png' }); }
      await cc.close();
    }
    await c.close();
  } catch (e) {
    ok('Sem erro inesperado', false, e.message.slice(0, 200));
  } finally {
    await b.close();
    limpar();
    sql(`update "ConfigVenda" set "ipsVagasIndividual"=${Number(indAntes) || 2}, "ipsVagasEmpresa"=${Number(empAntes) || 2} where id='config'`);
    const f = res.filter((l) => l.startsWith('FALHOU')).length;
    console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`);
    process.exit(f ? 1 : 0);
  }
})();
