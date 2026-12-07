# Passagem de bastão — FilaPro Leads (07/12/2026)

Para a próxima sessão do Claude (outra conta do dono). Ler antes: `CLAUDE.md`, `docs/decisoes.md`, `docs/modulos/README.md`.

## Estado publicado
- Última versão no `main`: **v1.171.0 (decisão #354)**. Próxima: **v1.172.0 / decisão #355**.
- Comando do dono na VPS após cada entrega: `bash /opt/filapro/app/deploy/atualizar.sh`.
- Módulo 5 (Leads): A1–A3 e M1–M5 feitos. Faltam as baixas **B1–B4** (limpeza de `LeadAnuncio` recusado >90 dias, `ImportacaoLeads` concluída >30 dias e `NumeroWhatsapp` >90 dias na rotina diária; limite por token validar formato antes; corpo do webhook; xlsx grande). Aguardam o dono.
- Quadro dos módulos: `docs/modulos/README.md` (Módulo 6 "Em revisão", falta conferir na VPS).

## AJUSTE EM ANDAMENTO (nada implementado ainda): "pacote de leads"
Regras ditas pelo dono:
1. Todo lead pertence a **um pacote de leads** (um nome dado pelo usuário).
2. Em toda importação o usuário **cria um pacote novo ou vincula a um pacote existente**. Importação sem pacote é proibida.
3. Pacotes podem ser **renomeados**. Leads podem ser **transferidos de um pacote para outro**; leads que estão fora de pacote podem ser **inseridos** em um pacote existente.
4. A **única entrada manual de leads é o menu Leads**.
5. Nas **campanhas**, as opções atuais do passo 2 "Leads" (todos / por status / escolhidos um a um) devem ser **desabilitadas**; lá só se **escolhe pacote ou lead**. **O dono ainda vai passar como deve ser a inserção de leads nas campanhas — NÃO implementar essa parte antes.**

Constatado no código: hoje não existe "pacote de leads" (a palavra só aparece nos planos). O passo 2 da campanha só seleciona leads existentes, não insere lead novo.

Perguntas AINDA SEM RESPOSTA do dono (perguntar antes de implementar; sugestões em itálico):
- O que exatamente desligar nas campanhas (as 3 seleções atuais?) e o que a campanha escolhe enquanto não houver instrução nova. *Sugestão: um ou mais pacotes inteiros ou leads avulsos por busca.*
- Campanhas em andamento/concluídas não mudam; rascunhos e agendadas avisam para escolher o pacote antes de iniciar. *(proposto, sem resposta)*
- Entradas que contam como importação: um por vez, colar lista, planilha, contatos .vcf. Lead de anúncio entra em pacote automático **"Anúncios"** (um por conta). *(proposto)*
- Leads já existentes: migração cria pacote **"Leads antigos"** por dono. *(proposto)*
- Dono do pacote = dono dos leads; Admin da Empresa vê e move pacotes de qualquer usuário da empresa; Super Admin segue o cofre (#214) e tem paridade. *(proposto)*
- Telefone repetido na conta fica onde já está (não é movido sozinho). *(proposto)*
- Nome do pacote até 60 caracteres, único por dono; só pacote vazio pode ser excluído; teto técnico (ex.: 200 por dono). *(proposto)*
- Tela Leads: seletor "Criar novo / Usar existente" nos formulários, coluna e filtro por pacote, painel "Pacotes" (renomear, contagem, excluir vazio), "Mover para pacote…" na seleção em lote (barra já existe em `ListaLeads.tsx`), coluna "Pacote" no CSV. *(proposto)*

Plano de arquivos proposto (mostrar ao dono antes de criar): `packages/db/prisma/schema.prisma` + migration (`PacoteLeads`, `Lead.pacoteId` obrigatório, preenchendo "Leads antigos"); `packages/db/src/leads.ts` (`adicionarLeads` exige `pacoteId`); `apps/worker/src/importacoes.ts` + `ImportacaoLeads` (guardar o pacote); `apps/web/app/(app)/leads/*`; `api/anuncios/[token]/route.ts` e `sdr/acoes/transferencia.ts` (pacote automático); teste e2e novo (`etapa129-...`), manuais, novidades, decisão #355, `scripts/regressao.sh`.

## Pendências de outros módulos
- **Dono, na VPS:** rodar o `atualizar.sh`; Módulo 6: Nginx `client_max_body_size` ≥ 17 MB, duas campanhas no mesmo número com WhatsApp real, reinício do serviço no meio do envio, retomar após 30% sem WhatsApp. Módulo 3: eventos de cartão recusado no sandbox do Asaas e "Remover chave".
- **Decisões de produto em aberto (Módulo 6):** "Reagendar" campanha agendada; relatório nas campanhas Pausadas; visão do Admin/Super Admin sobre campanhas.
- **Antigas:** Admin responder conversas, itens do dashboard, recuperação de senha em 2 etapas, compra de WhatsApp extra, chave Asaas de produção, testes antigos `etapa84` e `etapa10b` (já falhavam antes).
- **Testes não confirmados nesta máquina:** `etapa7-leads.e2e.cjs` para na importação por planilha (precisa do serviço 24/7); as 2 linhas ajustadas (Admin e Individual com Excluir, #354) ficaram sem rodar. Regressão completa não foi rodada na v1.171.0.

## Como testar local
- Postgres 5433 (se cair): `rm -f /var/tmp/pgfila/data/postmaster.pid; su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/tmp/pgfila/data -o '-p 5433 -k /var/tmp' -l /var/tmp/pgfila/log start"`.
- Migrations: `cd packages/db; (set -a; . ../../apps/web/.env.local; set +a; npx prisma migrate deploy; npx prisma generate)`.
- Web: `cd apps/web; (set -a; . ./.env.local; set +a; CRON_SECRET=segredo-teste MONITOR_TOKEN=token-monitor-teste-1234567890abcdef ASAAS_URL=http://127.0.0.1:4010 VERIFICACAO_WHATSAPP_SIMULADA=1 nohup npx next dev -p 3005 > /var/tmp/web.log 2>&1 &)`.
- E2E: `(set -a; . ./.env.local; set +a; node tests/etapaNNN-*.e2e.cjs)`. Worker: `cd apps/worker; (set -a; . ../web/.env.local; set +a; npx tsx --test tests/disparos.test.ts)`.
- Logins: superadmin@disparopro.com.br / Super@12345678; admin-empresa@empresaexemplo.com.br / Admin@12345678 e ana@empresaexemplo.com.br / User@12345678 (clicar "Módulo Business"); usuario@disparopro.com.br / User@12345678 (individual).

## Rotina de entrega
Testar; subir versão no `package.json`; seção no topo de `docs/manuais/novidades.md`; linha nova em `docs/decisoes.md`; manuais; nome do e2e em `scripts/regressao.sh`; quadro/histórico de `docs/modulos/README.md` e marcar a auditoria ("— **FEITO na vX (#N)**"); `rm -rf undefined`; commit e push em `main` (autorizado pelo dono) com os trailers do Claude; dar o comando da VPS.
