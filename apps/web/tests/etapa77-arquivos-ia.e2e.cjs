// Teste da decisão #250: cartão "Arquivos que a IA pode enviar ao lead" dentro do produto (adicionar da lista e novo, descrição obrigatória,
// tipo não aceito, remover, bloqueio de excluir em Arquivos) e "Testar pergunta" mostrando o arquivo.
// Requer: site em :3005, serviço 24/7 em :4000 (IA simulada) e Postgres com seed.
// Uso: node apps/web/tests/etapa77-arquivos-ia.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const EMP = sql(`select "empresaId" from "Usuario" where email='usuario@disparopro.com.br'`);
const USU = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
sql(`insert into "FichaEmpresa"(id,"empresaId",nome,"atualizadoEm") values ('t77ficha','${EMP}','',now()) on conflict ("empresaId") do nothing`);
const FICHA = sql(`select id from "FichaEmpresa" where "empresaId"='${EMP}'`);
const limpar = () => { sql(`delete from "Produto" where nome like 'T77 %'`); sql(`delete from "Arquivo" where nome like 'T77 %'`); };
(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  // IA "simulada" na tarefa conversar (como o etapa73)
  if (sql(`select provedor from "ConfigIA" where tarefa='conversar'`)) sql(`update "ConfigIA" set provedor='simulado', modelo='simulado', chave=null where tarefa='conversar'`);
  else sql(`insert into "ConfigIA"(tarefa,provedor,modelo,"urlBase","precoEntrada","precoSaida","atualizadoEm") values ('conversar','simulado','simulado','',0,0,now())`);
  sql(`insert into "Produto"(id,"fichaId",nome,"atualizadoEm") values ('t77prod','${FICHA}','T77 VM268',now())`);
  sql(`insert into "Arquivo"(id,"usuarioId",nome,tipo,tamanho) values ('t77pdf','${USU}','T77 Book.pdf','application/pdf',2000000),('t77mp3','${USU}','T77 Audio.mp3','audio/mpeg',1000)`);
  fs.writeFileSync('/tmp/T77 Video.mp4', Buffer.alloc(2048, 1));
  fs.writeFileSync('/tmp/T77 Texto.txt', 'x');
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' });
    await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/atendimento-ia/produtos/t77prod?aba=arquivos'); await espera(1000);
    ok('O produto mostra o cartão de arquivos, vazio, com os limites por tipo', (await p.locator('[data-testid=arquivos-produto]').count()) === 1 && (await p.locator('[data-testid=sem-arquivos-produto]').count()) === 1 && /5 MB.*15 MB.*16 MB/.test(await p.locator('[data-testid=arquivos-produto]').innerText()));
    await p.click('[data-testid=arquivo-adicionar]'); await espera(300);
    const opcoes = await p.locator('[data-testid=arquivo-lista] option').allInnerTexts();
    ok('A lista traz o PDF e NÃO traz o áudio', opcoes.some((o) => /T77 Book\.pdf/.test(o)) && !opcoes.some((o) => /T77 Audio/.test(o)));
    await p.selectOption('[data-testid=arquivo-lista]', 't77pdf');
    ok('Sem descrição o botão Adicionar fica desativado', await p.locator('[data-testid=arquivo-salvar]').isDisabled());
    await p.fill('[data-testid=arquivo-descricao]', 'Book completo do VM268 com plantas e valores');
    await p.screenshot({ path: `${OUT}/77-janela-adicionar.png` });
    await p.click('[data-testid=arquivo-salvar]');
    ok('Adicionar da lista grava a ligação com a descrição', await ate(() => sql(`select descricao from "ArquivoProduto" where "produtoId"='t77prod' and "arquivoId"='t77pdf'`) === 'Book completo do VM268 com plantas e valores'));
    await ate(async () => (await p.locator('[data-testid=arquivo-produto-linha]').count()) === 1);
    ok('A lista do produto mostra o arquivo, o tipo e a descrição', /T77 Book\.pdf/.test(await p.locator('[data-testid=arquivo-produto-linha]').innerText()) && /plantas e valores/.test(await p.locator('[data-testid=arquivo-produto-linha]').innerText()));

    // arquivo novo, na hora (vídeo)
    await p.click('[data-testid=arquivo-adicionar]'); await espera(300);
    ok('O arquivo que já está no produto sai da lista de escolha', !(await p.locator('[data-testid=arquivo-lista] option').allInnerTexts()).some((o) => /T77 Book/.test(o)));
    await p.setInputFiles('[data-testid=arquivo-novo]', '/tmp/T77 Video.mp4');
    await p.fill('[data-testid=arquivo-descricao]', 'Vídeo do empreendimento');
    await p.click('[data-testid=arquivo-salvar]');
    ok('Enviar um vídeo novo na hora cria o Arquivo e liga ao produto', await ate(() => sql(`select count(*) from "ArquivoProduto" ap join "Arquivo" a on a.id=ap."arquivoId" where ap."produtoId"='t77prod' and a.nome='T77 Video.mp4' and a.tipo='video/mp4'`) === '1', 15000));

    // tipo não aceito
    await ate(async () => (await p.locator('[data-testid=arquivo-produto-linha]').count()) === 2);
    await p.click('[data-testid=arquivo-adicionar]'); await espera(300);
    await p.setInputFiles('[data-testid=arquivo-novo]', '/tmp/T77 Texto.txt');
    await p.fill('[data-testid=arquivo-descricao]', 'Texto não aceito');
    await p.click('[data-testid=arquivo-salvar]'); await espera(1500);
    ok('Arquivo de tipo não aceito (txt) é recusado', sql(`select count(*) from "ArquivoProduto" where "produtoId"='t77prod'`) === '2');
    await p.click('[role=dialog] button[aria-label=Fechar]').catch(() => {});
    await p.reload({ waitUntil: 'networkidle' }); await espera(500);
    await p.screenshot({ path: `${OUT}/77-cartao-produto.png`, fullPage: true });

    // não deixa excluir em Arquivos enquanto está num produto
    await p.goto(BASE + '/arquivos'); await espera(800);
    p.once('dialog', (d) => d.accept());
    await p.locator('tr:has-text("T77 Video.mp4") button:has-text("Excluir")').click(); await espera(1500);
    ok('Arquivo que está num produto não pode ser excluído em Arquivos', sql(`select count(*) from "Arquivo" where nome='T77 Video.mp4'`) === '1');
    await p.goto(BASE + '/atendimento-ia/produtos/t77prod?aba=arquivos'); await espera(800);

    // remover
    await p.locator('[data-testid=arquivo-produto-linha][data-arquivo="T77 Book.pdf"] [data-testid=arquivo-remover]').click();
    ok('Remover tira o arquivo do produto, mas ele continua em Arquivos', await ate(() => sql(`select count(*) from "ArquivoProduto" where "produtoId"='t77prod' and "arquivoId"='t77pdf'`) === '0') && sql(`select count(*) from "Arquivo" where id='t77pdf'`) === '1');

    // Testar pergunta (IA simulada: não pede arquivo, então não mostra o aviso e não quebra)
    await p.goto(BASE + '/atendimento-ia/testar'); await espera(800);
    await p.fill('[data-testid=conversa-pergunta]', 'Me manda o book?'); await p.click('[data-testid=conversa-testar]');
    ok('Testar pergunta responde normalmente com arquivos cadastrados', await ate(async () => (await p.locator('[data-testid=conversa-resposta]').count()) === 1, 20000));
  } finally {
    await b.close(); limpar();
  }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
