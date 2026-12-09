// Teste de ponta a ponta da decisão #214: leads dos usuários protegidos por senha de uso único (cofre) e tela Número da plataforma
// protegida pela senha de login. Sem WhatsApp real no teste, a senha é gravada direto na sessão (só o hash), como o envio faria.
// Uso: node apps/web/tests/etapa51-cofre-leads.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const { createHash } = require('crypto');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Novo layout de Leads (decisão #366): a ação do lead fica no painel; o cadastro abre numa gaveta.
const abrirAdd = async (p) => { if (!(await p.locator('#bulk').isVisible().catch(() => false))) await p.click('[data-testid=abrir-adicionar]'); };
const escolherLead = async (p, seletorLinha) => { await p.click(seletorLinha + ' td:nth-child(2)'); await p.locator('[data-testid=painel-lead]').first().waitFor(); };
const acao = async (p, nome, botao) => { await escolherLead(p, `tr:has-text("${nome}")`); await p.click(`[data-testid=painel-lead] >> button:has-text("${botao}")`); };

const EU = sql(`select id from "Usuario" where email='superadmin@disparopro.com.br'`);
const IND = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const sessao = () => sql(`select id from "Sessao" where "usuarioId"='${EU}' order by "criadoEm" desc limit 1`);
const hash = (sid, senha) => createHash('sha256').update(`cofre:${sid}:${senha}`).digest('hex');
const darSenha = (senha, haMin = 0) => sql(`update "Sessao" set "cofreHash"='${hash(sessao(), senha)}', "cofreGeradoEm"=now() - interval '${haMin} minutes', "cofreAcessoAte"=null where id='${sessao()}'`);
const limpar = () => { sql(`delete from "Lead" where nome like 'T51 %'`); sql(`delete from "TentativaLogin" where chave like 'cofre%'`); };
(async () => {
  limpar();
  sql(`insert into "Lead"(id,codigo,"codigoUsuario","usuarioId",nome,telefone,status,ativo,"criadoEm","atualizadoEm") values ('t51a','T51A1','U','${IND}','T51 Lead do Usuario','5511994510001','NOVO',true,now(),now()), ('t51b','T51B1','S','${EU}','T51 Lead do Super','5511994510002','NOVO',true,now(),now())`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'superadmin@disparopro.com.br'); await p.fill('#senha', 'Super@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    const texto = async (u) => { await p.goto(BASE + u); await espera(900); return p.innerText('body'); };
    const digitar = async (s) => { await p.fill('[data-testid=cofre-senha]', s); await p.click('[data-testid=cofre-entrar]'); await espera(1500); };

    // 1) Quadros separados
    let t = await texto('/leads');
    ok('Leads abre em Meus leads, só com o lead do Super Admin', t.includes('T51 Lead do Super') && !t.includes('T51 Lead do Usuario'));
    t = await texto('/leads?quadro=usuarios');
    ok('Leads dos usuários: cadeado e nenhum lead à mostra', (await p.locator('[data-testid=cofre-cadeado]').count()) === 1 && !t.includes('T51 Lead do Usuario'));
    await p.screenshot({ path: `${OUT}/etapa51-cadeado.png` });

    // 2) Sem WhatsApp da plataforma no ar: não envia e não guarda senha
    await p.click('[data-testid=cofre-pedir]'); await espera(3000);
    const m1 = await p.locator('[data-testid=cofre-msg]').innerText();
    ok('Sem WhatsApp da plataforma: avisa que não enviou', /WhatsApp/.test(m1), m1);
    ok('Falha no envio não deixa senha guardada', sql(`select count(*) from "Sessao" where id='${sessao()}' and "cofreHash" is not null`) === '0');
    ok('A senha não fica em nenhuma mensagem da plataforma', sql(`select count(*) from "MensagemPlataforma" where texto like '%Senha de acesso aos leads%' and texto not like '%descartada%'`) === '0');

    // 3) Senha errada e certa (uso único)
    darSenha('123456');
    t = await texto('/leads?quadro=usuarios');
    ok('Com senha já pedida, a tela mostra o campo de digitar', (await p.locator('[data-testid=cofre-senha]').count()) === 1);
    await digitar('000000');
    ok('Senha errada é recusada', /Senha errada/.test(await p.locator('[data-testid=cofre-msg]').innerText()));
    await digitar('123456');
    await espera(1200);
    t = await p.innerText('body');
    ok('Senha certa libera os leads dos usuários', t.includes('T51 Lead do Usuario') && (await p.locator('[data-testid=cofre-aberto]').count()) === 1);
    ok('A senha foi descartada depois do uso', sql(`select count(*) from "Sessao" where id='${sessao()}' and "cofreHash" is null and "cofreAcessoAte" > now()`) === '1');
    const resta = sql(`select round(extract(epoch from ("cofreAcessoAte" - now()))/60) from "Sessao" where id='${sessao()}'`);
    ok('O acesso dura 20 minutos', Math.abs(Number(resta) - 20) <= 1, resta);
    await p.screenshot({ path: `${OUT}/etapa51-liberado.png` });
    t = await texto('/conversas?quadro=usuarios');
    ok('Conversas dos usuários também abrem com o cofre aberto', (await p.locator('[data-testid=cofre-cadeado]').count()) === 0);
    t = await texto('/relatorios/lead-individual');
    ok('Relatório de leads abre com o cofre aberto', (await p.locator('[data-testid=cofre-cadeado]').count()) === 0);

    // 4) Passados os 20 minutos o cadeado volta
    sql(`update "Sessao" set "cofreAcessoAte"=now() - interval '1 minute' where id='${sessao()}'`);
    t = await texto('/leads?quadro=usuarios');
    ok('Acesso vencido: cadeado de volta', (await p.locator('[data-testid=cofre-cadeado]').count()) === 1 && !t.includes('T51 Lead do Usuario'));
    t = await texto('/conversas?quadro=usuarios');
    ok('Conversas dos usuários: cadeado de volta', (await p.locator('[data-testid=cofre-cadeado]').count()) === 1);
    t = await texto('/relatorios/lead-individual');
    ok('Relatório de leads: cadeado de volta', (await p.locator('[data-testid=cofre-cadeado]').count()) === 1);
    const api = await p.request.get(BASE + '/api/relatorios/lead-individual?usuario=' + IND);
    ok('Exportação do relatório de leads bloqueada sem o cofre', api.status() === 403);

    // 5) Senha vencida (mais de 5 minutos) e já usada
    darSenha('654321', 6);
    t = await texto('/leads?quadro=usuarios');
    ok('Senha com mais de 5 minutos não aparece como válida', (await p.locator('[data-testid=cofre-senha]').count()) === 0);
    darSenha('654321', 0); await texto('/leads?quadro=usuarios'); await digitar('654321');
    await texto('/leads?quadro=usuarios');
    ok('Senha usada não vale de novo', (await p.locator('[data-testid=cofre-senha]').count()) === 0);
    ok('Usada uma vez, o hash some', sql(`select count(*) from "Sessao" where id='${sessao()}' and "cofreHash" is not null`) === '0');

    // 6) 5 erros bloqueiam por 15 minutos
    sql(`update "Sessao" set "cofreAcessoAte"=null where id='${sessao()}'`);
    darSenha('111111'); await texto('/leads?quadro=usuarios');
    for (let i = 0; i < 5; i++) { if (await p.locator('[data-testid=cofre-senha]').count()) await digitar('999999'); }
    ok('Depois de 5 erros fica bloqueado por 15 minutos', /bloqueado|Muitas tentativas/.test(await p.locator('[data-testid=cofre-msg]').innerText().catch(() => '')), await p.locator('[data-testid=cofre-msg]').innerText().catch(() => ''));
    sql(`delete from "TentativaLogin" where chave like 'cofre%'`);

    // 7) Número da plataforma: trava com a senha de login
    t = await texto('/numero-plataforma');
    ok('Número da plataforma: cadeado pedindo a senha de login', (await p.locator('[data-testid=cofre-cadeado][data-modo=plataforma]').count()) === 1 && !t.includes('Fila de envio'));
    const apiPlat = await p.request.get(BASE + '/api/whatsapp/plataforma');
    ok('A conexão do número da plataforma também fica bloqueada', apiPlat.status() === 403);
    await digitar('senha-errada-123');
    ok('Senha de login errada é recusada', /Senha errada/.test(await p.locator('[data-testid=cofre-msg]').innerText()));
    await digitar('Super@12345678'); await espera(1200);
    t = await p.innerText('body');
    ok('Senha de login certa libera a tela por 20 minutos', t.includes('Fila de envio') && (await p.locator('[data-testid=cofre-aberto]').count()) === 1);
    ok('Com a tela liberada, a conexão responde', (await p.request.get(BASE + '/api/whatsapp/plataforma')).status() === 200);
    sql(`update "Sessao" set "plataformaAcessoAte"=now() - interval '1 minute' where id='${sessao()}'`);
    t = await texto('/numero-plataforma');
    ok('Passados os 20 minutos a tela trava de novo', !t.includes('Fila de envio'));

    // 8) Registro em Logs
    ok('Acessos e erros ficam em Logs (sem a senha)', Number(sql(`select count(*) from "Log" where texto like 'Cofre dos leads%' or texto like 'Número da plataforma%'`)) >= 4 && sql(`select count(*) from "Log" where (texto like 'Cofre%' or texto like 'Número da plataforma%') and texto ~ '[0-9]{6}'`) === '0');
  } finally {
    limpar(); sql(`update "Sessao" set "cofreHash"=null,"cofreAcessoAte"=null,"plataformaAcessoAte"=null where "usuarioId"='${EU}'`);
    await b.close();
  }
  console.log(res.join('\n')); console.log(`Resultado: ${res.filter((x) => x.startsWith('PASSOU')).length} passaram, ${res.filter((x) => x.startsWith('FALHOU')).length} falharam`);
})();
