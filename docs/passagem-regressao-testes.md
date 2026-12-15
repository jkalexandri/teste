# Passagem — conserto da regressão de testes (atualizado em 15/12/2026)

> Para quem abrir uma conversa nova: este arquivo resume o que foi descoberto e decidido. **Só os testes (`apps/web/tests/*.e2e.cjs`) e o `docs/modulos/README.md` foram alterados**; nenhuma tela foi mudada. Última publicação antes desta atualização: commit `e303d49` na branch `claude/dashboard-fundo-cor-previa`.
> Regras do projeto continuam valendo (`CLAUDE.md`): corrigir só o item pedido, mostrar o plano antes, perguntar em caso de dúvida de regra, nunca inventar regra. Os hooks do ambiente pedem commit e push ao fim de cada entrega.

## 1. Por que a regressão parecia ter dezenas de falhas
A maior parte **não era bug do produto**. Causas já resolvidas (todas só no banco/ambiente de TESTE):
1. **Empresa Exemplo vencida.** `Empresa.expiraEm` de `teste-empresa-exemplo` tinha vencido em 14/12; o login da Ana e do admin dava "Acesso expirado" e o teste ficava em loop de redirecionamento. Corrigido com `update "Empresa" set "expiraEm" = ... where id='teste-empresa-exemplo'`. Se voltar a vencer, repetir. (Hoje está em 10/01/2027.)
2. **Senha da Ana alterada** por um teste de uma rodada anterior (senha esperada `User@12345678`). Restaurada (script `reset-senhas.ts`, ver §6). Nenhuma rodada limpa mostrou o teste responsável.
3. **`next dev` lento** (páginas levam 10 a 24 s para compilar na 1ª visita). Resolvido rodando contra `next build && next start`.
4. **Container reinicia** entre mensagens (aconteceu várias vezes): o Postgres, o site e o worker caem. Muitos testes falhando de uma vez = ambiente caído (ver §5).
5. **Porta 4010 em uso** (Asaas falso): os testes que dependem dele (etapa96, 19a a 19d) sobem o próprio; deixar um ligado dá `EADDRINUSE`. O `sobe-ambiente.sh` **não** sobe o Asaas.
6. **Porta 4000 em uso** (worker): a etapa6 exige a porta livre; parar o worker antes dela (`pkill -f "src/[i]ndex.ts"`).

## 2. Decisões do dono nesta rodada
1. Importação de planilha: o arquivo é lido **ao ser escolhido**, sem botão de confirmar. *(aplicado)*
2. Sem WhatsApp conectado a importação **entra na fila com aviso** (popup "WhatsApp não conectado", botão OK), e não é bloqueada. *(aplicado)*
3. etapa83 (SDR): **ajustar o teste**, não repor `sdr-bloqueado`/`sdr-dashboard` na tela. *(aplicado)*
4. **Mover as 14 linhas de histórico** de dentro do quadro dos 12 módulos de `docs/modulos/README.md` para "Histórico de ajustes". *(aplicado: ficaram entre v1.173.0 e v1.160.0; o arquivo continua com 173 linhas)*
5. Decisão **#370** é citada em `GavetaAdicionar.tsx` mas **não existe** em `docs/decisoes.md` (a numeração pula da #369 para a #371). Não inventar o texto: **perguntar ao dono o que ela dizia. AINDA SEM RESPOSTA.**
6. Plano da Empresa Exemplo nos testes: o **etapa13 grava um plano** no começo e o **etapa4d devolve o plano** que encontrou ao terminar. Não mexer no seed. *(aplicado: o 13 grava o plano do `pacote` da empresa e devolve o `planoId` original; o 4d guarda e devolve o seu)*
7. etapa19d: o aviso de 3 dias **não exige mais o `tokenRenovacao` vazio** (o e-mail traz o link de desligar a cobrança, que usa esse token). *(aplicado)*

## 3. O que já foi corrigido (todos passam sozinhos contra o build de produção)
| Teste | Resultado | Mudança |
|---|---|---|
| etapa48, 137, 50, 129, 135, 7, 45 (Leads) | todos passam | popup "Adicionar leads", aba (Planilha, Colar, Contatos), arquivo lido na hora, janela larga (1280 px) |
| etapa129 | 26/26 | pacote com leads tem botão de excluir; usuária da equipe é recusada |
| etapa50 | 9/9 | popup de fila sem WhatsApp; descarta a fila antes de conectar |
| etapa53, 55 | 17/17 cada | `#assunto` em vez de `input.first()` |
| etapa57 | 9/9 | contar `Passo N de 4` só visíveis |
| etapa100 | 27 passam, falta 1 | `>> visible=true`; coluna lateral do PC (commit 15dc47f). A que falta é problema REAL de tela (ver §4). |
| **19c** | 28/28 | `escolherPlano` de `tests/_popup-planos.cjs` (popup Planos layout B, #420/#421) |
| **19d** | 30/30 | idem + decisão 7 |
| **8b** | 4/4 | marca os leads no passo Leads ("Marcar todos") antes de iniciar (#357); precisa do worker com o motor LIGADO (ver §5) |
| **10c** | 29/29 | `painelDoPlano` no popup do login; "Selecionar todos" no passo Leads; números marcados como `CONECTADO` no banco (a tela só lista conectados); clica "Continuar" antes de "Gerar PIX" (#319) |
| **13** | 42/42 | decisão 6 |
| **4d** | 18/18 | clica "Gerar PIX" no passo da forma de pagamento (#319) + decisão 6 |
| **3** | 18/18 | item "Pedidos 5" do menu comparado sem o contador |
| **60** | 7/7 | cada arquivo tem conteúdo próprio (desde #236 conteúdo igual reaproveita o arquivo por SHA-256) |
| **63** | 32/32 | total de linhas vem dos leads reais da conta (não depende mais do `L00796`) |
| **12b** | 15/15 | decisão 4 (README dos módulos) |
| **5** | todos passam | menu ganhou "Aparência" (#395) |
| **59** | 23/23 | Camada 10 também "Sempre ativa" (7 no total, #346/#406); resumo "2 de 2" (sem o limite de 4, #406) |
| **64** | 26/26 | título da Parte 1 sem "máximo 4" (#406); a Camada 10 não se desmarca |
| **74** | 38/38 | conta Individual abre o popup "Seus dados" (#299) |
| **49** | 3/3 | Dashboard do Super Admin virou Monitoramento (#325): lê a linha "Leads (total) • hoje" |
| **14** | 16/16 | o 503 da ação de formulário é testado em `/campanhas` (as ações de `/leads` saíram do middleware, a40a4cf) |
| **101** | todos passam (Computador e Celular) | no celular as marcas são `<svg>` (#373): símbolo pelo `data-entrega`, cor pelo `stroke` |
| **83** | 16 passam, 0 falham | decisão 3: usa o texto da contratação e o título "Dashboard SDR" com `sdr-validade` |
| **8a** | 56/56 | rascunhos e campanhas do teste marcam os leads e incluem quem está em outra campanha ativa (#357); "Usado em" lido só na cópia visível |
| **36** | 37/37 | em Usuários Individuais as ações ficam numa 2ª linha (`tr[data-testid=acoes-usuario]`) |
| **38** | 25/25 | **sem alteração**: só estourava o tempo por causa do `next dev` |

Passaram **sem alterar nada** no build de produção: etapa123, 131, 14b, 19b, 21, 37, 40, 44, 66, 71, **8c** (17/17) e login-regras.

## 4. O que falta
**Ainda pendentes (testes):**
- **etapa10 (Conversas):** continua falhando, e a 1ª causa é de TELA (ver abaixo). Já corrigidos no teste: botão "Enviar" na cópia visível e filtros de temperatura/status pelos selects "(lateral)" do PC (essas 2 verificações passam). Depois do "Enviar" ainda há expectativas antigas: "Busca por telefone" (o campo do PC é `Buscar conversa (lista)`; a troca simples do seletor não bastou, não foi validada) e `[data-testid=ia-geral]` não existe mais. Validar cada uma lendo a tela, não adivinhar.
- **etapa39 (script do visitante):** 5 verificações passam; falha ao esperar `[data-testid=salvar-orientacoes-visitante]` (linha 45). O botão `salvar-orientacoesVisitante` (anterior, da linha 44) existe, e `OrientacoesVisitante.tsx` tem o `salvar-orientacoes-visitante`: descobrir em qual tela/aba cada um aparece hoje (suspeita: o salvamento passou a ser feito pelo 1º botão, ou o 2º só aparece em outra aba). Causa ainda não fechada.
- **Testes unitários do worker:** 403 passam e 18 falham, todos em arquivos que usam o banco; não se sabe quais. Rodar `apps/worker` sozinho com o worker real parado e ler as linhas `not ok`.
- **etapa6:** deu `EADDRINUSE` na porta 4000 só porque o worker estava ligado; refazer com o worker parado.
- Já fechados nesta rodada: 8a (56/56), 36 (37/37), 38 (25/25 sem alteração). 71, 131 e 40 também passam em produção.

**Problemas REAIS de tela encontrados (não alterados; precisam de decisão do dono e, no celular, de prévia em imagem — CLAUDE.md):**
1. **Celular (390×844), Conversas IA:** o botão **"Aplicar"** do painel de filtros fica em y≈783–828, **coberto pela barra de baixo** (Início, Leads, **Criar**, Conversas, Mais); o quadrado escuro do "Criar" (54 px) está por cima. Confirmado por `elementFromPoint` e por print (`/var/tmp/prints/100/diag-aplicar.png`). É o que a etapa100 acusa.
2. **PC (1440×900), Conversas IA:** o **ícone do atendente do Suporte** (avatar verde fixo no canto inferior direito) fica **por cima do botão "Enviar"** da caixa de mensagem (x≈1346–1415, y≈842–875), que fica parcialmente inclicável. Confirmado por `elementFromPoint` e por print (`/var/tmp/prints/10/diag-enviar.png`). É o que a etapa10 acusa. (O etapa101 trata o ícone do Suporte como "visível no computador", então a posição do ícone é intencional; o conflito é com o botão.)

**Precisam de resposta do dono:**
- **Decisão #370** (item 5 da §2).
- **Os 2 problemas reais de tela** acima (botão "Aplicar" no celular e botão "Enviar" no PC): decidir com o dono como corrigir.

**Observações para não repetir erros:**
- O `/renovar/<token>` (renovação por link) ainda usa o **cartão antigo** (`PlanosComAbas`, com `[data-parte=botao]`); só o **upgrade logado** (#419) e o **popup Planos do login** usam o layout B (`TelaPlanos`). Não trocar o seletor do `/renovar` por `_popup-planos.cjs`.
- Na tela de campanha só aparecem números **conectados**; sem lead/pacote marcado o passo Leads não deixa avançar (#357). "Marcar todos" marca **pacotes**; `selecionar-todos-leads` marca leads soltos.
- Sobras de dados que os testes deixam: o 4d termina com a Empresa Exemplo no pacote `Básico` e `limiteUsuarios` 3 (a decisão 6 só falava do `planoId`); `planoId` fica vazio. Se algum teste depender de `Padrão`, restaurar também.
- 12b: o documento antigo previa "espera maior pelas imagens"; o teste "Prints das telas carregam" passou em todas as rodadas, então não mexi. Se ficar instável, acrescentar uma espera.
- 8c: depende de `MemoriaNumero` (#417). Passa hoje com 5 linhas na tabela; se falhar depois de outros testes, limpar ou preencher a tabela do telefone.

## 5. Como subir o ambiente de teste (se o container reiniciou)
Postgres de teste na 5433 (dados em `/var/tmp/pgfila/data`), site na 3005, worker na 4000. Script usado (idempotente; salvar como `sobe-ambiente.sh` e rodar com `bash`):

```bash
#!/bin/bash
export VERIFICACAO_WHATSAPP_SIMULADA=1
cd /home/user/teste
pg_isready -h /var/tmp -p 5433 -q || { rm -f /var/tmp/pgfila/data/postmaster.pid; su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/tmp/pgfila/data -o '-p 5433 -k /var/tmp' -l /var/tmp/pgfila/log start" >/dev/null 2>&1; sleep 3; }
curl -s -m 5 -o /dev/null localhost:3005/login || (cd apps/web && set -a && . ./.env.local && set +a && CRON_SECRET=segredo-teste MONITOR_TOKEN=token-monitor-teste-1234567890abcdef ASAAS_URL=http://127.0.0.1:4010 nohup npx next start -p 3005 > /var/tmp/web.log 2>&1 &)
curl -s -m 3 -o /dev/null 127.0.0.1:4000 || (cd apps/worker && set -a && . ./.env && set +a && DISPAROS=desligado PASTA_ARQUIVOS=/var/tmp/filapro-arquivos nohup npx tsx src/index.ts > /tmp/worker-teste.log 2>&1 &)
```

- O site precisa do build: `cd apps/web && set -a && . ./.env.local && set +a && npx next build` (uns 5 min). Se o `.next` sumir, refazer o build antes do `next start`. **Se o código das telas mudar, refazer o build**, senão os testes rodam contra a versão antiga.
- Depois de subir, aguardar uns 20 s e conferir: Postgres aceitando conexões, site respondendo 200 em `/login`, worker respondendo 401 em `127.0.0.1:4000` (401 = vivo).
- Conferir os dados de teste depois de subir: `expiraEm` da `teste-empresa-exemplo` no futuro; login da Ana (`ana@empresaexemplo.com.br` / `User@12345678`, clicar "Módulo Business") e do individual (`usuario@disparopro.com.br` / `User@12345678`) funcionando.
- **8b** precisa do motor de disparos **ligado**: parar o worker (`pkill -f "src/[i]ndex.ts"`), subir sem `DISPAROS=desligado`, rodar o 8b e voltar ao worker com `DISPAROS=desligado` (é o que o `regressao.sh` faz). Os demais testes pedem `DISPAROS=desligado`.
- Rodar um teste: `node apps/web/tests/etapaNN-*.e2e.cjs <pasta-prints>` na raiz do repositório. Rodar **um por vez**: os testes compartilham o mesmo banco. Alguns testes só imprimem o resultado no fim; se o teste estourar o tempo, nada é impresso.
- Regressão completa: `bash scripts/regressao.sh` (~40 min; ele mesmo para e religa o worker nas etapas 6, 8b e 16b).

## 6. Arquivos de apoio da sessão (podem sumir; o essencial está acima)
Pasta `/tmp/claude-0/-home-user-teste/4b7a00cd-e728-527c-bfd0-cfad74b8178c/scratchpad/` (scripts de diagnóstico `diag*.cjs`; prints em `/var/tmp/prints/<etapa>/`): `final.txt` (último resultado por teste na rodada com `next dev`), `r6-final.txt` (47 testes repetidos contra o build de produção), `roda.sh` (repete uma lista de testes e vigia a senha da Ana), `sobe-ambiente.sh`, `reset-senhas.ts`, `ana.hash`, `README.antes.md` (cópia de `docs/modulos/README.md` antes da decisão 4) e scripts de diagnóstico (`diag59.cjs`, `diag49.cjs`, `diag10c.cjs`).
