// Etapa 131 (decisão #357, v1.174.0): inserção de leads na campanha — pacotes e leads avulsos JUNTOS, lead que já está em outra campanha
// fica de fora (caixa para incluir), lista fixada ao Agendar/Iniciar, sem filtro por status e sem o painel "Adicionar leads".
// Requer: site em http://localhost:3005 e Postgres com seed. Uso: node apps/web/tests/etapa131-campanha-leads-mistos.e2e.cjs [pasta-prints]
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const OUT = process.argv[2] || '/tmp';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const EMP = sql(`select "empresaId" from "Usuario" where id='${ANA}'`);
const COD = sql(`select codigo from "Usuario" where id='${ANA}'`);
const ECOD = sql(`select codigo from "Empresa" where id='${EMP}'`);
const limpar = () => {
  sql(`delete from "Campanha" where assunto like 'T131%'`);
  sql(`delete from "Lead" where codigo like 'T131%'`);
  sql(`delete from "PacoteLeads" where "usuarioId"='${ANA}' and nome like 'T131 %'`);
  sql(`delete from "Log" where texto like '%T131 %'`);
};
(async () => {
  limpar();
  sql(`update "Usuario" set permissoes=ARRAY['leads','campanhas','conversas','arquivos','empresa-ia'], status='ATIVO' where id='${ANA}'`);
  const tinha = sql(`select count(*) from "WhatsappSessao" where id='${ANA}'`) === '1';
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511999990000', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  // Pacotes: A (3 leads, 1 pediu para sair há 10 dias), B (2 leads, 1 já está em outra campanha), C (1 ativo + 1 inativo)
  for (const [id, nome] of [['t131-pa', 'T131 A'], ['t131-pb', 'T131 B'], ['t131-pc', 'T131 C']]) sql(`insert into "PacoteLeads"(id,nome,"usuarioId","empresaId","atualizadoEm") values ('${id}','${nome}','${ANA}','${EMP}',now())`);
  let n = 0;
  const lead = (cod, pac, extra = {}) => { n++; sql(`insert into "Lead"(id,codigo,nome,telefone,status,ativo,"pediuSairEm","usuarioId","empresaId","codigoUsuario","codigoEmpresa","pacoteId","atualizadoEm") values ('t131-${cod}','T131${cod.toUpperCase()}','T131 Lead ${cod.toUpperCase()}','551190131${String(n).padStart(4, '0')}','${extra.status || 'NOVO'}',${extra.ativo === false ? 'false' : 'true'},${extra.sair ? "now() - interval '10 days'" : 'null'},'${ANA}','${EMP}','${COD}','${ECOD}','${pac}',now())`); };
  lead('a1', 't131-pa'); lead('a2', 't131-pa'); lead('a3', 't131-pa', { status: 'PEDIU_SAIR', sair: true });
  lead('b1', 't131-pb'); lead('b2', 't131-pb');
  lead('c1', 't131-pc'); lead('c2', 't131-pc', { ativo: false });
  // Outra campanha em andamento com o lead B2 pendente na fila
  sql(`insert into "Campanha"(id,"usuarioId","empresaId",assunto,mensagem,status,"iniciadaEm","totalLeads","produtoDefinido","atualizadoEm") values ('t131-outra','${ANA}','${EMP}','T131 Outra','Olá','EM_ANDAMENTO',now(),1,true,now())`);
  sql(`insert into "Envio"(id,"campanhaId","leadId",telefone,nome,ordem,status) select 't131-env','t131-outra',id,telefone,nome,0,'PENDENTE' from "Lead" where id='t131-b2'`);

  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1300 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T131 Mistos'); await p.selectOption('#produto-campanha', '__sem_vinculo');
    await p.fill('#msg', '{saudacao} {nome}, tudo bem? Temos uma novidade para você.');
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    await p.click('[role=tab]:has-text("Leads")'); await espera(1000);
    const resumo = async () => (await p.locator('[data-testid=resumo-leads]').innerText()).replace(/\n/g, ' ');
    const prontos = async (n) => ate(async () => new RegExp(`\\b${n} leads prontos`).test(await resumo()));

    // ---- 1) Tela: pacotes com contagens; leads avulsos sempre visíveis; sem filtro por status nem "todos os ativos"
    const lp = await p.locator('[data-testid=lista-pacotes-campanha]').innerText();
    ok('Pacote A: 3 leads ativos e "1 pediu para sair"', /T131 A\s+3 leads ativos/.test(lp) && /1 pediu para sair/.test(await p.locator('[data-testid="pacote-sair-T131 A"]').innerText()), lp.replace(/\n/g, ' | ').slice(0, 160));
    ok('Pacote B: 2 leads ativos e "1 em outra campanha"', /T131 B\s+2 leads ativos/.test(lp) && /1 em outra campanha/.test(await p.locator('[data-testid="pacote-outra-T131 B"]').innerText()));
    ok('Pacote C: 1 lead ativo (o inativo não conta) e sem avisos', /T131 C\s+1 lead ativo/.test(lp) && (await p.locator('[data-testid="pacote-sair-T131 C"]').count()) === 0 && (await p.locator('[data-testid="pacote-outra-T131 C"]').count()) === 0);
    ok('Os leads avulsos ficam sempre visíveis, junto dos pacotes', (await p.locator('[data-testid=leads-avulsos]').count()) === 1 && (await p.locator('[data-testid=lista-pacotes-campanha]').count()) === 1);
    ok('Não existem mais os botões "pacotes ou um a um", nem painel "Adicionar leads"', (await p.locator('[data-testid=sel-pacotes]').count()) === 0 && (await p.locator('[data-testid=sel-leads]').count()) === 0 && (await p.locator('[data-testid=painel-adicionar-leads]').count()) === 0);
    ok('Há o atalho "Criar pacote no menu Leads" (abre em outra aba)', (await p.locator('[data-testid=criar-pacote-leads]').getAttribute('target')) === '_blank');
    ok('Existe a caixa "Incluir também os que já estão em outra campanha", desmarcada', (await p.locator('[data-testid=incluir-em-outra]').count()) === 1 && !(await p.locator('[data-testid=incluir-em-outra]').isChecked()));

    // ---- 2) Nada escolhido: o Avançar avisa
    await p.click('[data-testid=avancar-passo]'); await espera(1200);
    ok('Sem pacote nem lead, Avançar avisa', /Escolha pelo menos um pacote de leads ou um lead\./.test(await p.locator('body').innerText()));

    // ---- 3) Pacote A: 2 prontos (o que pediu para sair há 10 dias é bloqueado)
    await p.check('[data-testid="pacote-camp-T131 A"]');
    ok('Ao marcar o pacote, a mensagem vermelha do Avançar some', await ate(async () => (await p.locator('[data-testid=erro-avancar]').count()) === 0));
    ok('Pacote A marcado: 2 leads prontos (1 bloqueado por ter pedido para sair)', await prontos(2), await resumo());
    ok('Aviso de quem pediu para sair há menos de 45 dias', /1 pediram para sair há menos de 45 dias/.test(await resumo()));

    // ---- 4) Pacote A + pacote B: o lead de B que está em outra campanha fica de fora
    await p.check('[data-testid="pacote-camp-T131 B"]');
    ok('A + B: 3 leads prontos (B2 está em outra campanha e fica de fora)', await prontos(3), await resumo());
    ok('Aviso: "1 já está em outra campanha e ficou de fora"', /1 já está em outra campanha e ficou de fora/.test(await resumo()));

    // ---- 5) Lead avulso de OUTRO pacote (C) junto com os pacotes marcados
    await p.fill('[aria-label="Buscar leads para a campanha"]', 'T131'); await espera(1000);
    const linhaA1 = p.locator('label:has-text("T131A1")'), linhaC1 = p.locator('label:has-text("T131C1")');
    ok('A etiqueta mostra "já está no pacote T131 A (marcado)" no lead de um pacote marcado', /já está no pacote T131 A \(marcado\)/.test(await linhaA1.innerText()));
    ok('O lead de um pacote não marcado mostra só o nome do pacote', /pacote T131 C/.test(await linhaC1.innerText()) && !/marcado/.test(await linhaC1.innerText()));
    await linhaC1.locator('input').check();
    ok('Pacotes A + B e o avulso C1 (de outro pacote): 4 leads prontos', await prontos(4), await resumo());
    // Lead avulso que já vem de um pacote marcado conta uma vez só
    await linhaA1.locator('input').check();
    ok('Avulso que já está num pacote marcado conta uma vez só (continua 4)', await prontos(4), await resumo());

    // ---- 6) Caixa "Incluir também os que já estão em outra campanha"
    await p.check('[data-testid=incluir-em-outra]');
    ok('Marcando a caixa, o lead de outra campanha entra (5) e o aviso diz "foi incluído"', (await prontos(5)) && /1 já está em outra campanha e foi incluído/.test(await resumo()), await resumo());
    await p.uncheck('[data-testid=incluir-em-outra]');
    ok('Desmarcando, volta a ficar de fora (4)', await prontos(4), await resumo());
    await p.screenshot({ path: `${OUT}/etapa131-passo-leads.png`, fullPage: true });

    // ---- 7) Salvamento automático guarda tudo e o rascunho reabre igual
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    await espera(1500);
    const rasc = sql(`select id||'|'||cardinality("pacotesEscolhidos")||'|'||cardinality("leadsEscolhidos")||'|'||"incluirEmOutraCampanha" from "Campanha" where assunto='T131 Mistos' and status='RASCUNHO'`);
    ok('O rascunho guardou 2 pacotes, 2 leads avulsos e a caixa desmarcada', /\|2\|2\|false$/.test(rasc), rasc);
    const idRasc = rasc.split('|')[0];
    await p.goto(`${BASE}/campanhas?aba=nova&editar=${idRasc}`); await espera(1500);
    await p.click('[role=tab]:has-text("Leads")'); await espera(1000);
    ok('Reabrindo o rascunho, pacotes e avulsos continuam marcados', (await p.locator('[data-testid="pacote-camp-T131 A"]').isChecked()) && (await p.locator('[data-testid="pacote-camp-T131 B"]').isChecked()) && !(await p.locator('[data-testid="pacote-camp-T131 C"]').isChecked()) && /^2 escolhido/.test(await p.locator('[data-testid=contagem-leads-escolhidos]').innerText()));
    ok('E a prévia continua com 4 leads prontos', await prontos(4), await resumo());

    // ---- 8) Agenda de verdade: a lista é fixada na hora e leva exatamente os 4 leads certos
    await p.click('[role=tab]:has-text("Prévia|envio")').catch(() => {});
    for (let i = 0; i < 3; i++) { if (await p.locator('[data-testid=higienizacao]').count()) break; await p.click('button:has-text("Avançar")'); await espera(900); }
    await p.locator('[data-testid=higienizacao]').waitFor({ timeout: 10000 });
    ok('O relatório da Camada 10 mostra quem ficou de fora por estar em outra campanha', await ate(async () => /ficaram de fora\): 1/.test(await p.locator('[data-testid=relatorio-lista]').innerText())), (await p.locator('[data-testid=relatorio-lista]').innerText()).replace(/\n/g, ' | ').slice(0, 220));
    ok('O resumo da Prévia|envio diz "2 pacotes … + 2 leads avulsos"', /2 pacotes: T131 A, T131 B \+ 2 leads avulsos/.test((await p.locator('body').innerText()).replace(/\n/g, ' ')));
    await p.check('[data-testid=confirmo-autorizacao]');
    await p.click('button:has-text("Agendar envio")');
    const amanha = new Date(Date.now() + 86400000 + 3 * 3600000).toISOString().slice(0, 10);
    await p.fill('#agendar-em', `${amanha}T10:00`);
    await p.click('button:has-text("Confirmar agendamento")');
    await p.click('button:has-text("Não, no máximo 1 aviso por dia")');
    await p.waitForURL('**/campanhas?aba=em-andamento', { timeout: 15000 });
    const envios = sql(`select coalesce(string_agg(l.codigo, ',' order by l.codigo),'') from "Envio" e join "Lead" l on l.id=e."leadId" join "Campanha" c on c.id=e."campanhaId" where c.assunto='T131 Mistos'`);
    ok('Os envios gravados são A1, A2, B1 e C1 (sem B2 em outra campanha, sem A3 que pediu para sair e sem C2 inativo)', envios === 'T131A1,T131A2,T131B1,T131C1', envios);
    ok('Campanha agendada com 4 leads', sql(`select status||'|'||"totalLeads" from "Campanha" where assunto='T131 Mistos'`) === 'AGENDADA|4');
    // A lista é fixada na hora de agendar: um lead que entra no pacote depois não muda a campanha
    sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","empresaId","codigoUsuario","codigoEmpresa","pacoteId","atualizadoEm") values ('t131-novo','T131NOVO','T131 Lead novo','551190131099','${ANA}','${EMP}','${COD}','${ECOD}','t131-pa',now())`);
    await espera(500);
    ok('Lead que entra no pacote depois não muda a campanha já agendada', sql(`select count(*) from "Envio" e join "Campanha" c on c.id=e."campanhaId" where c.assunto='T131 Mistos'`) === '4');

    // ---- 9) Super Admin tem a mesma tela (paridade)
    const q = await (await b.newContext({ viewport: { width: 1250, height: 1300 } })).newPage();
    await q.goto(BASE + '/login', { waitUntil: 'networkidle' }); await q.fill('#email', 'superadmin@disparopro.com.br'); await q.fill('#senha', 'Super@12345678'); await q.click('button[type=submit]'); await q.waitForURL('**/dashboard');
    await q.goto(BASE + '/campanhas?aba=nova'); await espera(1500);
    await q.click('[role=tab]:has-text("Leads")'); await espera(1000);
    ok('Super Admin vê os pacotes, os leads avulsos e a caixa de outra campanha', (await q.locator('[data-testid=lista-pacotes-campanha]').count()) === 1 && (await q.locator('[data-testid=leads-avulsos]').count()) === 1 && (await q.locator('[data-testid=incluir-em-outra]').count()) === 1);
    sql(`delete from "Campanha" where "usuarioId" in (select id from "Usuario" where email='superadmin@disparopro.com.br') and assunto=''`);
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); if (!tinha) sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
