# Passagem de bastão — FilaPro Leads (07/12/2026, atualizada na v1.172.0)

Para a próxima sessão do Claude (outra conta do dono). Ler antes: `CLAUDE.md`, `docs/decisoes.md`, `docs/modulos/README.md`.

## Estado publicado
- Última versão: **v1.181.0 (decisão #366, Leads com abas Lista e Funil, sem migration; `app/(app)/leads/{ListaLeads,FunilLeads,PainelLead,GavetaAdicionar,tipos}`; teste etapa135)**. Antes: **v1.180.0 (decisão #365, Dashboard modelo 1 "painel de números", sem migration; `lib/dashboard-trabalho.ts` com `periodo`, `components/dashboard/CentralTrabalho.tsx`; FilaAtendimento removido)**. Antes: **v1.179.1 (decisão #364, ajustes à prévia C)**. Antes: **v1.179.0 (decisão #364)** (Dashboard central de trabalho, sem migration; `lib/dashboard-trabalho.ts`). Antes: **v1.178.1 (decisão #363)** (SDR: LID resolvido + logs). Antes: **v1.178.0 (decisão #362)** (lida antes de responder + digitando proporcional; sem migration; botões interativos aguardam o dono). Antes: **v1.177.0 (decisão #361)** (SDR: tela Conversas IA, Assumir/Devolver IA por lead; migration `20261208150000_sdr_ia_pausada` a rodar na VPS). Antes: **v1.176.0 (decisão #360)** (SDR: limite de respostas configurável, padrão 50; migration `20261208100000_sdr_limite_respostas` a rodar na VPS). Antes: **v1.175.0 (decisão #359)** (Conversas IA: escrever não pausa a IA; limite diário 30→50 aguarda confirmação do dono). Antes: **v1.174.1 (decisão #358)** (correção: mensagem vermelha do Avançar some ao corrigir). Antes: **v1.174.0 (decisão #357)** — inserção de leads nas campanhas (pacotes + avulsos juntos, lead em outra campanha fora por padrão; migration `20261207140000_campanha_leads_mistos`, a rodar na VPS). Antes: **v1.173.0 (decisão #356)** — IPs dos WhatsApp: campo Colar dados do fornecedor, teste automático e resultado no popup (pedido avulso do dono; ver `docs/manuais/novidades.md`). Antes dela: v1.172.0 (#355, pacotes de leads). Próxima: **v1.177.0 / decisão #361**. **Aberto:** SDR não respondeu "Investir" (aguarda log da VPS: pm2 logs filapro-worker | grep SDR); script por produto e sugestões da IA (aguarda aprovação do dono).
- Comando do dono na VPS após cada entrega: `bash /opt/filapro/app/deploy/atualizar.sh` (a v1.172.0 traz migration `20261207100000_pacotes_de_leads`, ainda a rodar na VPS).
- Módulo 5 (Leads): A1–A3, M1–M5 e o ajuste "pacote de leads" feitos. Faltam as baixas **B1–B4** (limpeza de `LeadAnuncio` recusado >90 dias, `ImportacaoLeads` concluída >30 dias e `NumeroWhatsapp` >90 dias na rotina diária; limite por token validar formato antes; corpo do webhook; xlsx grande). Aguardam o dono.
- Quadro dos módulos: `docs/modulos/README.md` (Módulo 6 "Em revisão", falta conferir na VPS).

## Pacote de leads (v1.172.0, #355) — o que existe
- Tabela `PacoteLeads` (nome até 60, único por dono sem diferenciar maiúsculas, teto 200). `Lead.pacoteId`; gatilho `lead_garante_pacote` no banco põe o lead no pacote "Leads antigos" do dono se faltar ou se o pacote for de outro usuário.
- Entrada manual só em **Leads → Adicionar leads**, com pacote obrigatório (novo ou existente). `ImportacaoLeads.pacoteId` leva o pacote até o serviço 24/7 (`adicionarLeads` recebe `pacoteId`). Anúncio → pacote "Anúncios"; SDR → "SDR" (`pacoteAutomatico` em `packages/db/src/pacotes.ts`; no worker importar por `@filapro/db/src/pacotes.ts`, não pelo índice).
- Painel "Pacotes de leads" (renomear, excluir vazio), coluna/filtro/CSV por pacote, "Mover para pacote…" em lote (só entre pacotes do mesmo dono).
- Campanhas: painel "Adicionar leads" removido; passo Leads escolhe **pacotes** (`Campanha.pacotesEscolhidos`) **e/ou leads avulsos, juntos** (`leadsEscolhidos`), desde a v1.174.0 (#357); lead com envio pendente em outra campanha ativa fica de fora salvo `Campanha.incluirEmOutraCampanha`. "Todos os ativos", `selecaoTodos` e filtro por status não são mais lidos; campanha já iniciada não muda; iniciar exige pacote ou lead.
- Testes: `etapa129-pacotes-de-leads.e2e.cjs` (24 ok), `apps/worker/tests/importacoes.test.ts` (15 ok), `anuncios` (14), `conversas` (39). `etapa54` foi apagado (testava o painel removido).

## PRÓXIMO PASSO
Inserção de leads nas campanhas **feita na v1.174.0 (#357)**. Decisões minhas que o dono pode trocar: nomes "Anúncios"/"SDR"; mover só entre pacotes do mesmo dono; o aviso "já está em outra campanha" é só informativo (sem confirmação extra ao iniciar). Depois: baixas B1–B4 do Módulo 5.

## Pendências de outros módulos
- **Dono, na VPS:** rodar o `atualizar.sh`; Módulo 6: Nginx `client_max_body_size` ≥ 17 MB, duas campanhas no mesmo número com WhatsApp real, reinício do serviço no meio do envio, retomar após 30% sem WhatsApp. Módulo 3: eventos de cartão recusado no sandbox do Asaas e "Remover chave".
- **Decisões de produto em aberto (Módulo 6):** "Reagendar" campanha agendada; relatório nas campanhas Pausadas; visão do Admin/Super Admin sobre campanhas.
- **Antigas:** Admin responder conversas, itens do dashboard, recuperação de senha em 2 etapas, compra de WhatsApp extra, chave Asaas de produção, testes antigos `etapa84` e `etapa10b` (já falhavam antes).
- **Testes não confirmados nesta máquina:** `etapa7-leads.e2e.cjs` para na importação por planilha (precisa do serviço 24/7); as 2 linhas ajustadas (Admin e Individual com Excluir, #354) ficaram sem rodar. `etapa8a`, `etapa57` e parte da `etapa56` falham por anexo/IA (serviços ausentes). Senha do usuário Individual no banco de teste não bate com a documentada (por isso o `etapa46` usa a Ana). Regressão completa não foi rodada nas v1.171.0 e v1.172.0.

## Como testar local
- Postgres 5433 (se cair): `rm -f /var/tmp/pgfila/data/postmaster.pid; su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/tmp/pgfila/data -o '-p 5433 -k /var/tmp' -l /var/tmp/pgfila/log start"`.
- Migrations: `cd packages/db; (set -a; . ../../apps/web/.env.local; set +a; npx prisma migrate deploy; npx prisma generate)`.
- Web: `cd apps/web; (set -a; . ./.env.local; set +a; CRON_SECRET=segredo-teste MONITOR_TOKEN=token-monitor-teste-1234567890abcdef ASAAS_URL=http://127.0.0.1:4010 VERIFICACAO_WHATSAPP_SIMULADA=1 nohup npx next dev -p 3005 > /var/tmp/web.log 2>&1 &)`.
- E2E: `(set -a; . ./.env.local; set +a; node tests/etapaNNN-*.e2e.cjs)`. Worker: `cd apps/worker; (set -a; . ../web/.env.local; set +a; npx tsx --test tests/disparos.test.ts)`.
- Logins: superadmin@disparopro.com.br / Super@12345678; admin-empresa@empresaexemplo.com.br / Admin@12345678 e ana@empresaexemplo.com.br / User@12345678 (clicar "Módulo Business"); usuario@disparopro.com.br / User@12345678 (individual).

## Rotina de entrega
Testar; subir versão no `package.json`; seção no topo de `docs/manuais/novidades.md`; linha nova em `docs/decisoes.md`; manuais; nome do e2e em `scripts/regressao.sh`; quadro/histórico de `docs/modulos/README.md` e marcar a auditoria ("— **FEITO na vX (#N)**"); `rm -rf undefined`; commit e push em `main` (autorizado pelo dono) com os trailers do Claude; dar o comando da VPS.
