// IP da Plataforma com 3 fases (decisão #368, v1.182.0): cadastro, chave no Dashboard do Super Admin, travas e fases.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa136-ip-plataforma.e2e.cjs
const { chromium } = require('playwright');
const net = require('net');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Proxy de mentira: responde 200 ao CONNECT
const proxy = net.createServer((s) => { s.once('data', () => s.end('HTTP/1.1 200 Connection established\r\n\r\n')); });
const modo = () => sql(`select "ipPlataformaModo" from "ConfigVenda" where id='config'`);
const linhasIp = () => Number(sql(`select count(*) from "IpWhatsapp" where tipo='PLATAFORMA'`));

(async () => {
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  const PORTA = proxy.address().port;
  const b = await chromium.launch();
  try {
    sql(`delete from "IpWhatsapp" where tipo='PLATAFORMA'`);
    sql(`update "ConfigVenda" set "ipPlataformaModo"='DESLIGADO' where id='config'`);
    const c = await b.newContext({ viewport: { width: 1440, height: 1100 } }); const a = await c.newPage();
    a.on('dialog', (d) => d.accept());
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await a.fill('#email', 'superadmin@disparopro.com.br'); await a.fill('#senha', 'Super@12345678'); await a.click('button[type=submit]'); await a.waitForURL('**/dashboard');

    // ===== 1. Sem IP cadastrado =====
    for (const v of ['', '?visao=sala']) {
      await a.goto(BASE + '/dashboard' + v, { waitUntil: 'networkidle' });
      ok(`Dashboard${v ? ' (Sala de controle)' : ''}: aparece a chave do IP da Plataforma`, (await a.locator('[data-testid=chave-ip-plataforma]').count()) === 1);
    }
    ok('Sem IP: LED vermelho (Desligado) e aviso "Nenhum IP cadastrado"', (await a.getAttribute('[data-testid=led-ip-plataforma]', 'data-fase')) === 'DESLIGADO' && (await a.locator('[data-testid=ip-plataforma-vazio]').count()) === 1);
    ok('Sem IP: Plataforma e Usuários travados, Desligado liberado', (await a.isDisabled('[data-testid=fase-PLATAFORMA]')) && (await a.isDisabled('[data-testid=fase-USUARIOS]')) && !(await a.isDisabled('[data-testid=fase-DESLIGADO]')));

    // ===== 2. Cadastro na tela de IPs =====
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    const totalAntes = await a.innerText('[data-testid=total-ips]');
    ok('Tela de IPs tem o cartão "IP da Plataforma"', (await a.locator('[data-testid=ip-da-plataforma]').count()) === 1);
    await a.click('[data-testid=editar-ip-plataforma]'); await espera(400);
    await a.fill('[data-testid=colar-dados-ip-plataforma]', `127.0.0.1:${PORTA}:u136:s136`);
    ok('Colar preenche IP e porta', (await a.inputValue('[data-testid=endereco-ip-plataforma]')) === '127.0.0.1' && (await a.inputValue('[data-testid=porta-ip-plataforma]')) === String(PORTA));
    await a.click('[data-testid=salvar-ip-plataforma]'); await espera(2500);
    ok('IP da Plataforma gravado (tipo PLATAFORMA, 1 vaga, teste OK)', sql(`select tipo||'/'||vagas||'/'||estado from "IpWhatsapp" where tipo='PLATAFORMA'`) === 'PLATAFORMA/1/OK');
    ok('Senha guardada criptografada (nunca em texto)', sql(`select senha from "IpWhatsapp" where tipo='PLATAFORMA'`) !== 's136' && sql(`select length(senha)>10 from "IpWhatsapp" where tipo='PLATAFORMA'`) === 't');
    await a.reload({ waitUntil: 'networkidle' });
    ok('O IP da Plataforma não conta nos totais do gestor (IPs ativos)', (await a.innerText('[data-testid=total-ips]')) === totalAntes);
    ok('O IP da Plataforma não aparece nas colunas Individual/Empresa/SDR', (await a.locator('[data-testid^=coluna-] >> text=127.0.0.1').count()) === 0);
    ok('Cartão mostra IP:porta e "Conexão ok"', /127\.0\.0\.1/.test(await a.innerText('[data-testid=ip-plataforma-endereco]')) && /Conexão ok/.test(await a.innerText('[data-testid=estado-ip-plataforma]')));

    // ===== 3. Fases no Dashboard =====
    await a.goto(BASE + '/dashboard', { waitUntil: 'networkidle' });
    ok('Com IP: o interruptor fica liberado e a opção "todos no IP da Plataforma" só depois de ligar', !(await a.isDisabled('[data-testid=fase-PLATAFORMA]')) && (await a.isDisabled('[data-testid=fase-USUARIOS]')));
    await a.click('[data-testid=fase-PLATAFORMA]'); await espera(2500);
    ok('Verde (Plataforma) grava a fase', modo() === 'PLATAFORMA');
    ok('LED verde', (await a.getAttribute('[data-testid=led-ip-plataforma]', 'data-fase')) === 'PLATAFORMA' && /rgb\(22, 163, 74\)/.test(await a.locator('[data-testid=led-ip-plataforma]').evaluate((e) => getComputedStyle(e).backgroundColor)));
    await a.click('[data-testid=fase-USUARIOS]'); await espera(2500);
    ok('Amarelo (Usuários) grava a fase (com confirmação)', modo() === 'USUARIOS');
    ok('LED amarelo', /rgb\(234, 179, 8\)/.test(await a.locator('[data-testid=led-ip-plataforma]').evaluate((e) => getComputedStyle(e).backgroundColor)));
    ok('A fase fica registrada nos Logs', Number(sql(`select count(*) from "Log" where texto like 'IP da Plataforma: fase%usuários%'`)) >= 1);
    await a.click('[data-testid=fase-DESLIGADO]'); await espera(2500);
    ok('Vermelho (Desligado) grava a fase', modo() === 'DESLIGADO');
    ok('LED vermelho', /rgb\(220, 38, 38\)/.test(await a.locator('[data-testid=led-ip-plataforma]').evaluate((e) => getComputedStyle(e).backgroundColor)));
    await a.goto(BASE + '/dashboard?visao=sala', { waitUntil: 'networkidle' });
    await a.click('[data-testid=fase-PLATAFORMA]'); await espera(2500);
    ok('A chave também funciona na Sala de controle', modo() === 'PLATAFORMA');

    // ===== 4. Travas =====
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    await a.click('[data-testid=remover-ip-plataforma]'); await espera(1500);
    ok('Não remove o IP enquanto a fase não é Desligado', linhasIp() === 1);
    sql(`update "ConfigVenda" set "ipPlataformaModo"='DESLIGADO' where id='config'`);
    sql(`update "IpWhatsapp" set porta=1 where tipo='PLATAFORMA'`); // porta fechada: o teste vai falhar
    await a.goto(BASE + '/dashboard', { waitUntil: 'networkidle' });
    await a.click('[data-testid=fase-PLATAFORMA]'); await espera(2500);
    ok('Com o teste do proxy falhando, a fase NÃO muda (fica Desligado)', modo() === 'DESLIGADO');
    ok('...e o teste novo marca o IP como falha', sql(`select estado from "IpWhatsapp" where tipo='PLATAFORMA'`) === 'FALHA');
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    await a.click('[data-testid=remover-ip-plataforma]'); await espera(2000);
    ok('Desligado: remove o IP da Plataforma', linhasIp() === 0);
    await c.close();
  } catch (e) { ok('execução sem erro', false, String(e).slice(0, 300)); }
  finally {
    sql(`delete from "IpWhatsapp" where tipo='PLATAFORMA'`);
    sql(`update "ConfigVenda" set "ipPlataformaModo"='DESLIGADO' where id='config'`);
    await b.close(); proxy.close();
  }
  console.log(res.join('\n'));
  console.log(`${res.filter((r) => r.startsWith('PASSOU')).length}/${res.length} passaram`);
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
