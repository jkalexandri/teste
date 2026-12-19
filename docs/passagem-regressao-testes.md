# Passagem — conserto da regressão de testes (atualizado em 16/12/2026)

> Para quem abrir uma conversa nova: este arquivo resume o que foi descoberto e decidido. Até a etapa39 só os testes (`apps/web/tests/*.e2e.cjs`) e o `docs/modulos/README.md` tinham sido alterados. **Exceção (15/12/2026, aprovada pelo dono, opção A):** commit `78245b9` mexeu em `apps/web/lib/auth/tela.ts` e `apps/web/app/(app)/empresa-ia/page.tsx` (ver §3-B). Branch: `claude/dashboard-fundo-cor-previa`. Publicado: main e VPS em **v1.188.0** (commit `fc1f75e`, ver o quadro abaixo).
> Regras do projeto continuam valendo (`CLAUDE.md`): corrigir só o item pedido, mostrar o plano antes, perguntar em caso de dúvida de regra, nunca inventar regra. Os hooks do ambiente pedem commit e push ao fim de cada entrega.


> **ESTADO EM 19/12/2026, fim da noite (ler primeiro):** branch com a **v1.198.0**: #452 (menu **Atendimento IA**, recepcionista e atendimento por produto; migração nova `20261219120000_atendimento_por_produto`, só acrescenta). Teste novo `etapa144-atendimento-ia` (no `regressao.sh`). Testes antigos ajustados às telas novas (os endereços `/empresa-ia` e `/estilo-conversa` só redirecionam): etapa3 (listas do menu), 9b 34/34, 22 30/30, 39 22/22, 72 9/9 (script na Recepção), 73 10/10, 74 37/37, 75 8/8 (regra nova: a recepção não recebe materiais; no produto só os materiais dele), 77, 81, 95, 99 10/10, 117 (+1 aviso "Lead sem produto": 24 no usuário, 35 no Super Admin). Sem mudança e passando: 5, 7, 8a 56/56, 9a 30/30, 10, 109, 125, 129 26/26, 131 28/28, 132 8/8, 117-trocar-whatsapp 8/8, 6 29/29, 8b 4/4, etapa144 43/43. Pacote de IA 94/94. Worker (suíte completa) 433/434: a única falha (fila-fotos, "só 1 por vez") passa sozinha (8/8); veio de leads deixados por outro teste no banco compartilhado, sem relação com a #452. **Cuidado:** o worker de teste roda com `tsx` sem recarregar: depois de mudar `apps/worker` ou `packages/*`, pare-o pelo PID (o `pkill -f "tsx src/index.ts"` não pega o processo `tsx/dist/cli.mjs src/index.ts`; use `pkill -f "src/[i]ndex.ts"`) e suba de novo.

> **ESTADO EM 19/12/2026, noite, depois do Dashboard (ler primeiro):** main em **v1.197.0**: #451 (todas as telas dos usuários com a largura toda; o limite de 1180 px do `AppShell` saiu). Testes: etapa3 18/18, etapa134 20/20, etapa117 22/22, etapa10b 30/30, etapa114-aparencia 23/23, etapa111 9/9, etapa8a 56/56, etapa5 19/19. **VPS em v1.197.0** (commit `33cc950`). **Diagnóstico: 63 OK, 3 ATENÇÃO, 0 falha.** As atenções eram o contador de reinícios do pm2 (15 no web e 15 no worker, causados pelos `pm2 restart` das várias atualizações do dia; o diagnóstico avisa a partir de 15). O log de erro do worker estava vazio; o do web só tinha "Server Reference ID did not match… Received \"x\"/\"0\"", que são robôs procurando a falha de Server Actions do Next/React do fim de 2025 (o FilaPro usa Next 15.5.29 e React 19.1.10, versões já corrigidas), e um alerta de entrada do Super Admin por IP novo. O dono rodou `pm2 reset all` (contadores zerados, os dois serviços online). **Diagnóstico final: 64 OK, 0 atenção, 0 falha ("Tudo em ordem").** Banco caiu de 41 MB para 32 MB (WhatsappChave de 19 MB para 9 MB); 132 migrações (nenhuma nova).

> **ESTADO EM 19/12/2026, noite:** main em **v1.196.0**: #450 (novo layout do Dashboard dos usuários no PC: largura toda, funil 5 + gráfico 7, e os 4 cartões de baixo lado a lado com 260 px e rolagem por dentro). Testes: etapa134 20/20, etapa118 35/35, etapa49 3/3, etapa111 9/9, etapa3 18/18, etapa114-aparencia 23/23. A VPS ainda estava na v1.194.0 no último diagnóstico (o `atualizar.sh` da v1.195.0 não tinha rodado); a v1.195.0 e a v1.196.0 sobem juntas.

> **ESTADO EM 19/12/2026, fim da tarde:** main em **v1.195.0**: #449 (Dashboard: o cartão Campanhas em andamento fica com a altura do cartão ao lado, rola por dentro e continua com até 3 campanhas). Testes: etapa134 20/20, etapa118 35/35, etapa49 3/3, etapa111 9/9. A VPS está na v1.194.0; falta o dono rodar `atualizar.sh` e o diagnóstico.

> **ESTADO EM 19/12/2026, tarde:** main em **v1.194.0**: #447 (Avisos: Celular (app) embaixo da metade da direita no PC largo e botão "Restaurar configurações", que volta os interruptores ao padrão e grava no Salvar) e #448 (no quadro do menu do PC, a marca branca acompanha o mouse). Testes: etapa117 22/22 (com as verificações novas do Restaurar e da posição do cartão; a contagem do Super Admin agora é pelos `grupo-*`), etapa10b 30/30, etapa12 23/23, etapa24 38/38, etapa3 18/18, etapa84 30/30, etapa12b 15/15. **VPS em v1.194.0** (commit `357f9e5` da main). **Diagnóstico depois da atualização: 64 OK, 0 atenção, 0 falha ("Tudo em ordem"); 132 migrações (nenhuma nova).**

> **ESTADO EM 19/12/2026, manhã:** main em **v1.193.0**: #445 (menu em aba do Super Admin com cantos levemente arredondados) e #446 (menu em grupos no PC para todos os perfis; o menu suspenso com lista comprida saiu). **VPS em v1.193.0** (commit `308c91a` da main). **Diagnóstico depois da atualização: 64 OK, 0 atenção, 0 falha ("Tudo em ordem"); 132 migrações (nenhuma nova).** A atenção da v1.191.0 sumiu. Testes depois da #446: etapa3-layout 18/18, etapa12b-ajuda 15/15, etapa36 37/37, etapa5 19/19, etapa8a 56/56, etapa83 16/16, etapa84 30/30, etapa114-aparencia 23/23, etapa114-ips-custo 30/30, etapa111 9/9. **etapa87:** as verificações de menu passam; o teste para no Simulador porque a IA (api.anthropic.com) está bloqueada na rede do container de teste. Não tem relação com o menu; confirmar na VPS. Funções novas dos testes em `tests/_menu.cjs`: `gruposDaAba`, `itemDoMenu`, `contaBloqueados`, `clicarPrimeiroBloqueado`. `abrirAba` não passa o mouse de novo quando o painel já está aberto. **Cuidado:** se o etapa36 for interrompido no meio, ele deixa a verificação em duas etapas ligada nos usuários de teste e os outros testes param em /verificacao. Para desfazer: `UPDATE "Usuario" SET "doisFatoresAtivo"=false,"doisFatoresSegredo"=NULL,"doisFatoresCodigos"='{}',"doisFatoresUltimoPasso"=NULL WHERE "doisFatoresAtivo";` (só no banco de teste).

> **ESTADO EM 18/12/2026, noite (ler primeiro):** main em **v1.191.0** (decisão #444: PC com cores invertidas, igual ao celular da #443, só no tema claro, nas 9 cores; Clássico, "Azul escuro + branco" e tema escuro sem mudança). Testes: etapa114-aparencia 23/23, etapa3-layout 18/18, etapa111 9/9 (rótulo do topo agora na cor escura da paleta), etapa100 38/38, etapa63 32/32, etapa114-ips-custo 30/30. Falta o dono rodar `atualizar.sh` e o diagnóstico na VPS.

> **ESTADO EM 18/12/2026, 14:52 (ler primeiro):** **VPS em v1.190.0** (commit `f90e046` da main, mesmo commit do branch `claude/dashboard-fundo-cor-previa`). Leva a #442 (Aparência: nova cor "Azul escuro + branco", id `azulbranco`) e a #443 (celular e tablet até 1023 px, tema claro: nas 9 cores, barras e folha "Mais" na cor escura e fundo na cor clara). **Diagnóstico depois da atualização: 64 OK, 0 atenção, 0 falha; 132 migrações (nenhuma nova).** Testes: etapa114-aparencia 23/23 (um item, "Usuário que escolheu Azul mantém o azul", falhou uma vez por tempo e passou em 2 rodadas seguidas), etapa111 9/9, etapa100 38/38, etapa63 32/32. A falha antiga da etapa114-ips-custo (verificação do menu, quebrada pelo menu suspenso #432) foi corrigida no teste: usa `contaNoMenu` de `_menu.cjs`; passou 30/30.

> **ESTADO ANTERIOR (18/12/2026):** **VPS em v1.189.0** (commit `2b94c8d` da main, mesmo commit do branch `claude/dashboard-fundo-cor-previa`). Leva a #440 (WhatsApp por IP: valor para Individual e Empresa na tela IPs, protegido com "Alterar") e a #441 (Avisos em 4 colunas). **Diagnóstico depois da atualização: 64 OK, 0 atenção, 0 falha ("Tudo em ordem"); 132 migrações, a última em 18/12.** v1.189.0 fechada. Pendências na época: cartão Azul escuro + fundo branco da Aparência (feito na v1.190.0) e a falha antiga da etapa114 (verificação do menu, quebrou com o menu suspenso #432). Ver `docs/passagem-avisos-aparencia.md`.
>
> **ESTADO EM 16/12/2026 (ler primeiro):**
> - **VPS em v1.188.0** (commit `fc1f75e` da main, mesmo commit do branch `claude/dashboard-fundo-cor-previa`). Leva as decisões #437 (fila automática dos IPs), #438 (avisos da campanha sem repetir a cada 10 min) e #439 (Painel de Avisos: WhatsApp e Celular por aviso, 10 avisos do usuário, 13 fixos controlados pelo Super Admin, 11 da Plataforma). A revisão antes de publicar corrigiu 4 pontos (ver o fim da linha #439 em `docs/decisoes.md`).
> - **Diagnóstico da VPS depois da atualização: 64 OK, 0 atenção, 0 falha (“Tudo em ordem”).** A 1ª rodada, logo após a atualização, deu 1 atenção passageira (provavelmente a carga do build); a 2ª rodada ficou limpa. v1.188.0 fechada.
> - **Para contar ao dono quando ele perguntar:** pedido, renovação e cobrança do cartão agora avisam também no celular; o "Super Admin chama o cliente" ficou ligado ao aviso "Suporte respondeu" (confirmar com ele); "Lead parado na roleta 2h" e "SDR vencendo" ficaram fora do painel.
> - **Testes:** worker 434/434. Os testes `M3` e `B2` de `sessoes.test.ts` às vezes falham por tempo (são instáveis, não foram mexidos). Telas `etapa117`, `etapa10b` e `etapa12` passam.
> - **Pendências antigas:** decisão #370 (perguntar o texto ao dono), registrar o `78245b9`, telas fora do middleware, etapa142, SQL 0513 da VPS.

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

| **39** | 22/22 | **sem alterar o teste**: era bug real de tela (§3-B). Conferidos depois da correção: etapa22 30/30 e etapa5 sem falhas |

### 3-B. Bug real corrigido: salvar em Empresa | IA mandava para o login (commit 78245b9)
- **Sintoma:** na etapa39, depois de "Salvar" no popup do script, o navegador ia para `/login` (o texto era gravado no banco; a sessão continuava válida).
- **Causa:** as ações de servidor de `/empresa-ia` ficam fora do middleware (decisão #313), então não há o cabeçalho `x-pathname`. O `revalidatePath` redesenha a página na mesma requisição e `protegerTela()` fazia `if (!caminho) redirect("/login")`.
- **Correção (opção A):** `protegerTela(caminhoDaTela?)` usa o caminho FIXO passado pela página quando falta o cabeçalho (não vem do navegador, não dá para forjar). `empresa-ia/page.tsx` chama `protegerTela("/empresa-ia")`. As outras telas não mudaram. Sem cabeçalho e sem caminho, continua indo ao login.
- **Conferido:** `rotaPermitida` recusa usuário sem a permissão `empresa-ia` e aceita com ela. NÃO foi feito o teste completo de ação de servidor com usuário sem permissão (não há a senha dos usuários de teste).
- **Ainda não registrado** em `docs/decisoes.md` (o dono não pediu; número e texto são dele).
- **Possível mesmo defeito, NÃO verificado e NÃO alterado:** `sdr/treinamento`, `leads`, `sdr/leads` e `sdr/acoes/nova` também ficam fora do middleware para ações de servidor (`middleware.ts`, matcher). Se alguma salvar com `revalidatePath`, pode mandar ao login. Só mexer se o dono pedir.

Passaram **sem alterar nada** no build de produção: etapa123, 131, 14b, 19b, 21, 37, 40, 44, 66, 71, **8c** (17/17) e login-regras.

## 4. O que falta
**Ainda pendentes (testes):**
- **etapa10 (Conversas):** continua falhando, e a 1ª causa é de TELA (ver abaixo). Já corrigidos no teste: botão "Enviar" na cópia visível e filtros de temperatura/status pelos selects "(lateral)" do PC (essas 2 verificações passam). Depois do "Enviar" ainda há expectativas antigas: "Busca por telefone" (o campo do PC é `Buscar conversa (lista)`; a troca simples do seletor não bastou, não foi validada) e `[data-testid=ia-geral]` não existe mais. Validar cada uma lendo a tela, não adivinhar.
- ~~etapa39~~: **resolvida** (22/22), ver §3-B.
- **Testes unitários do worker (15/12, banco de teste novo):** as 18 falhas antigas NÃO se repetiram (provável sobra de dados do banco antigo). Na 1ª rodada só falhou `roleta.test.ts` ("quem entra na roleta depois fica no final da fila"): o teste supunha que o banco devolve os participantes sempre na mesma ordem. **Corrigido só no teste (opção A, aprovada pelo dono):** confere a rodada 2, que o lead foi para um dos participantes e que quem recebeu ficou na rodada 2. O código da roleta não mudou. `roleta.test` 10/10 três vezes seguidas.
- **`sessoes.test.ts` "aquecimento por chip" (#141) — corrigido só no teste (aprovado pelo dono):** os números de teste ficavam gravados na `MemoriaNumero` (#417) e na 2ª rodada o chip "novo" já era conhecido. O teste agora apaga, no começo, só os seus 2 números (`5511900001111` e `5511977772222`). Suíte do worker **421/421 em 2 rodadas seguidas**. Observação: em 17 rodadas do `sessoes.test.ts` sozinho, 1 teste falhou uma vez e não se repetiu; não foi possível ver qual (a saída daquela rodada não foi guardada). Se voltar a aparecer, guardar a saída e ler a linha `not ok`.
- ~~etapa6~~: **29/29 sem alterar o teste (15/12).** Precisa de 3 coisas: (1) worker parado (porta 4000 livre); (2) o site rodando com `WORKER_TOKEN=token-local-teste` (o serviço falso do teste só aceita esse valor; só a etapa6 usa) — subir o site com essa variável na frente do `next start` e depois voltar ao normal; (3) a etapa4a ter rodado antes no mesmo banco (é ela que deixa o plano "Padrão" visível e com preço; o seed cria os planos ocultos e sem preço, #111). Sem a (3), falham 3 itens com "Plano indisponível". Na regressão completa a 4a já roda antes. Atenção: o processo do site se chama `next-server`; `pkill -f "next start"` não o para.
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

- **Endereço do banco no `.env`:** use `postgresql://postgres@localhost:5433/filapro?host=/var/tmp` (a porta junto do `localhost`); com `&port=5433` o Prisma tenta a 5432 e não acha o banco.
- O site precisa do build: `cd apps/web && set -a && . ./.env.local && set +a && npx next build` (uns 5 min). Se o `.next` sumir, refazer o build antes do `next start`. **Se o código das telas mudar, refazer o build**, senão os testes rodam contra a versão antiga.
- Depois de subir, aguardar uns 20 s e conferir: Postgres aceitando conexões, site respondendo 200 em `/login`, worker respondendo 401 em `127.0.0.1:4000` (401 = vivo).
- Conferir os dados de teste depois de subir: `expiraEm` da `teste-empresa-exemplo` no futuro; login da Ana (`ana@empresaexemplo.com.br` / `User@12345678`, clicar "Módulo Business") e do individual (`usuario@disparopro.com.br` / `User@12345678`) funcionando.
- **8b** precisa do motor de disparos **ligado**: parar o worker (`pkill -f "src/[i]ndex.ts"`), subir sem `DISPAROS=desligado`, rodar o 8b e voltar ao worker com `DISPAROS=desligado` (é o que o `regressao.sh` faz). Os demais testes pedem `DISPAROS=desligado`.
- Rodar um teste: `node apps/web/tests/etapaNN-*.e2e.cjs <pasta-prints>` na raiz do repositório. Rodar **um por vez**: os testes compartilham o mesmo banco. Alguns testes só imprimem o resultado no fim; se o teste estourar o tempo, nada é impresso.
- Regressão completa: `bash scripts/regressao.sh` (~40 min; ele mesmo para e religa o worker nas etapas 6, 8b e 16b).

## 5-B. Próximo passo combinado (para quem continuar)
1. Subir o ambiente (§5) e conferir Postgres, site (200) e worker (401). **O build atual já inclui a correção 78245b9**; se o container for recriado, refazer `next build`.
2. ~~Testes unitários do worker~~: **feito** (421/421; roleta e aquecimento por chip corrigidos só nos testes, §4). Rodar sempre com o worker real parado.
3. ~~etapa6~~: **feito** (29/29, ver §4).
4. ~~etapa10 / botão "Enviar"~~: **resolvido em 15/12/2026** com a tela nova de Conversas IA no PC (decisão #434), o menu suspenso "MENU" (#432) e os blocos vazados do Dashboard (#433), todos com prévia aprovada pelo dono. Testes ajustados ao layout novo: etapa10, 100, 72, 99, 110 (espera o visor abrir), 12b e os de menu (`abrirMenuSuspenso` em `_menu.cjs`). Resultado em 15/12: etapa10 23/2, etapa100 26/1, etapa72 11/0, etapa99 10/0, etapa110 32/0, etapa12b 15/0, e 0 falhas em 101, 102, 105, 106, 107, 109, 112, 113, 118, 10c, 3, 5, 8a, 36, 134.
   - **Falhas que já existiam (não são da tela nova):** etapa10 (Admin): **resolvido** — o dono escolheu ajustar o teste à decisão #371 (o Admin vê só "Conversas compartilhadas"); etapa10 25/0. etapa100 "Celular: menu ⋮ → Filtros": é o botão "Aplicar" coberto pela barra de baixo (§4, item 1), que espera decisão do dono.
   - **Tablet igual ao celular (#435, 15/12/2026):** abaixo de 1024 px Conversas IA e o "Precisa de você agora" do Dashboard usam o layout de celular. Bateria de Conversas/Dashboard repetida: mesmos resultados (só as falhas antigas acima).
   - **Decisão #436 (15/12/2026):** etapa100 agora passa inteiro (38/0; o "Aplicar" deixou de ficar coberto e o teste foi ajustado ao topo escondido dentro da conversa, #373); etapa111 segue a cor nova da linha "Visão geral" (#8db4ff). Verificação independente em 3 rodadas (código + site, temas claro/escuro, paleta clássica, 320 a 1440 px): sem regressões.
   - **etapa142 "Mudar o número de WhatsApp muda o total" falha (não é da tela):** no banco de teste o plano Individual está com `precoWhatsappExtra` vazio, então o total não muda com 1 ou 3 números. Investigar se o dado se perdeu numa rodada antiga (a etapa10c zera e restaura esse campo) antes de mexer no teste.
   - **Sobra de dados:** a etapa10c deixa 2 números extras (`<id do usuário>-n1` e `-n2`) no usuario@disparopro; isso muda os nomes "WhatsApp 2/3" e derruba a etapa100. Antes da etapa100, apagar: `delete from "WhatsappSessao" where id like 'cmxp0gymg000e7d2ycf54wd4u-n_'` (banco de teste).
5. ~~Nome invisível na conversa do celular~~, ~~"Aplicar" coberto~~, botões Não lidas/Favoritas, selo "Expira" em 320 px e linha "VISÃO GERAL": **resolvidos em 15/12/2026** (decisão #436, prévias aprovadas).
5. Perguntar ao dono: texto da decisão #370; se quer registrar a correção do §3-B em `docs/decisoes.md`; se quer conferir as outras telas fora do middleware.
6. Dados de teste: o "Script do Fale conosco" do Super Admin fica com o texto que a etapa39 deixa no fim (o teste já mexia nesse campo). Dados do banco de teste, não de produção.

## 6. Arquivos de apoio da sessão (podem sumir; o essencial está acima)
Pasta `/tmp/claude-0/-home-user-teste/4b7a00cd-e728-527c-bfd0-cfad74b8178c/scratchpad/` (scripts de diagnóstico `diag*.cjs`; prints em `/var/tmp/prints/<etapa>/`): `final.txt` (último resultado por teste na rodada com `next dev`), `r6-final.txt` (47 testes repetidos contra o build de produção), `roda.sh` (repete uma lista de testes e vigia a senha da Ana), `sobe-ambiente.sh`, `reset-senhas.ts`, `ana.hash`, `README.antes.md` (cópia de `docs/modulos/README.md` antes da decisão 4) e scripts de diagnóstico (`diag59.cjs`, `diag49.cjs`, `diag10c.cjs`).
