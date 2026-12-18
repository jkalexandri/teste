// IPs dos WhatsApp — colar dados do fornecedor, teste automático e mensagem no rodapé do popup (decisão #356, v1.173.0).
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa130-ips-colar-dados.e2e.cjs
const { chromium } = require('playwright');
const net = require('net');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Proxy de mentira: aceita usuario:senha = "u130:s130" e responde 200 ao CONNECT; senão 407
const proxy = net.createServer((s) => {
  s.once('data', (d) => {
    const bom = d.toString().includes(Buffer.from('u130:s130').toString('base64'));
    s.end(bom ? 'HTTP/1.1 200 Connection established\r\n\r\n' : 'HTTP/1.1 407 Proxy Authentication Required\r\n\r\n');
  });
});
(async () => {
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  const PORTA = proxy.address().port;
  const P = '[data-testid=popup-ip]';
  const valor = (nome) => a.inputValue(`${P} input[name=${nome}]`);
  const status = () => a.locator('[data-testid=status-ip]');
  let a;
  const b = await chromium.launch();
  try {
    sql(`delete from "IpWhatsapp" where usuario in ('u130','u130x')`);
    const c = await b.newContext({ viewport: { width: 1440, height: 1100 } }); a = await c.newPage();
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await a.fill('#email', 'superadmin@disparopro.com.br'); await a.fill('#senha', 'Super@12345678'); await a.click('button[type=submit]'); await a.waitForURL('**/dashboard');
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });

    // ===== 1. Colar preenche os quatro campos e testa sozinho =====
    await a.click('[data-testid=novo-ip]'); await espera(400);
    ok('Popup "Adicionar IP" tem o campo para colar os dados do fornecedor', (await a.locator(`${P} [data-testid=colar-dados-ip]`).count()) === 1);
    await a.fill('[data-testid=colar-dados-ip]', `127.0.0.1:${PORTA}:u130:s130`);
    ok('Colar preenche IP, porta, usuário e senha', (await valor('endereco')) === '127.0.0.1' && (await valor('porta')) === String(PORTA) && (await valor('usuario')) === 'u130' && (await valor('senha')) === 's130');
    ok('Aviso verde "Preenchido"', /Preenchido/.test(await a.locator('[data-testid=aviso-colar-ip]').innerText()));
    // Vagas do Individual vêm do cartão "WhatsApp por IP" (18/12/2026): sem campo, só o valor do tipo (padrão 2)
    ok('Não mexe em País, Tipo, Vagas e Custo', (await valor('pais')) === 'BR' && (await a.locator(`${P} [data-testid=vagas-do-tipo]`).innerText()).includes('2') && (await valor('custoMensal')) === '');
    await espera(2500);
    ok('Testa sozinho: "Ativo e funcionando"', (await status().getAttribute('data-estado')) === 'ativo' && /Ativo e funcionando/.test(await status().innerText()), await status().innerText());

    // ===== 2. Senha errada: o teste mostra o motivo =====
    await a.fill('[data-testid=colar-dados-ip]', `127.0.0.1:${PORTA}:u130:errada`);
    await espera(2500);
    ok('Senha errada: status vermelho com o motivo (407)', (await status().getAttribute('data-estado')) === 'falha' && /407/.test(await status().innerText()), await status().innerText());

    // ===== 3. Texto sem sentido não preenche nada =====
    await a.fill('[data-testid=colar-dados-ip]', `127.0.0.1:${PORTA}:u130:s130`); await espera(2500);
    await a.fill('[data-testid=colar-dados-ip]', 'texto qualquer'); await espera(300);
    ok('Texto inválido: aviso e campos continuam como estavam', /Não entendi/.test(await a.locator('[data-testid=aviso-colar-ip]').innerText()) && (await valor('endereco')) === '127.0.0.1');

    // ===== 4. Senha com ":" =====
    await a.fill('[data-testid=colar-dados-ip]', `127.0.0.1:${PORTA}:u130:ab:cd`); await espera(300);
    ok('Senha com ":" fica inteira (ab:cd)', (await valor('senha')) === 'ab:cd');
    await a.fill('[data-testid=colar-dados-ip]', `u130:s130@127.0.0.1:${PORTA}`); await espera(300);
    ok('Formato usuario:senha@ip:porta também vale', (await valor('endereco')) === '127.0.0.1' && (await valor('usuario')) === 'u130' && (await valor('senha')) === 's130');

    // ===== 5. Salvar: a mensagem fica no rodapé, o popup fica aberto e a senha some da tela =====
    await espera(2500);
    await a.click('[data-testid=salvar-ip]'); await espera(2500);
    ok('Depois de salvar: "IP salvo e ativo" continua no rodapé', (await status().getAttribute('data-estado')) === 'ativo' && /IP salvo e ativo/.test(await status().innerText()), await status().innerText());
    ok('O popup fica aberto e o botão vira Fechar', (await a.locator('[data-testid=fechar-ip]').count()) === 1 && (await a.locator('[data-testid=salvar-ip]').count()) === 0);
    const linha = sql(`select estado||'|'||(case when "testadoEm" is null then 'sem hora' else 'com hora' end) from "IpWhatsapp" where usuario='u130'`);
    ok('Resultado do teste gravado no IP (OK, com hora)', linha === 'OK|com hora', linha);
    ok('A senha não fica na tela depois de salvar', !(await a.content()).includes('s130'));
    await a.click('[data-testid=fechar-ip]'); await espera(500);
    ok('Fechar encerra o popup e o IP aparece na lista', (await a.locator(P).count()) === 0 && /127\.0\.0\.1/.test(await a.locator('body').innerText()));

    // ===== 6. IP que falha no teste é salvo mesmo assim, como "falha" =====
    await a.click('[data-testid=novo-ip]'); await espera(400);
    await a.fill('[data-testid=colar-dados-ip]', `127.0.0.1:${PORTA + 1}:u130x:x`); await espera(300);
    await a.click('[data-testid=salvar-ip]'); await espera(3000);
    ok('IP que não responde: salvo com aviso vermelho', (await status().getAttribute('data-estado')) === 'falha' && /salvo, mas o teste falhou/.test(await status().innerText()), await status().innerText());
    const f = sql(`select estado from "IpWhatsapp" where usuario='u130x'`);
    ok('Salvo com estado FALHA', f === 'FALHA', f);
    await a.click('[data-testid=fechar-ip]'); await espera(300);

    // ===== 7. Editar IP não tem o campo de colar nem teste automático =====
    await a.reload({ waitUntil: 'networkidle' });
    await a.locator('button', { hasText: 'Editar' }).first().click(); await espera(400);
    ok('Editar IP não tem o campo de colar', (await a.locator('[data-testid=colar-dados-ip]').count()) === 0);
    ok('Editar IP não mostra status de teste', (await status().getAttribute('data-estado')) === 'vazio');
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 300)); }
  finally {
    sql(`delete from "IpWhatsapp" where usuario in ('u130','u130x')`);
    await b.close(); proxy.close();
    console.log(res.join('\n'));
    process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
  }
})();
