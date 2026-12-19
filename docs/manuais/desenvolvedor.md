# Manual do Desenvolvedor — FilaPro Leads

Para quem vai manter ou evoluir o sistema. Antes de mexer no código, leia o `CLAUDE.md` da raiz (regras de trabalho) e
`docs/decisoes.md` (todas as regras de negócio aprovadas pelo dono, numeradas). **Em conflito, vale `decisoes.md`.**

## Regras do projeto

- **Não inventar regra de negócio:** se algo não estiver em `docs/decisoes.md`, pergunte ao dono antes.
- **Tela de login idêntica à prévia** (`docs/login-referencia.md`): qualquer mudança só com autorização registrada.
- Corrigir só o item pedido, código comentado em português, mostrar o plano de arquivos antes de algo grande.
- A cada entrega: testes da etapa + **regressão completa** + print do login.
- Segredos (chaves, senhas, `.env`) **nunca** vão para o GitHub. O repositório é público.

## Visão geral

```
Navegador / app no celular
        │ HTTPS (Caddy)
        ▼
filaproleads.com.br ──► Site (Next.js 15, porta 3000) ──┐
                                                        ├──► PostgreSQL (mesma VPS)
api.filaproleads.com.br ► Serviço 24/7 (Node, porta 4000) ┘
                              │
                              ├── WhatsApp (Baileys, QR Code — sem API oficial da Meta)
                              ├── IA (Anthropic Claude ou provedor compatível)
                              └── Notificações no celular (Web Push)
```

- **Site** (`apps/web`): telas, login, regras de acesso, relatórios, endereço de leads de anúncios. Fala com o serviço 24/7 por HTTP
  com um token (`WORKER_TOKEN`).
- **Serviço 24/7** (`apps/worker`): mantém os WhatsApps conectados, envia as campanhas (fila no banco), recebe as respostas,
  a IA conversa, lê os materiais do Atendimento IA, manda os avisos.
- **Banco** (PostgreSQL + Prisma): uma fonte de verdade para os dois. A fila de envio fica no banco, então reiniciar o serviço não
  perde nem repete envios.

## Tecnologias

TypeScript, Next.js 15 (App Router, Server Actions), React, Tailwind CSS 3.4, PostgreSQL 16, Prisma 6, pnpm (monorepo),
Baileys 7 (WhatsApp), `@anthropic-ai/sdk`, unpdf (PDF), web-push, write-excel-file, marked, Playwright (testes), pm2 e Caddy (servidor).

## Pastas

| Pasta | O que tem |
|---|---|
| `apps/web/app/(app)/` | As telas internas (uma pasta por menu) com `page.tsx` e `actions.ts` (ações do servidor) |
| `apps/web/app/api/` | Rotas HTTP: login, pedidos, renovação, anúncios, relatórios (Excel), logos, push, cron |
| `apps/web/lib/` | Regras do site: `menu.ts` (menu por perfil), `auth/`, `leads.ts`, `campanhas.ts`, `relatorios.ts`, `logs.ts`, `ajuda.ts`… |
| `apps/web/components/` | Componentes (login, app, planos, relatórios, pwa) |
| `apps/web/tests/` | Testes de ponta a ponta (`etapaN-*.e2e.cjs`) e `manual-prints.cjs` |
| `apps/worker/src/` | `sessoes.ts` (WhatsApp), `queda.ts` (reconexão), `disparos.ts` (motor), `conversas.ts` (IA), `avisos.ts`, `push.ts`, `aprender.ts`, `numeros.ts`, `api.ts` |
| `apps/worker/tests/` | Testes do serviço (`*.test.ts`) com WhatsApp falso e IA simulada |
| `packages/db/` | `prisma/schema.prisma`, migrações, `seed.ts`, regras puras compartilhadas (`src/envio.ts`, `src/codigos.ts`) |
| `packages/ia/` | Camada de IA: conectores, preços, custo, gerar mensagens, conversar, ler materiais |
| `scripts/` | `regressao.sh` (regressão completa no ambiente de teste) |
| `deploy/` | Scripts da VPS: `atualizar.sh`, `voltar-versao.sh`, `backup-banco.sh`, `rotinas.sh`, `Caddyfile`, `gerar-segredos.sh` |
| `docs/` | Decisões, especificação, guias de instalação e publicação, manuais e referências |

## Variáveis de ambiente

### Site — `apps/web/.env.production` (na VPS) ou `.env.local` (no computador)

| Variável | Para quê |
|---|---|
| `NEXT_PUBLIC_APP_ENV` | `production` esconde contas e botões de demonstração |
| `NEXT_PUBLIC_SITE_URL` | Endereço público (links nos e-mails) |
| `DATABASE_URL` | Banco PostgreSQL |
| `SUPERADMIN_EMAIL` / `SUPERADMIN_NOME` | Super Admin criado pelo seed |
| `RESEND_API_KEY` / `EMAIL_FROM` | Envio de e-mails |
| `CRON_SECRET` | Protege `/api/cron/renovacao` |
| `WORKER_URL` / `WORKER_TOKEN` | Endereço e token do serviço 24/7 |
| `CHAVE_CRIPTO` | Criptografa as chaves de IA (o mesmo valor do serviço) |
| `VAPID_PUBLIC_KEY` | Notificações no celular (chave pública) |

### Serviço 24/7 — `apps/worker/.env`

| Variável | Para quê |
|---|---|
| `DATABASE_URL` | O mesmo banco do site |
| `WORKER_TOKEN` | O mesmo do site |
| `CHAVE_CRIPTO` | Criptografa as sessões do WhatsApp (trocar obriga a ler o QR Code de novo) |
| `PORTA`, `HOST`, `NIVEL_LOG` | 4000, 127.0.0.1, info |
| `PASTA_ARQUIVOS` | Anexos e materiais (padrão `/opt/filapro/arquivos`) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Notificações no celular |
| `DISPAROS=desligado` | Só em testes: não envia campanhas |

## Banco de dados

- O modelo fica em `packages/db/prisma/schema.prisma`.
- **Mudança no banco:** edite o `schema.prisma` e gere a migração com
  `npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/<data>_<nome>/migration.sql`,
  revise o SQL (dados existentes!) e aplique com `pnpm --filter @filapro/db migrate:deploy`. Depois `npx prisma generate`.
- **Nunca** edite uma migração que já foi para produção: crie outra.
- Códigos legíveis (S/E/EU/L/EL + número) vêm do contador atômico em `src/codigos.ts`.

## Serviço 24/7 — pontos importantes

- **Sessões:** o login de cada WhatsApp fica no banco, criptografado (AES-256-GCM). O número principal tem o id do usuário;
  números extras têm id próprio (`<usuário>-n<k>`).
- **Reconexão:** `queda.ts` decide o que fazer em cada código de queda (515 → reconecta; "pareado" = `creds.me`).
- **Motor de envio** (`disparos.ts`): um "corredor" por usuário, relendo tudo do banco a cada envio; rodízio entre números,
  limites por número e por modo (Conservador/Equilibrado/Rápido), aquecimento, janela, feriados e regras de pular lead.
- **Conversas** (`conversas.ts`): a IA responde 8–15 s após a última mensagem (teto 30 s); resposta pendente no banco (`Lead.responderEm`…) + varredura a cada 5 s, 3 tentativas e texto reserva (decisão #127); responde no endereço de onde o lead escreveu (`Lead.jidWhatsapp`, contato LID — decisão #129); ficha da empresa em cache + resumo + últimas 12 mensagens. **Limite diário** (decisão #272): `FichaEmpresa.limiteIaDia` (10–200, padrão 30) e `retomarPausadasPeloLimite()` (varredura de 60 s) desfaz só a pausa por limite (`ehMotivoLimite`). **Estilo de conversa** (decisão #271): `FichaEmpresa.estiloExemplos/estiloProibidas/estiloTamanho` viram um bloco (`packages/ia/src/estilo.ts`, `blocoEstilo`) depois do script, só nas conversas de leads (nunca no chat do site, suporte ou SDR); `proibidasUsadas` só avisa no teste, não bloqueia.
- **Saldo de disparos** (`packages/db/src/saldo.ts`, decisão #102): conta os `Envio` ENVIADO desde `Empresa.inicioPeriodo`;
  limite = `Empresa.limiteDisparos` + `disparosExtras`. Sem saldo, o motor pausa com o motivo `MOTIVO_SEM_SALDO`; a confirmação do pacote
  em Pedidos chama `retomarSemSaldo`.
- **ESM/CJS:** no serviço, importe módulos puros pelo caminho do arquivo (ex.: `@filapro/db/src/envio.ts`,
  `@filapro/ia/src/conversa.ts`) para evitar erro de exportação.

## IA e custo

- Configuração por tarefa na tela Inteligência Artificial (tabela `ConfigIA`), com a chave única em `tarefa = "_anthropic"`.
- Todo uso é registrado em `UsoIA` com o custo em dólar (cache conta 10% na leitura e 125% na escrita).
- O provedor **simulado** só funciona fora de produção (usado nos testes).

## Online, suporte e mensagens (decisão #102)

- `components/app/Presenca.tsx` (montado no layout interno) manda `POST /api/presenca` a cada 45 s, ao trocar de tela e ao voltar
  para a aba: grava `vistoEm`, `telaAtual` e `aparelho`, e devolve a mensagem pendente (`Comunicado`) e o estado do suporte.
- Online = `vistoEm` nos últimos 2 minutos (`ONLINE_MS` em `lib/suporte.ts`).
- Suporte: `SuporteConversa`/`SuporteMensagem`; rotas `/api/suporte` (cliente), `/api/suporte/<usuário>` e `/chamar` (Super Admin),
  `/api/suporte/arquivo/<id>`. Anexos ficam no serviço 24/7 como `sup-<id>`. O chat (`ChatSuporte.tsx`) busca novidades a cada 3 s.
  Limpeza diária: mensagens com mais de 365 dias.
- Mensagens aos usuários: `Comunicado` + `ComunicadoDestino` (um por destinatário; `lidoEm` ao clicar OK).

## Modo manutenção (decisão #103)

- Tabela `Manutencao` (linha "geral"). `deploy/manutencao.sh ligar|desligar|estado|avisar N`.
- `atualizar.sh`: liga antes do backup, monta o site em `.next-novo` (o site atual continua no ar mostrando a tela de atualização),
  troca as pastas, reinicia, confere e desliga. Em erro, fica ligada (trap). Restaura `next-env.d.ts` depois do build.
- Site: `middleware.ts` (runtime Node.js) recusa com 503 ações e rotas da API de quem não é Super Admin (exceto `/api/manutencao`,
  - SDR com 2 WhatsApps (#318): sessões `sdr-<conta>` e `sdr2-<conta>` (`empresaDaSessaoSdr` no worker); `SdrLead.sessaoId` fixa o número do lead; `MotorSdr.passoConta` dá um passo por número conectado (`passoNumero`), 1º contato pelo número que menos enviou hoje. Saúde por número em `lib/sdr-saude.ts` (usa `classificarSaude` de `lib/metricas.ts`).
  - Ações de servidor de `/empresa-ia` e `/sdr/treinamento` (envio de PDF/imagem) ficam fora do middleware (`matcher` com 2 regras, cabeçalho `next-action`, decisão #313): a cópia do corpo perdia o arquivo ("Escolha um arquivo"). A manutenção é conferida em `atorEmpresaIA`.
  `/api/presenca`, login/sair e `/api/anuncios/`). O layout não renderiza a página do cliente; `Presenca.tsx` mostra `TelaManutencao`.
- Serviço 24/7: `src/manutencao.ts` (cache 5 s) — o motor não envia, as respostas da IA são reagendadas e os leads de anúncios ficam
  `RECEBIDO` até a varredura.
- Caddy: `handle_errors` 502/503/504 mostra `deploy/pagina-manutencao/index.html` nos segundos do reinício.

## Chat para interessados (decisão #104)

- `Interessado` + `InteressadoMensagem`; código do aparelho em cookie httpOnly de 30 dias (`lib/interessados.ts`).
- Rotas públicas: `/api/interessados` (GET/POST) e `/api/interessados/mensagens` (limites em memória por conversa e por IP);
  Super Admin: `/api/interessados/<id>`, `/<id>/ia`, `/arquivo/<id>`.
- IA: `apps/worker/src/interessados.ts` (`responderConversa` com `visitanteSite`, ficha do Super Admin + planos visíveis).
- Compra confirmada (Pedidos ou teste grátis): `ligarInteressadoAoCliente` copia a conversa para o suporte do cliente.
- Limpeza diária: interessados com mais de 180 dias.

## Segurança (decisão #105)

- **VPS:** `deploy/seguranca-vps.sh` (SSH só com chave — recusa se não houver chave —, fail2ban, unattended-upgrades).
- **Cabeçalhos:** `next.config.mjs` (`headers()`): CSP, `X-Frame-Options: DENY`, nosniff, Referrer, Permissions e HSTS em produção.
  Ao incluir algo de outro domínio (script, imagem, fonte), ajuste a CSP.
- **Limites por endereço de internet:** `lib/limite-acesso.ts` (`limitarPorIp`, em memória; a própria máquina não conta fora de produção).
- **Duas etapas:** `lib/auth/dois-fatores.ts` (TOTP RFC 6238, segredo criptografado com `CHAVE_CRIPTO`, códigos de recuperação com hash).
  Sessão com `pendente2fa` não vale em `obterSessao`; a segunda etapa é `/verificacao` + `/api/auth/verificar`.
- **Alertas:** `lib/alertas-seguranca.ts`.
- **Dependências:** `pnpm audit --prod`; correções internas forçadas em `pnpm.overrides` do `package.json` da raiz.

## Gestão financeira (decisão #106)

- Modelos `Lancamento` (valor em centavos; estorno = receita negativa com `estornoDeId`), `CategoriaFinanceira`, `ContaBancaria`,
  `DespesaFixa`; `ConfigVenda.aliquotaImposto` e `avisoFinanceiroEm`.
- `lib/financeiro.ts`: `sincronizarFinanceiro()` (idempotente pela `chaveAuto`: `pedido:<id>`, `fixa:<id>:<AAAA-MM>`, `ia:<AAAA-MM>`) —
  roda ao abrir as telas e na rotina diária (`/api/cron/renovacao`), que também chama `avisarContasVencendo()`.
- `lib/relatorios-financeiros.ts`: os 7 relatórios (tela, impressão e Excel em `/api/financeiro/relatorios/<tipo>`).
- Comprovantes no serviço 24/7 como `fin-<id>` (`/api/financeiro/comprovante/<id>`).

## Status público do login (decisão #109)

- Serviço 24/7: `src/disponibilidade.ts` soma 1 minuto por hora na tabela `Disponibilidade` (35 dias); `/saude` informa `disparos`.
- Site: `lib/status-publico.ts` (cache 30 s) e `GET /api/status` → `{cor, sistema, fila, uptime}` (liberada na manutenção).

## Planos em duas abas (decisão #111)

- `lib/planos.ts`: `abasDoPlano()` (Free/Personalizado nas duas; com `disparosPorPeriodo` → quantidade) e `semPrecoDeVenda()`.
- `components/planos/PopupPlanos.tsx`: `PlanosComAbas` (login, renovação e prévia do Super Admin).
- `app/(app)/planos/actions.ts`: `novoPlano`, `duplicarPlano`, `excluirPlano`, destaque por aba.
- Sugestão de planos: `packages/db/scripts/planos-sugeridos.ts` (`pnpm --filter @filapro/db planos:sugeridos`).

## Asaas (decisões #115 e #117)

- `lib/asaas.ts`: chamadas à API (chave criptografada em `ConfigVenda.asaasChave`), webhook e cobranças (`externalReference` = código do pedido).
- `app/api/asaas/webhook/route.ts`: confere o token (`asaas-access-token`), guarda o aviso em `AvisoAsaas` (o `eventoId` não repete),
  responde 200 e processa com `after()`.
- `lib/asaas-avisos.ts`: `PAYMENT_RECEIVED`/`PAYMENT_CONFIRMED` → `confirmarPedido(id, "Asaas")` + taxa (`chaveAuto` `asaas-taxa:<cobrança>`);
  `PAYMENT_REFUNDED` → estorno (`asaas-estorno:<cobrança>`) + `Empresa.ativa = false`; `PAYMENT_CHARGEBACK_REQUESTED` e pedido cancelado → só aviso.
  Aviso com erro: `reprocessarPendentes()` (a cada aviso novo e na rotina diária), até 5 tentativas.
- Testes com o Asaas de mentira (`tests/asaas-falso.cjs`, `ASAAS_URL=http://127.0.0.1:4010`): `etapa19a`, `etapa19b` e `etapa19c`.

## Módulo SDR (decisões #256 a #265)

- **Motor** (`apps/worker/src/sdr-motor.ts`): ligado com os disparos (`DISPAROS=desligado` o desliga). Ciclo de 15 s, 1 contato por conta, retorno de 48 h sem limite. Usa `packages/ia/src/sdr.ts` (o mesmo do Simulador) e as regras de chip do FilaPro (aquecimento, Equilibrado, janela).
- **Sessão do SDR:** id `sdr-<empresaId>`, `WhatsappSessao.sdr = true`; as mensagens recebidas vão ao gancho `aoReceberSdr`, nunca às Conversas do FilaPro.
- **Treinamento da IA do SDR (v1.134.0, #312):** ficha própria `FichaEmpresa.sdrEmpresaId`; `atorEmpresaIA("sdr")`/referer `/sdr/treinamento`; worker `sdr-treinamento.ts` (`produtosTreinadosSdr`, `temTreinamentoSdr`); `OpcaoSdr.conhecimento` e `travarEstado(..., livre)` em `packages/ia/src/sdr.ts`.
- **Leads frios FilaPro → SDR (v1.133.0, #308):** `packages/db/src/sdr-frio.ts` (`filtroFrio`, `enviarLeadsAoSdr`, importar por caminho `@filapro/db/src/sdr-frio.ts` no worker); `MotorSdr.varrerFrios`; config em `Empresa.sdrFrio*`/`sdrAcaoPadraoId`; histórico em `SdrLead.historicoFilapro`.
- **Transferência SDR → FilaPro (v1.131.0, #306):** `MotorSdr.transferirAoFilapro` marca `SdrLead.TRANSFERIDO`, cria `LeadAnuncio(origem "sdr", sdrLeadId)` e a `Roleta` (#198) entrega; `Atendente.atenderAnuncioAgora` (ramo `doSdr`) copia o histórico e reatribui o lead. `varrerTransferencias` recupera pendentes.
- **Roleta SDR (REMOVIDA na v1.132.0, #307; texto histórico)** (`apps/worker/src/sdr-roleta.ts`): entrega `SdrLead.aguardandoRoleta` a participantes (`Usuario.naRoletaSdr`) com permissão `sdr` e logados.
- **Testes:** `worker/tests/sdr-motor.test.ts`, `sdr-roleta.test.ts`, `packages/ia/tests/sdr.test.ts`; telas `etapa83` a `etapa91`. Envio real só se valida na VPS com chip de teste: `docs/sdr-roteiro-teste-vps.md`.

## Prazo da compra (decisão #319)
- `lib/planos.ts`: `opcoesMeses`, `descontoDoPrazo`, `precoComPrazo`, `diasDoPrazo`, `valorDoPlano`; `Plano.descontosPrazo` (3, 6, 12 meses).
- `criarPedidoPix({ meses })` valida o prazo, calcula o valor e grava `prazoDias` (31/93/186/365; SDR 30 × meses). `assinaturaEsperada` e `custoMensal`/`custoAtual` (upgrade) usam o prazo.
- UI: `components/planos/SeletorPrazo.tsx` em `Checkout`, `CheckoutSdr` e `RenovarCliente`; Super Admin: bloco `DescontoPorPrazo` em `EditorPlanos`. Teste: `etapa113-prazo-meses`.

## Testes

Pré-requisitos locais: Postgres na porta 5433, site em `http://localhost:3005`, serviço 24/7 em `127.0.0.1:4000`.

```bash
# Serviço 24/7 (unidade, banco real, WhatsApp falso)
cd apps/worker && set -a && . ./.env && set +a && npx tsx --test --test-concurrency=1 tests/*.test.ts
# IA
cd packages/ia && npx tsx --test tests/*.test.ts
# Telas (ponta a ponta), uma etapa
node apps/web/tests/etapa10-conversas.e2e.cjs /tmp/prints
```

- A etapa 6 precisa da porta 4000 **livre**; a 8b precisa do serviço com o motor **ligado**.
- `login-regras` troca a senha da conta de demonstração "usuario@…": restaure depois (o roteiro de regressão faz isso).
- Rode a **regressão completa** antes de cada entrega: `bash scripts/regressao.sh`.
- Para continuar o projeto em outra sessão ou outro login do Claude, veja `docs/continuidade.md`.

## Versões e Novidades

1. Atualize `"version"` no `package.json` da raiz (ex.: 1.26.0 → 1.27.0).
2. Escreva o que mudou no topo de `docs/manuais/novidades.md`.
3. A versão aparece sozinha no menu, no login (ambiente de teste), na Ajuda e na impressão dos manuais.
4. Atualize os manuais e rode `node apps/web/tests/manual-prints.cjs` para refazer os prints das telas.

## Publicar e atualizar

- Primeira publicação: `docs/publicacao-vps.md` (passo a passo).
- Atualizar: `bash /opt/filapro/app/deploy/atualizar.sh` — faz backup do banco, baixa a versão nova, aplica as migrações, monta o
  site, reinicia e mostra **"Atualizado para a versão vX.Y.Z"**. O WhatsApp não desconecta.
- Voltar: `bash /opt/filapro/app/deploy/voltar-versao.sh` — volta o código para a versão anterior e, se for preciso,
  restaura o backup feito antes da atualização.

## Mudar de servidor

Tudo o que define o sistema está em 4 lugares: **código** (GitHub), **configuração** (os dois `.env`), **dados** (banco) e
**arquivos** (`/opt/filapro/arquivos`).

No servidor **antigo**:

```bash
bash /opt/filapro/app/deploy/empacotar-servidor.sh
```

Gera `/opt/filapro/mudanca-<data>.tar.gz` com o backup do banco, os dois `.env` e a pasta de arquivos. Copie esse arquivo para o
servidor novo (ex.: `scp`).

No servidor **novo** (Ubuntu): instale Node 22, pnpm, PostgreSQL, Caddy e pm2 (como na Parte 2 de `docs/publicacao-vps.md`), clone o
repositório em `/opt/filapro/app` e rode:

```bash
bash /opt/filapro/app/deploy/restaurar-servidor.sh /caminho/mudanca-<data>.tar.gz
```

Depois aponte o DNS (`@`, `www`, `api`) para o IP novo. Com a mesma `CHAVE_CRIPTO`, os WhatsApps continuam conectados
(sem ler o QR Code de novo).

**Separar partes no futuro:** banco gerenciado (Neon, Supabase) → troque `DATABASE_URL` nos dois `.env`. Site em outra hospedagem →
`WORKER_URL` passa a ser `https://api.filaproleads.com.br` e o serviço 24/7 continua na VPS. Não é preciso mudar o código.

## Segurança — o que não pode quebrar

- Cada usuário vê só os próprios dados; o Admin vê a empresa; o Super Admin vê tudo. As regras ficam no servidor
  (`lib/leads.ts`, `lib/conversas.ts`, `lib/campanhas.ts`, `lib/menu.ts`) — nunca confie só na tela.
- **Toda página nova da área logada começa com `await protegerTela()`** (`lib/auth/tela.ts`, decisão #130), antes de ler
  qualquer dado. A checagem do layout não basta: na navegação interna do Next.js a página é entregue sem refazer o layout.
  O teste `etapa21-acesso-telas` percorre todas as telas com cada perfil e falha se alguma entregar conteúdo proibido.
- **Serviço 24/7 único (decisão #133):** `apps/worker/src/instancia.ts` registra o serviço no ar (`ServicoInstancia`, batimento 20 s,
  limite 60 s). Um 2º processo com o mesmo banco espera e não abre números. Para testar dois serviços, use portas diferentes.
- **Porta por número (decisão #133):** em `sessoes.ts`, conectar/desconectar/reconectar passam pela fila do número (`emFila`),
  o relógio da reconexão fica em `timers` e o nº de série (`geracoes`) descarta avisos de conexões antigas. Não abra socket por fora.
- **Encapsulamento (decisão #132):** cada assunto sensível tem **uma porta única** e um **teste vigia**. Não acesse dados,
  segredos ou o WhatsApp "por fora" da porta do assunto. Portas existentes: `protegerTela()` (telas), `packages/ia` (IA),
  serviço 24/7 (login e envio do WhatsApp). Portas novas entram módulo a módulo, nas revisões (lista na decisão #132).
- Todas as rotas do serviço 24/7 exigem o `WORKER_TOKEN`; ele escuta só em `127.0.0.1`. Pela internet (`api.filaproleads.com.br`)
  o Caddy libera **só `/saude`** (decisão #134): o site usa `WORKER_URL=http://127.0.0.1:4000`.
- O leitor de sites do Atendimento IA bloqueia endereços internos (proteção contra SSRF).
- Senhas com scrypt (sal aleatório por senha), bloqueio de 15 min após 5 erros, sessão em cookie `httpOnly`.
- Dados pessoais seguem a LGPD (Política de Privacidade): conversas 365 dias, logs 90 dias, "Esquecer" apaga materiais.

## Dashboard de monitoramento (decisão #325)
- `lib/monitor-plataforma.ts` (`dadosMonitor`, cache 4 s): reúne serviço 24/7 (`sinalDoServico`), sessões (`WhatsappSessao`), IPs, `AlertaServico` `vps:*` (níveis ok/aviso/critico — sem valores de CPU/RAM), IA (`statusAtendimentoIA`, `UsoIA`), envios por hora, saúde por número (`classificarSaude`), pedidos, lançamentos, contas e Logs. Sem dado = "sem dados"; nada é inventado.
- Componentes em `components/dashboard/`: `MonitorClaro`, `SalaControle` (sempre escura), `AbasMonitor` (links `?visao=`), `monitor-comum`. Página: `app/(app)/dashboard/page.tsx` (só Super Admin). Teste: `etapa118-dashboard-monitor`.

## IPs dos WhatsApp (decisão #320, etapa 1)
- `IpWhatsapp` (schema): senha criptografada (`criptografar`), tipo, vagas, custo, estado do teste. Tela `app/(app)/ips` (Super Admin), regras em `lib/ips.ts` (validação, linhas coladas, teste por HTTP CONNECT).
- `lib/planos.ts`: `ipsDoPlano` (IP inteiro, `Math.ceil`), `custoIpsPorMes`, `custoIpNoPreco` e `valorDoPlano` (preço + prazo + IP). Editor: `CustoDosIps` em `EditorPlanos`.
- `lib/financeiro.ts`: `lancarDespesaIps(mes)` — um lançamento `ip:<id>:<mês>` por IP ativo; ignora IP de empresa cujo plano tem `incluirCustoIp`.
- Teste: `etapa114-ips-custo`.
- **Etapa 2 (decisão #321):** `apps/worker/src/ips.ts` (`GestorIps`): `resolver(id)` devolve `padrao` | `aguardando` | agente do proxy (HttpsProxyAgent); `ativarModo` marca `ipLegado` nas sessões já conectadas no 1º IP (grava `ConfigVenda.ipsAtivadoEm`); `escolher` (Individual: mesmo cliente → IP mais cheio com vaga; Empresa/SDR: IP da empresa → IP vazio); `liberar`, `reavaliarAguardando` (30 s), `migrarUm` (fila `migrarIp`, 1 por intervalo). `GerenciadorSessoes` ganhou opções `resolverIp`/`liberarIp`, `AguardandoIp` (sem vaga: DESCONECTADO + mensagem, sem reagendar) e `reconectarAgora`. Tela: `migrarAosPoucos` em `app/(app)/ips/actions.ts`. Testes: `apps/worker/tests/ips-distribuicao.test.ts` e `etapa115-ips-distribuicao`. 
- **Etapa 3 (decisão #322):** `apps/worker/src/ips-saude.ts` (`testarProxy` CONNECT) e `GestorIps.verificarIps` (a cada 60 s no laço): falha → `quedaEm`; após `ipsEsperaQuedaMin` → `quedaConfirmadaEm`, sessões do IP com `trocaIp=true`, `aoCair` (reconectarAgora → `resolver` devolve `{aguardando: msg}` sem conectar), alerta e Log. `migrarUm` atende primeiro `trocaIp` (ipId zerado, `atribuir` ignora IP em FALHA = nunca volta), depois legados; sem vaga → `aguardandoIp` + `MSG_SEM_IP_TROCA`. `mensagemTroca`/`atualizarMensagens` escrevem a previsão em `erro`. IP que volta: limpa queda e reconecta quem não trocou. Testes: `ips-queda.test.ts`, `etapa116-ips-queda`.
- **Avisos (decisão #324):** `Usuario.avisoConexao`, `silencioAtivo/De/Ate`; `Avisador.avisarConexao` (liga/desliga; ignora silêncio) e `emSilencio` (hora de Brasília, janela pela meia-noite); lead/campanha em silêncio vão para `AvisoPendente` e saem no resumo depois. Tela `app/(app)/avisos/FormAvisos.tsx` (modelo 7, `.interruptor` em globals.css). Testes `avisos-silencio.test.ts`, `etapa117`. Textos de IP curtos.
- **Avisos por WhatsApp (decisão #323):** `GestorIps` recebe `avisar(donoId, texto)` = `Avisador.avisarSempre` (dono + Admin da Empresa com "[Nome]", sempre ligado) e avisa em: 1ª espera por vaga, IP liberado, queda confirmada, troca concluída, troca sem IP livre, IP que voltou.
- **Dashboard e medidas da VPS (decisão #326):** `components/dashboard/{MonitorClaro,SalaControle}.tsx` (decisão #327: desenho da v1.143.0; a Sala usa variáveis `--sc-*` que seguem `[data-theme]`); dados de `lib/monitor-plataforma.ts` (cache 4 s). `deploy/vigia-vps.sh` envia `medidas` {cpu,ram,disco,uptimeS}; `guardarMedidas` (`lib/alerta-vps.ts`) grava em `MedidaVps` (48 h). Teste: `etapa119-cpu-ram-vps`.
- **Operação detalhada (decisão #329):** `lib/monitor-bloco2.ts` (`dadosBloco2`, cache 10 s) + `components/dashboard/SalaBloco2.tsx` (variáveis `--sc-*`, seguem o tema). Só carrega na Sala (`?visao=sala`). Ao vivo: `AtualizarSozinho segundos={3}` no Dashboard do Super Admin e cache de 2 s em `dadosMonitor`. Teste: `etapa120-sala-operacao`.
- **Backups no dashboard (decisão #330):** `processarRelatorio` grava o último nível/valor de cada item do vigia em `VigiaItem` (não cria linhas em `AlertaServico`); `monitor-bloco2.ts` e `monitor-plataforma.ts` leem de lá. Teste: `etapa120-sala-operacao`.
- **Horário dos backups (decisão #331):** o vigia envia `em` (epoch do arquivo de estado) por item; `VigiaItem.quando`; formatação em `quandoCurto` (`monitor-comum.tsx`). Teste: `etapa120-sala-operacao`.
- **Certificado e cópia externa (decisão #332):** pílulas "Cópia externa" e "Certificado" em `monitor-plataforma.ts`; para `certificado`, o `em` do vigia é a data de vencimento (futuro permitido na rota `cron/vps`). Teste: `etapa120-sala-operacao`.
- **Ao vivo (decisão #333):** `AtualizarSozinho segundos={2}`; cache 1 s (`dadosMonitor`) e 5 s (`dadosBloco2`); `deploy/vigia-medidas.sh` (cron 1 min) envia só `medidas` (`itens: []`) e a rota `cron/vps` responde `{acao:"medidas"}`. Teste: `etapa121-medidas-rapidas`.
- **Totais e IA no Monitoramento (decisão #334):** `lib/monitor-totais.ts` (`totaisPlataforma`, cache 5 s) alimenta a faixa `totais-plataforma`; o card `ia-leds` usa `d.ia.pontos` (mantém os testids `ia-status-*`). Só carregam no Monitoramento. Testes: `etapa118`, `etapa23`.
