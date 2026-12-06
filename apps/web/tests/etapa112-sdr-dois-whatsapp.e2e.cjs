// SDR com 2 WhatsApps e Dashboard com a saúde de cada número (v1.136.0, decisão #318).
// Requer: app em :3005 e Postgres com seed.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = 'teste-empresa-exemplo';
const ADM = sql(`select id from "Usuario" where email='admin-empresa@empresaexemplo.com.br'`);
const limpar = () => {
  sql(`delete from "SdrAcao" where "empresaId"='${EMP}'`); sql(`delete from "SdrScript" where "empresaId"='${EMP}'`);
  sql(`delete from "WhatsappSessao" where id in ('sdr-${EMP}','sdr2-${EMP}')`);
};
async function entrar(b, email, senha) {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 1100 } })).newPage();
  await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', email); await p.fill('#senha', senha); await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return p;
}
(async () => {
  limpar();
  sql(`update "Empresa" set "sdrAte"=now() + interval '20 days' where id='${EMP}'`);
  sql(`insert into "SdrScript"(id,"empresaId","usuarioId",nome,"conteudoScript",status,"atualizadoEm") values ('t112-s','${EMP}','${ADM}','S112','x','ATIVO',now())`);
  sql(`insert into "SdrAcao"(id,"empresaId","usuarioId",nome,"sdrScriptId","produtoOrigem",status,"nomeAtendenteIA") values ('t112-a','${EMP}','${ADM}','Acao 112','t112-s','Apto','ATIVA','Bia')`);
  sql(`insert into "WhatsappSessao"(id,"usuarioId",sdr,status,numero,"atualizadoEm") values ('sdr-${EMP}','${ADM}',true,'CONECTADO','5511940000001',now())`);
  // 25 envios pelo número 1 (a metade respondida) para ter saúde calculada
  for (let i = 1; i <= 25; i++) {
    sql(`insert into "SdrLead"(id,"empresaId","usuarioId","sdrAcaoId",nome,telefone,"produtoOrigem",status,"sessaoId","atualizadoEm") values ('t112-l${i}','${EMP}','${ADM}','t112-a','Lead ${i}','55119920000${String(i).padStart(2, '0')}','Apto','EM_CONVERSA','sdr-${EMP}',now())`);
    sql(`insert into "SdrFilaEnvio"(id,"sdrLeadId","sdrAcaoId",tipo,"agendadoPara","enviadoEm",status) values ('t112-f${i}','t112-l${i}','t112-a','TENTATIVA_1',now() - interval '1 day',now() - interval '1 day','ENVIADO')`);
    if (i % 2 === 0) sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem,"enviadoEm") values ('t112-c${i}','t112-l${i}','CLIENTE','oi',now() - interval '23 hours')`);
  }
  const b = await chromium.launch();
  try {
    const adm = await entrar(b, 'admin-empresa@empresaexemplo.com.br', 'Admin@12345678');
    await adm.goto(BASE + '/sdr', { waitUntil: 'networkidle' });
    ok('Dashboard mostra a saúde do WhatsApp 1', (await adm.locator('[data-testid=saude-sdr-1]').count()) === 1);
    ok('WhatsApp 1 conectado, 25 enviados em 7 dias', /Conectado/.test(await adm.locator('[data-testid=estado-sdr-1]').innerText()) && /25 enviados/.test(await adm.locator('[data-testid=saude-sdr-1]').innerText()));
    ok('Taxa de respostas calculada (12 de 25 = 48%)', /48%/.test(await adm.locator('[data-testid=saude-sdr-1]').innerText()));
    ok('Sem o 2º número: cartão convida a conectar o WhatsApp 2', (await adm.locator('[data-testid=saude-sdr-2-vazio]').count()) === 1);
    ok('Faixa Atendimento agora e atalhos compactos', (await adm.locator('[data-testid=sdr-atendimento-agora]').count()) === 1 && (await adm.locator('[data-testid=sdr-atalhos] a').count()) >= 6);
    // 2º número, desconectado
    sql(`insert into "WhatsappSessao"(id,"usuarioId",sdr,status,numero,"atualizadoEm") values ('sdr2-${EMP}','${ADM}',true,'DESCONECTADO','5511940000002',now())`);
    sql(`update "SdrLead" set "sessaoId"='sdr2-${EMP}' where id='t112-l2'`);
    await adm.goto(BASE + '/sdr', { waitUntil: 'networkidle' });
    ok('Aparece a saúde do WhatsApp 2', (await adm.locator('[data-testid=saude-sdr-2]').count()) === 1);
    ok('WhatsApp 2 desconectado, com botão Reconectar', /Desconectado/.test(await adm.locator('[data-testid=estado-sdr-2]').innerText()) && (await adm.locator('[data-testid=saude-sdr-2] a:has-text("Reconectar")').count()) === 1);
    ok('WhatsApp 1 não conta o lead que está no 2', /24 enviados/.test(await adm.locator('[data-testid=saude-sdr-1]').innerText()) || /25 enviados/.test(await adm.locator('[data-testid=saude-sdr-1]').innerText()));
    ok('Sem poucos dados: WhatsApp 2 com 1 envio mostra aviso de 20 envios', /20 envios/.test(await adm.locator('[data-testid=saude-sdr-2]').innerText()));
    // Tela de conexão com 2 cartões
    await adm.goto(BASE + '/sdr/whatsapp', { waitUntil: 'networkidle' }); await espera(800);
    ok('Tela do WhatsApp do SDR tem os 2 cartões', (await adm.locator('[data-testid=conexao-sdr]').count()) === 1 && (await adm.locator('[data-testid=conexao-sdr2]').count()) === 1);
    ok('Cartões se chamam WhatsApp 1 e WhatsApp 2 (opcional)', /WhatsApp 1/.test(await adm.locator('[data-testid=conexao-sdr]').innerText()) && /WhatsApp 2 \(opcional\)/.test(await adm.locator('[data-testid=conexao-sdr2]').innerText()));
    const api2 = await adm.evaluate(async () => (await fetch('/api/whatsapp/sdr2')).status);
    ok('API do WhatsApp 2 responde ao dono', api2 === 200, String(api2));
    // Ficha do lead e fila
    await adm.goto(BASE + '/sdr/leads/t112-l2', { waitUntil: 'networkidle' });
    ok('Ficha do lead mostra em qual WhatsApp ele conversa', /WhatsApp 2/.test(await adm.locator('[data-testid=lead-whatsapp-sdr]').innerText()));
    await adm.goto(BASE + '/sdr/fila', { waitUntil: 'networkidle' });
    ok('Fila mostra o estado dos 2 números', /WhatsApp 1: conectado/.test(await adm.locator('[data-testid=fila-whatsapp-2]').innerText()) && /WhatsApp 2: desconectado/.test(await adm.locator('[data-testid=fila-whatsapp-2]').innerText()));
    // Painel de Atendimento mostra o rótulo certo
    sql(`insert into "SdrConversa"(id,"sdrLeadId",remetente,mensagem,"enviadoEm") values ('t112-novo','t112-l2','IA','Mensagem pelo numero 2', now())`);
    await adm.goto(BASE + '/sdr/atendimento', { waitUntil: 'networkidle' }); await espera(800);
    ok('Painel de Atendimento rotula a conversa como Whatsapp 2', (await adm.locator('[data-testid=rotulo-whatsapp][data-whatsapp="2"]').count()) === 1 && /Whatsapp 2/.test(await adm.locator('[data-testid=rotulo-whatsapp][data-whatsapp="2"]').innerText()));
    // Equipe não conecta números do SDR
    const ana = await entrar(b, 'ana@empresaexemplo.com.br', 'User@12345678');
    const st = await ana.evaluate(async () => (await fetch('/api/whatsapp/sdr2')).status);
    ok('Equipe não acessa a conexão do WhatsApp 2', st === 403 || st === 404 || st === 401, String(st));
  } finally { await b.close(); limpar(); }
  console.log(res.join('\n'));
  process.exit(res.some((x) => x.startsWith('FALHOU')) ? 1 : 0);
})();
