// IPs dos WhatsApp (etapa 1, v1.138.0, decisão #320): cadastro, teste de conexão, custo nos planos (flag) e despesa automática.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa114-ips-custo.e2e.cjs
const { chromium } = require('playwright');
const { editarPlano, selecionarPlano } = require('./_planos-admin.cjs');
const { contaNoMenu } = require('./_menu.cjs'); // menu do Super Admin no PC é a aba "Menu" (decisões #430/#432)
const net = require('net');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const suf = Date.now().toString().slice(-6);
let ipN = 0;
const post = async (url, corpo) => {
  const r = await fetch(BASE + url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.114.${suf.slice(-3)}.${++ipN}` }, body: JSON.stringify(corpo) });
  return { status: r.status, corpo: await r.json().catch(() => ({})) };
};
// Proxy de mentira: aceita usuario:senha = "u114:s114" e responde 200 ao CONNECT; senão 407
const proxy = net.createServer((s) => {
  s.once('data', (d) => {
    const t = d.toString();
    const bom = t.includes(Buffer.from('u114:s114').toString('base64'));
    s.end(bom ? 'HTTP/1.1 200 Connection established\r\n\r\n' : 'HTTP/1.1 407 Proxy Authentication Required\r\n\r\n');
  });
});
(async () => {
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  const PORTA = proxy.address().port;
  const PL = sql(`select id from "Plano" where slug='individual'`);
  const ant = sql(`select "precoAtual"||'|'||coalesce("custoIp"::text,'')||'|'||"incluirCustoIp" from "Plano" where id='${PL}'`);
  sql(`update "Plano" set "precoAtual"=2990, "descontosPrazo"='{10,15,20}', "custoIp"=null, "incluirCustoIp"=false, "numerosPorIp"=2, "maxWhatsapps"=3 where id='${PL}'`);
  sql(`delete from "IpWhatsapp"`);
  const b = await chromium.launch();
  const EMAILS = [];
  const pedido = async (qtd, meses) => {
    const email = `t114-${suf}-${EMAILS.length}@x.com`; EMAILS.push(email);
    const r = await post('/api/pedidos', { planoId: PL, nome: 'Teste 114', email, whatsapp: '11988887777', quantidade: qtd, meses, forma: 'PIX' });
    return r.status === 200 ? sql(`select valor from "Pedido" where email='${email}' order by "criadoEm" desc limit 1`) : `${r.status} ${r.corpo.erro || ''}`;
  };
  try {
    const c = await b.newContext({ viewport: { width: 1440, height: 1100 } }); const a = await c.newPage();
    a.on('dialog', (d) => d.accept());
    await a.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await a.fill('#email', 'superadmin@disparopro.com.br'); await a.fill('#senha', 'Super@12345678'); await a.click('button[type=submit]'); await a.waitForURL('**/dashboard');

    // ===== 1. Tela de IPs =====
    await a.goto(BASE + '/ips', { waitUntil: 'networkidle' });
    ok('Menu do Super Admin tem "IPs dos WhatsApp"', (await contaNoMenu(a, 'IPs dos WhatsApp')) >= 1);
    ok('Sem IPs: totais zerados e aviso de que usa o IP da VPS', (await a.locator('[data-testid=total-ips]').innerText()) === '0' && /IP da VPS/.test(await a.locator('body').innerText()));
    await a.click('[data-testid=novo-ip]'); await espera(400);
    await a.fill('[data-testid=popup-ip] input[name=endereco]', '127.0.0.1');
    await a.fill('[data-testid=popup-ip] input[name=porta]', String(PORTA));
    await a.fill('[data-testid=popup-ip] input[name=usuario]', 'u114');
    await a.fill('[data-testid=popup-ip] input[name=senha]', 's114');
    await a.fill('[data-testid=popup-ip] input[name=custoMensal]', '12,00');
    await a.click('[data-testid=salvar-ip]'); await espera(1500);
    await a.click('[data-testid=fechar-ip]'); await espera(300); // o popup fica aberto mostrando o resultado do teste (decisão #356); Fechar encerra
    const linha = sql(`select endereco||'|'||porta||'|'||tipo||'|'||vagas||'|'||"custoMensal"||'|'||usuario from "IpWhatsapp"`);
    ok('IP cadastrado (tipo Individual, 2 vagas, R$ 12,00)', linha === `127.0.0.1|${PORTA}|INDIVIDUAL|2|1200|u114`, linha);
    const senhaBanco = sql(`select senha from "IpWhatsapp"`);
    ok('Senha do proxy guardada criptografada', senhaBanco !== '' && !senhaBanco.includes('s114'));
    ok('A senha não aparece na tela', !(await a.content()).includes('s114'));
    ok('Totais: 1 IP ativo, 0/2 vagas, custo R$ 12,00', (await a.locator('[data-testid=total-ips]').innerText()) === '1' && (await a.locator('[data-testid=total-vagas]').innerText()) === '0 / 2' && /12,00/.test(await a.locator('[data-testid=total-custo]').innerText()));
    // Teste de conexão pelo proxy de mentira
    await a.click(`[data-testid=testar-127\\.0\\.0\\.1]`); await espera(2500);
    ok('Testar: conexão ok pelo proxy', sql(`select estado from "IpWhatsapp"`) === 'OK');
    // Teste que falha (senha errada)
    sql(`update "IpWhatsapp" set usuario='errado'`);
    await a.reload({ waitUntil: 'networkidle' });
    await a.click(`[data-testid=testar-127\\.0\\.0\\.1]`); await espera(2500);
    ok('Senha errada: marca "Sem conexão" (407)', sql(`select estado||'|'||erro from "IpWhatsapp"`).startsWith('FALHA|') && /407/.test(sql(`select erro from "IpWhatsapp"`)));
    ok('Totais mostram 1 IP com problema', (await a.locator('[data-testid=total-problema]').innerText()) === '1');
    sql(`update "IpWhatsapp" set usuario='u114', estado='OK', erro=''`);
    // Colar vários
    await a.reload({ waitUntil: 'networkidle' });
    await a.click('[data-testid=colar-ips]'); await espera(400);
    await a.fill('[data-testid=linhas-ips]', '10.114.0.1:8080:usr:pass\nusr2:pass2@10.114.0.2:8081\nlixo sem porta\n127.0.0.1:' + PORTA + ':u114:s114');
    await a.selectOption('[data-testid=popup-colar] select[name=tipo]', 'EMPRESA');
    await a.fill('[data-testid=popup-colar] input[name=custoMensal]', '15,50');
    await a.click('[data-testid=salvar-colados]'); await espera(1500);
    ok('Colar vários: 2 criados (Empresa, R$ 15,50); 1 repetido e 1 linha inválida ignorados', sql(`select count(*) from "IpWhatsapp" where tipo='EMPRESA' and "custoMensal"=1550`) === '2' && sql(`select count(*) from "IpWhatsapp"`) === '3');
    ok('Os dois formatos de linha foram lidos', sql(`select string_agg(endereco||':'||porta||':'||usuario, ',' order by endereco) from "IpWhatsapp" where tipo='EMPRESA'`) === '10.114.0.1:8080:usr,10.114.0.2:8081:usr2');
    // Desativar / remover
    await a.locator('[data-testid="ip-10.114.0.2"] >> text=Desativar').click(); await espera(1200);
    ok('Desativar tira o IP dos totais (2 ativos)', sql(`select count(*) from "IpWhatsapp" where ativo`) === '2' && (await a.locator('[data-testid=total-ips]').innerText()) === '2');
    await a.click('[data-testid="remover-10.114.0.2"]'); await espera(400); await a.click('[data-testid=confirmar-remover]'); await espera(1200);
    ok('Remover apaga o IP', sql(`select count(*) from "IpWhatsapp" where endereco='10.114.0.2'`) === '0');
    await a.screenshot({ path: '/tmp/etapa114-ips.png', fullPage: true });

    // ===== 2. Despesa automática dos IPs (flag desligado) =====
    sql(`delete from "Lancamento" where "chaveAuto" like 'ip:%'`);
    await a.goto(BASE + '/financeiro/fixas', { waitUntil: 'networkidle' }); await espera(500); // a tela sincroniza o financeiro
    const mes = sql(`select to_char(now() - interval '3 hours','YYYY-MM')`);
    const desp = sql(`select count(*)||'|'||coalesce(sum(valor),0) from "Lancamento" where "chaveAuto" like 'ip:%:${mes}' and tipo='DESPESA'`);
    ok('Despesa do mês criada por IP ativo (127.0.0.1 R$ 12,00 + 10.114.0.1 R$ 15,50)', desp === '2|2750', desp);
    ok('Categoria da despesa: IPs dos WhatsApp', sql(`select count(*) from "Lancamento" l join "CategoriaFinanceira" c on c.id=l."categoriaId" where l."chaveAuto" like 'ip:%' and c.nome='IPs dos WhatsApp'`) === '2');
    await a.reload({ waitUntil: 'networkidle' }); await espera(500);
    ok('Rodar de novo não duplica', sql(`select count(*) from "Lancamento" where "chaveAuto" like 'ip:%:${mes}'`) === '2');
    // IP de empresa cujo plano cobra o IP no preço não gera despesa
    const EMP = sql(`select id from "Empresa" where id='teste-empresa-exemplo'`);
    const planoEmp = sql(`select coalesce("planoId",'') from "Empresa" where id='${EMP}'`);
    sql(`update "Empresa" set "planoId"='${PL}' where id='${EMP}'`);
    sql(`update "Plano" set "incluirCustoIp"=true where id='${PL}'`);
    sql(`update "IpWhatsapp" set "empresaId"='${EMP}' where endereco='10.114.0.1'`);
    sql(`delete from "Lancamento" where "chaveAuto" like 'ip:%'`);
    await a.reload({ waitUntil: 'networkidle' }); await espera(500);
    ok('IP de empresa com plano que inclui o custo não gera despesa (só o IP de Individual)', sql(`select count(*) from "Lancamento" where "chaveAuto" like 'ip:%:${mes}'`) === '1');
    sql(`update "Plano" set "incluirCustoIp"=false where id='${PL}'`);
    sql(`update "Empresa" set "planoId"=${planoEmp ? `'${planoEmp}'` : 'null'} where id='${EMP}'`);
    sql(`update "IpWhatsapp" set "empresaId"=null`);

    // ===== 3. Custo dos IPs no plano =====
    await a.goto(BASE + '/planos', { waitUntil: 'networkidle' });
    await editarPlano(a, 'Individual'); await espera(500);
    ok('Editor do plano tem o bloco "Custo dos IPs"', (await a.locator('[data-testid=custo-ips]').count()) === 1);
    await a.fill('#f-custoIp', '12,00'); await espera(300);
    const tabela = await a.locator('[data-testid=tabela-custo-ips]').innerText();
    ok('Conferência: 1 número = 1 IP, 3 números = 2 IPs (IP inteiro)', /1\s+1\s+R\$\s*12,00/.test(tabela) && /3\s+2\s+R\$\s*24,00/.test(tabela), tabela.replace(/\s+/g, ' ').slice(0, 160));
    await a.check('[data-testid=incluir-custo-ip]'); await espera(200);
    ok('Com o flag a conferência mostra "Preço final"', /Preço final/i.test(await a.locator('[data-testid=tabela-custo-ips]').innerText()));
    await a.locator('button:has-text("Salvar")').first().click(); await espera(1500);
    ok('Plano salvo com custo R$ 12,00 e flag ligado', sql(`select "custoIp"||'|'||"incluirCustoIp"||'|'||"numerosPorIp" from "Plano" where id='${PL}'`) === '1200|true|2');
    ok('Preço atual digitado não foi alterado', sql(`select "precoAtual" from "Plano" where id='${PL}'`) === '2990');
    await c.close();

    // ===== 4. Preço com o flag ligado (pedido) =====
    ok('1 número: 29,90 + 1 IP (12,00) = R$ 41,90', (await pedido(1, 1)) === '4190');
    ok('2 números: 56,81 + 1 IP (12,00) = R$ 68,81', (await pedido(2, 1)) === '6881');
    ok('3 números: 82,23 + 2 IPs (24,00) = R$ 106,23', (await pedido(3, 1)) === '10623');
    ok('1 número por 3 meses: 80,73 (−10%) + 3 × 12,00 sem desconto = R$ 116,73', (await pedido(1, 3)) === '11673');
    ok('1 número por 12 meses: 287,04 (−20%) + 12 × 12,00 = R$ 431,04', (await pedido(1, 12)) === '43104');
    // Flag desligado: preço volta ao normal
    sql(`update "Plano" set "incluirCustoIp"=false where id='${PL}'`);
    ok('Flag desligado: 1 número volta a R$ 29,90', (await pedido(1, 1)) === '2990');
    ok('Flag desligado: 3 meses volta a R$ 80,73', (await pedido(1, 3)) === '8073');
    // Tela pública: cartão do plano mostra o preço com IP quando o flag está ligado
    sql(`update "Plano" set "incluirCustoIp"=true where id='${PL}'`);
    const c2 = await b.newContext({ viewport: { width: 1440, height: 1000 } }); const p = await c2.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.click('button:has-text("Planos")'); await espera(800);
    await p.locator('[aria-label="Planos"] article:has-text("Individual")').first().click();
    ok('Painel do plano mostra R$ 41,90 (com o IP)', (await p.locator('[aria-label="Planos"] [data-testid=total-plano]').innerText()).includes('41,90'));
    await c2.close();
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 400)); }
  finally {
    for (const e of EMAILS) sql(`delete from "Pedido" where email='${e}'`);
    sql(`delete from "Pedido" where email like 't114-%'`);
    sql(`delete from "Lancamento" where "chaveAuto" like 'ip:%'`);
    sql(`delete from "IpWhatsapp"`);
    const [pr, ci, fl] = ant.split('|');
    sql(`update "Plano" set "precoAtual"=${pr || 'null'}, "custoIp"=${ci || 'null'}, "incluirCustoIp"=${fl === 'true'} where id='${PL}'`);
    sql(`update "Plano" set "incluirCustoIp"=false where "incluirCustoIp"`);
    proxy.close(); await b.close();
  }
  console.log(res.join('\n'));
})();
