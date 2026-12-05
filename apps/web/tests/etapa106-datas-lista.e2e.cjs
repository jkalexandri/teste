// Datas da lista de Conversas IA no padrão do WhatsApp (v1.130.8): hoje = hora, ontem = "Ontem", antes = dd/mm/aaaa.
// Requer: app em :3005 e Postgres com seed. Uso: node apps/web/tests/etapa106-datas-lista.e2e.cjs
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sql = (q) => execSync(`psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const BASE = 'http://localhost:3005';
const res = []; const ok = (n, c, x = '') => res.push(`${c ? 'PASSOU' : 'FALHOU'} — ${n}${x ? ' (' + x + ')' : ''}`);
const U = sql(`select id from "Usuario" where email='usuario@disparopro.com.br'`);
const limpar = () => sql(`delete from "Lead" where id like 't106-%'`);
const lead = (id, nome, ts) => sql(`insert into "Lead"(id,codigo,nome,telefone,"usuarioId","codigoUsuario","ultimaMensagemEm","atualizadoEm") values ('${id}','${id.toUpperCase()}','${nome}','551191110${id.slice(-2)}00','${U}','U',${ts},now())`);
(async () => {
  limpar();
  lead('t106-01', 'Lead Hoje', `now()`);
  lead('t106-02', 'Lead Ontem', `date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - interval '2 hours'`);
  lead('t106-03', 'Lead Antigo', `now() - interval '3 days'`);
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, timezoneId: 'America/Sao_Paulo' });
    const p = await ctx.newPage();
    await p.goto(BASE + '/login', { waitUntil: 'networkidle' }); await p.click('text=Módulo Individual');
    await p.fill('#email', 'usuario@disparopro.com.br'); await p.fill('#senha', 'User@12345678'); await p.click('button[type=submit]');
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await p.goto(BASE + '/conversas', { waitUntil: 'networkidle' });
    const linha = (nome) => p.locator('button', { hasText: nome }).first().locator('[data-testid=data-lista]');
    const hoje = (await linha('Lead Hoje').innerText()).trim();
    ok('Hoje mostra a hora (HH:MM)', /^\d{2}:\d{2}$/.test(hoje), hoje);
    const ontem = (await linha('Lead Ontem').innerText()).trim();
    ok('Ontem mostra "Ontem"', ontem === 'Ontem', ontem);
    const antigo = (await linha('Lead Antigo').innerText()).trim();
    ok('Mais antigo mostra dia/mês/ano (DD/MM/AAAA)', /^\d{2}\/\d{2}\/\d{4}$/.test(antigo), antigo);
  } catch (e) { ok('Erro inesperado', false, String(e).slice(0, 200)); }
  finally { limpar(); await b.close(); }
  console.log(res.join('\n'));
  process.exit(res.some((r) => r.startsWith('FALHOU')) ? 1 : 0);
})();
