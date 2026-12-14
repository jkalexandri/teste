// Teste da decisão #236: Camada 6 — Variação de Mídia (imagens alternadas, recusa de imagem idêntica, avisos e contagem honesta).
// Requer: site em http://localhost:3005, serviço 24/7 em :4000 e Postgres com seed.
// Uso: node apps/web/tests/etapa66-imagens.e2e.cjs <pasta-prints>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const zlib = require('zlib');
const fs = require('fs');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const OUT = process.argv[2] || '/tmp';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch {} await espera(250); } return false; };
const ANA = sql(`select id from "Usuario" where email='ana@empresaexemplo.com.br'`);
const limpar = () => { sql(`delete from "Campanha" where assunto like 'T66 %'`); sql(`delete from "Arquivo" where nome like 't66-%'`); };

// PNG de cor sólida (cada cor tem conteúdo diferente, então hash diferente)
const crc = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return (b) => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const bloco = (tipo, dados) => { const t = Buffer.from(tipo); const l = Buffer.alloc(4); l.writeUInt32BE(dados.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, dados]))); return Buffer.concat([l, t, dados, c]); };
const png = (r, g, b) => {
  const w = 40, h = 40; const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const linha = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', ihdr), bloco('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: h }, () => linha)))), bloco('IEND', Buffer.alloc(0))]);
};
const PASTA = fs.mkdtempSync('/tmp/t66-');
const arq = (nome, r, g, b) => { const f = `${PASTA}/${nome}`; fs.writeFileSync(f, png(r, g, b)); return f; };
const IMG = { p: arq('t66-principal.png', 220, 40, 40), a: arq('t66-azul.png', 40, 60, 220), b: arq('t66-verde.png', 40, 180, 80), c: arq('t66-amarela.png', 230, 200, 30), d: arq('t66-roxa.png', 150, 60, 200), e: arq('t66-cinza.png', 120, 120, 120), quase: arq('t66-azul-quase.png', 42, 62, 220), igual: arq('t66-azul-copia-com-outro-nome.png', 40, 60, 220) };
fs.writeFileSync(`${PASTA}/t66-doc.pdf`, '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');

(async () => {
  limpar(); sql(`delete from "TentativaLogin"`);
  const tinha = sql(`select count(*) from "WhatsappSessao" where id='${ANA}'`) === '1';
  sql(`insert into "WhatsappSessao"(id,"usuarioId",status,numero,"primeiraConexaoEm","atualizadoEm") values ('${ANA}','${ANA}','CONECTADO','5511999990000', now() - interval '20 days', now()) on conflict (id) do update set status='CONECTADO', "primeiraConexaoEm"=now() - interval '20 days'`);
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1250, height: 1100 } })).newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Business'); await p.fill('#email', 'ana@empresaexemplo.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL('**/dashboard');
    await p.goto(BASE + '/campanhas?aba=nova'); await espera(1000);
    await p.fill('#assunto', 'T66 Imagens'); await p.selectOption('#produto-campanha', '__sem_vinculo');
    await p.fill('#msg', 'Oi {nome}, tudo bem? Aqui é a Ana da Clínica Sorriso. Estamos com uma condição especial de limpeza dental neste mês! Posso te contar os detalhes?');
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    const dbc = (q) => sql(`select ${q} from "Campanha" where assunto='T66 Imagens'`);

    // ===== Anexo principal (passo Mensagem) =====
    await p.setInputFiles('input[aria-label="Escolher arquivo para anexar"]', IMG.p);
    await p.locator('[data-testid=anexo-escolhido]').waitFor({ timeout: 10000 });
    ok('O arquivo guarda a impressão digital (hash SHA-256)', /^[0-9a-f]{64}$/.test(sql(`select hash from "Arquivo" where nome='t66-principal.png' and "usuarioId"='${ANA}' order by "criadoEm" desc limit 1`)));
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    const c6 = p.locator('[data-testid=camada][data-camada="6"]');
    const lista = p.locator('[data-testid=midia-item]');

    // ===== Camada 6 é chave real; com 1 imagem não conta =====
    ok('Camada 6 é uma chave real, vem ligada e não é mais "Em breve"', (await c6.getAttribute('data-estado')) === 'chave' && await c6.locator('> div input[type=checkbox]').first().isChecked() && !(await c6.innerText()).includes('Em breve'));
    ok('O anexo principal (imagem) aparece como a 1ª imagem do rodízio', (await lista.count()) === 1 && (await lista.first().getAttribute('data-principal')) === 'sim');
    ok('Com 1 imagem só, a camada diz que está ligada mas sem o que alternar e não conta', (await p.locator('[data-testid=camada][data-camada="6"] [data-testid=selo-sem-variacao]').count()) === 1);
    const contagem = async () => Number((await p.locator('[data-testid=resumo-camadas]').innerText()).split(' ')[0]);
    const c1 = await contagem();

    // ===== Adiciona imagens extras =====
    await p.setInputFiles('[data-testid=midia-arquivo]', IMG.a); await ate(async () => (await lista.count()) === 2, 10000);
    ok('Adicionar uma 2ª imagem mostra a miniatura e a camada passa a contar', await ate(async () => (await lista.count()) === 2 && (await p.locator('[data-testid=camada][data-camada="6"] [data-testid=selo-sem-variacao]').count()) === 0 && (await contagem()) === c1 + 1), `contagem ${c1} → ${await contagem()}`);
    const imgOk = await lista.nth(1).locator('img').evaluate((i) => i.complete && i.naturalWidth > 0);
    ok('A miniatura carrega de verdade (imagem do servidor)', imgOk);

    // Imagem idêntica com outro nome é recusada
    await p.setInputFiles('[data-testid=midia-arquivo]', IMG.igual);
    const toastIgual = await p.locator('[role=status]:has-text("idêntica")').first().waitFor({ timeout: 8000 }).then(() => true, () => false); // o aviso some em 2 s
    ok('Imagem idêntica (mesmo conteúdo, outro nome) é recusada com aviso: continua com 2 imagens', toastIgual && (await lista.count()) === 2);
    ok('E não cria um 2º arquivo igual no banco', sql(`select count(*) from "Arquivo" where "usuarioId"='${ANA}' and hash=(select hash from "Arquivo" where nome='t66-azul.png' limit 1)`) === '1');
    // Cópia reenviada com o mesmo nome também não duplica
    await p.setInputFiles('[data-testid=midia-arquivo]', IMG.b); await ate(async () => (await lista.count()) === 3, 10000);
    await p.setInputFiles('[data-testid=midia-arquivo]', IMG.c); await ate(async () => (await lista.count()) === 4, 10000);
    await p.setInputFiles('[data-testid=midia-arquivo]', IMG.d); await ate(async () => (await lista.count()) === 5, 10000);
    ok('Chega a 5 imagens (1 principal + 4 extras) e o campo para adicionar trava', (await lista.count()) === 5 && await p.locator('[data-testid=midia-arquivo]').isDisabled() && /4 de 4/.test(await p.locator('[data-testid=midia-contador]').innerText()));
    ok('Selo verde (check) em todas as 5 imagens, que são de cores diferentes', await ate(async () => (await p.locator('[data-testid=selo-imagem][data-selo=ok]').count()) === 5), String(await p.locator('[data-testid=selo-imagem][data-selo=ok]').count()));
    // Troca a última extra por uma quase igual à azul (arquivo diferente, mas visualmente parecido): selo vermelho com o motivo
    await lista.nth(4).locator('[data-testid=midia-remover]').click();
    await p.setInputFiles('[data-testid=midia-arquivo]', IMG.quase); await ate(async () => (await lista.count()) === 5, 10000);
    ok('Imagem parecida demais com outra recebe X vermelho e o motivo', await ate(async () => (await p.locator('[data-testid=selo-imagem][data-selo=parecida]').count()) === 1) && /imagem 2/.test(await p.locator('[data-testid=selo-motivo]').innerText()));
    ok('A imagem original (a primeira do grupo) continua verde e aparece o aviso geral', (await p.locator('[data-testid=selo-imagem][data-selo=ok]').count()) === 4 && (await p.locator('[data-testid=aviso-imagem-parecida]').count()) === 1);
    await p.screenshot({ path: `${OUT}/etapa66-camada6.png`, fullPage: true });
    await lista.nth(4).locator('[data-testid=midia-remover]').click();
    await p.setInputFiles('[data-testid=midia-arquivo]', IMG.d); await ate(async () => (await lista.count()) === 5, 10000);

    // ===== Salva no rascunho e volta igual =====
    await p.locator('[data-testid=indicador-salvamento][data-estado=salvo]:visible').waitFor({ timeout: 8000 });
    ok('As 4 extras ficam gravadas no rascunho, na ordem escolhida', await ate(() => sql(`select cardinality("midiasExtras") from "Campanha" where assunto='T66 Imagens'`) === '4'));
    await p.reload({ waitUntil: 'networkidle' }); await espera(800);
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    ok('Depois de recarregar as 5 imagens continuam lá', (await lista.count()) === 5);

    // ===== Remover =====
    await lista.nth(4).locator('[data-testid=midia-remover]').click(); await espera(500);
    ok('Remover uma extra tira da lista e libera o campo', (await lista.count()) === 4 && !(await p.locator('[data-testid=midia-arquivo]').isDisabled()));
    ok('A principal não tem botão de remover (ela é do passo Mensagem)', (await lista.first().locator('[data-testid=midia-remover]').count()) === 0);

    // ===== Prévia real mostra a imagem =====
    ok('A Prévia real mostra a imagem junto com a mensagem', (await p.locator('[data-testid=previa-real-imagem]').count()) >= 1);

    // ===== Liga e desliga =====
    const antes = await contagem();
    await c6.locator('> div input[type=checkbox]').first().uncheck(); await espera(500);
    ok('Desligar a Camada 6 baixa a contagem e o painel diz que todos recebem o mesmo anexo', (await contagem()) === antes - 1 && (await p.locator('[data-testid=midia-desligada]').count()) === 1);
    ok('A chave desligada é salva', await ate(() => dbc(`"variarMidia"::text`) === 'false'));
    await c6.locator('> div input[type=checkbox]').first().check(); await espera(400);

    // ===== Aviso de poucas imagens: 1 imagem para mais de 500 leads =====
    for (let i = 0; i < 2; i++) await lista.nth(1).locator('[data-testid=midia-remover]').click();
    await espera(400);
    ok('Com 2 imagens e poucos leads não há aviso de poucas imagens', (await p.locator('[data-testid=aviso-poucas-midias]').count()) === 0);
    await lista.nth(1).locator('[data-testid=midia-remover]').click(); await espera(400);
    const leads = Number(sql(`select count(*) from "Lead" where "usuarioId"='${ANA}' and ativo`));
    ok(`Com 1 imagem o aviso só aparece com mais de 500 leads (a Ana tem ${leads})`, (await p.locator('[data-testid=aviso-poucas-midias]').count()) === (leads > 500 ? 1 : 0));

    // ===== Anexo principal que não é imagem: sem rodízio =====
    await p.click('[role=tab]:has-text("Mensagem")'); await espera(500);
    await p.click('button:has-text("Remover")'); await espera(300);
    await p.setInputFiles('input[aria-label="Escolher arquivo para anexar"]', `${PASTA}/t66-doc.pdf`);
    await p.locator('[data-testid=anexo-escolhido]').waitFor({ timeout: 10000 });
    await p.click('[role=tab]:has-text("Antibloqueio")'); await espera(900);
    ok('Com um PDF como anexo, o painel explica que não há o que alternar e não deixa adicionar imagens', (await p.locator('[data-testid=midia-principal-nao-imagem]').count()) === 1 && (await p.locator('[data-testid=midia-arquivo]').count()) === 0);
    await p.screenshot({ path: `${OUT}/etapa66-pdf.png`, fullPage: false });
  } catch (e) { ok('Teste terminou sem erro', false, String(e).slice(0, 300)); }
  finally { limpar(); if (!tinha) sql(`delete from "WhatsappSessao" where id='${ANA}' and creds is null`); await b.close(); fs.rmSync(PASTA, { recursive: true, force: true }); }
  console.log(res.join('\n')); const f = res.filter((x) => x.startsWith('FALHOU')).length;
  console.log(`\nResultado: ${res.length - f} passaram, ${f} falharam`); process.exit(f ? 1 : 0);
})();
