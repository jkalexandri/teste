// Nova campanha no celular (decisão #402): pergunta por passo, rodapé com 1 ação principal, mais opções fechadas.
const { chromium, devices } = require('playwright');
let falhas = 0;
const ok = (n, c) => { console.log((c ? 'PASSOU' : 'FALHOU') + ' — ' + n); if (!c) falhas++; };
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ ...devices['Pixel 7'] }); const p = await c.newPage();
  await p.goto('http://localhost:3005/login'); await p.fill('input[type=email]', 'usuario@disparopro.com.br'); await p.fill('input[type=password]', 'User@12345678'); await p.click('button[type=submit]'); await p.waitForURL(/dashboard/, { timeout: 90000 });
  await p.goto('http://localhost:3005/campanhas?aba=nova', { waitUntil: 'networkidle' });
  ok('Passo 1: pergunta no topo', /O que você vai enviar\?/.test(await p.locator('[data-testid=titulo-passo-cel]').innerText()));
  ok('Passo 1: "Passo 1 de 4"', /Passo 1 de 4/.test(await p.locator('[data-testid=progresso-passos]').innerText()));
  ok('Passo 1: anexo escondido em Mais opções', !(await p.locator('#anexo-campanha').evaluate((e) => !!e.closest('.max-lg\\:hidden') && getComputedStyle(e.closest('.max-lg\\:hidden')).display !== 'none')));
  await p.click('[data-testid=mais-opcoes-cel]'); await p.waitForTimeout(200);
  ok('Mais opções abre o anexo', await p.locator('label[for=anexo-campanha]').isVisible());
  const av = await p.locator('[data-testid=avancar-passo]').boundingBox(); ok('Avançar com 48 px ou mais', av.height >= 48);
  await p.fill('#assunto', 'Teste celular'); await p.selectOption('[data-testid=produto-campanha]', { index: 1 }); await p.fill('#msg', 'Oi {nome}, tudo bem? Mensagem de teste.');
  await p.click('[data-testid=avancar-passo]'); await p.waitForTimeout(800);
  ok('Passo 2: pergunta no topo', /Quem vai receber\?/.test(await p.locator('[data-testid=titulo-passo-cel]').innerText()));
  ok('Passo 2: leads avulsos escondidos', !(await p.locator('[data-testid=leads-avulsos]').isVisible()));
  await p.click('[data-testid=avulsos-cel]'); ok('Passo 2: avulsos abrem', await p.locator('[data-testid=leads-avulsos]').isVisible());
  await p.click('[data-testid=avulsos-cel]');
  const pk = p.locator('[data-testid^=pacote-camp-]'); if (await pk.count() > 1) await pk.nth(1).check();
  await p.waitForTimeout(1500); await p.click('[data-testid=avancar-passo]'); await p.waitForTimeout(1200);
  ok('Passo 3: pergunta no topo', /Como enviar com segurança\?/.test(await p.locator('[data-testid=titulo-passo-cel]').innerText()));
  ok('Passo 3: ritmo em linhas simples', (await p.locator('[data-testid^=ritmo-cel-]').count()) === 3);
  await p.click('[data-testid=ritmo-cel-EQUILIBRADO]'); ok('Passo 3: escolher o ritmo funciona', (await p.locator('[data-testid=ritmo-cel-EQUILIBRADO]').getAttribute('aria-checked')) === 'true');
  await p.click('[data-testid=ritmo-cel-CONSERVADOR]');
  ok('Passo 3: camadas escondidas em Proteções avançadas', !(await p.locator('[data-testid=camada]').first().isVisible()));
  await p.click('[data-testid=avancadas-cel]'); ok('Passo 3: Proteções avançadas abre as camadas', await p.locator('[data-testid=camada]').first().isVisible());
  // Regra "Texto nunca estoura" (decisão #407): nada das proteções avançadas passa da largura da tela
  ok('Proteções avançadas: chips e campo de arquivo cabem na tela', await p.evaluate(() => [...document.querySelectorAll('[data-testid=chip-estrutura],[data-testid=midia-arquivo]')].every((e) => e.getBoundingClientRect().right <= window.innerWidth + 1)));
  await p.click('[data-testid=avancadas-cel]');
  await p.click('[data-testid=avancar-passo]'); await p.waitForTimeout(1500);
  ok('Passo 4: pergunta no topo', /Tudo certo\?/.test(await p.locator('[data-testid=titulo-passo-cel]').innerText()));
  const cx = await p.locator('[data-testid=caixa-previa]').boundingBox(); ok('Passo 4: caixa da mensagem grande (360 px ou mais)', cx.height >= 360);
  ok('Passo 4: resumo de 3 linhas', await p.locator('[data-testid=resumo-cel]').isVisible());
  ok('Passo 4: Iniciar envio fixo com 48 px ou mais', (await p.locator('[data-testid=iniciar-cel]').boundingBox()).height >= 48);
  ok('Passo 4: Iniciar desligado sem a autorização', await p.locator('[data-testid=iniciar-cel]').isDisabled());
  ok('Sem rolagem lateral', await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  // limpa o rascunho criado pelo salvamento automático
  require('child_process').execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -qc "delete from \\"Campanha\\" where assunto='Teste celular'"`);
  await b.close(); process.exit(falhas ? 1 : 0);
})();
