// Teste da decisão #244: "Testar uma pergunta de lead" no Empresa | IA, mostrando as fontes (script, ficha e materiais completos).
// Requer: site em http://localhost:3005, serviço 24/7 em :4000 (IA simulada) e Postgres com seed.
// Uso: node apps/web/tests/etapa73-testar-conversa.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const EMP = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
sql(`insert into "FichaEmpresa"(id,"empresaId",nome,"atualizadoEm") values ('t73ficha','${EMP}','',now()) on conflict ("empresaId") do nothing`); // a ficha nasce ao abrir o Empresa | IA
const FICHA = sql(`select id from "FichaEmpresa" where "empresaId"='${EMP}'`);
const limpar = () => { sql(`delete from "MaterialIA" where origem like 'T73 %'`); };
const um = (id, tipo, origem, status, conteudo, erro) => sql(`insert into "MaterialIA"(id,"fichaId",tipo,origem,status,conteudo,resumo,erro,paginas) values ('${id}','${FICHA}','${tipo}','${origem}','${status}','${conteudo}','',${erro ? `'${erro}'` : 'null'},1)`);
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const configIA = sql(`select provedor||'|'||modelo from "ConfigIA" where tarefa='conversar'`);
  if (configIA) sql(`update "ConfigIA" set provedor='simulado', modelo='simulado', chave=null where tarefa='conversar'`);
  else sql(`insert into "ConfigIA"(tarefa,provedor,modelo,"urlBase","precoEntrada","precoSaida","atualizadoEm") values ('conversar','simulado','simulado','',0,0,now())`);
  const scriptAntes = sql(`select "scriptAtendimento" from "FichaEmpresa" where id='${FICHA}'`);
  sql(`update "FichaEmpresa" set "scriptAtendimento"='' where id='${FICHA}'`);
  sql(`insert into "MaterialIA"(id,"fichaId",tipo,origem,status,conteudo,resumo,paginas) values ('t73m1','${FICHA}','TEXTO','T73 texto colado','PRONTO','R2V significa Ready to Value. O imóvel pode ser usado no Airbnb.','Resumo curto',1)`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1000 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/empresa-ia'); await espera(1200);
    const card = p.locator('[data-testid=teste-conversa-ia]');
    ok('Quem edita a ficha vê o cartão "Testar uma pergunta de lead"', (await card.count()) === 1);
    ok('O cartão avisa que o Script de Atendimento ainda não foi escrito', /ainda não escreveu o Script de Atendimento/.test(await card.innerText()));
    ok('A explicação da Ficha da IA diz que o texto completo dos materiais também vai para a IA', /texto completo dos materiais/.test(await p.locator('body').innerText()));
    ok('Testar fica desativado sem pergunta', await p.locator('[data-testid=conversa-testar]').isDisabled());
    await p.fill('[data-testid=conversa-pergunta]', 'Posso usar o imóvel no Airbnb? O que é R2V?');
    await p.click('[data-testid=conversa-testar]');
    await p.locator('[data-testid=conversa-resultado]').waitFor({ timeout: 20000 });
    ok('A IA responde ao teste', (await p.locator('[data-testid=conversa-resposta]').innerText()).trim().length > 0);
    const fontes = await p.locator('[data-testid=conversa-resultado]').innerText();
    ok('Mostra as fontes: sem script, com a ficha e o material usado', /Script de Atendimento não/.test(fontes) && /1 material/.test(fontes) && /T73 texto colado — lido inteiro/.test(fontes), fontes.replace(/\n/g, ' | ').slice(0, 220));
    await p.screenshot({ path: `${OUT}/etapa73-teste.png`, fullPage: true });
    sql(`update "FichaEmpresa" set "scriptAtendimento"='Abra perguntando o nome.' where id='${FICHA}'`);
    await p.reload({ waitUntil: 'networkidle' }); await espera(800);
    ok('Com script salvo o aviso some', !/ainda não escreveu o Script/.test(await p.locator('[data-testid=teste-conversa-ia]').innerText()));
    await p.fill('[data-testid=conversa-pergunta]', 'Qual o prazo?'); await p.click('[data-testid=conversa-testar]');
    await p.locator('[data-testid=conversa-resultado]').waitFor({ timeout: 20000 });
    // Texto com a leitura em ERRO continua valendo; PDF com erro fica de fora e o teste explica o motivo
    um('t73m2', 'TEXTO', 'T73 texto com erro de resumo', 'ERRO', 'Prazo do 268 VM: novembro de 2029.', 'A IA não respondeu');
    um('t73m3', 'PDF', 'T73 book.pdf', 'ERRO', '', 'Este PDF não tem texto');
    await p.fill('[data-testid=conversa-pergunta]', 'E o 268 VM?'); await p.click('[data-testid=conversa-testar]'); await espera(300);
    await p.locator('[data-testid=conversa-ignorados]').waitFor({ timeout: 20000 });
    const ign = await p.locator('[data-testid=conversa-ignorados]').innerText();
    ok('O texto com resumo em erro continua sendo usado (lido inteiro)', /T73 texto com erro de resumo — lido inteiro/.test(await p.locator('[data-testid=conversa-materiais]').innerText()));
    ok('O PDF com erro aparece em "Materiais que a IA NÃO está usando", com o motivo', /T73 book\.pdf/.test(ign) && /Este PDF não tem texto/.test(ign) && /Ler de novo/.test(ign), ign.replace(/\n/g, ' | ').slice(0, 200));
    ok('Com script salvo as fontes dizem "Script de Atendimento sim"', /Script de Atendimento sim/.test(await p.locator('[data-testid=conversa-resultado]').innerText()));
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); sql(`update "FichaEmpresa" set "scriptAtendimento"='${scriptAntes.replace(/'/g, "''")}' where id='${FICHA}'`); await b.close(); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
