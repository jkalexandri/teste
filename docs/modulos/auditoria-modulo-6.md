# Módulo 6 (Campanhas e envio): levantamento

Feito em **07/12/2026** (v1.160.0), **lendo o código**: motor de disparos (`apps/worker/src/disparos.ts`), regras de envio
(`packages/db/src/envio.ts`, `saldo.ts`), ações e regras da tela (`campanhas/actions.ts`, `lib/campanhas.ts`, `campanha-numeros.ts`),
telas Campanhas (`page.tsx`, `ListaCampanhas.tsx`), rota de anexo e API do serviço (`worker/src/api.ts`).
**Nada foi alterado.** Os testes (8a, 8b, 8c e `apps/worker/tests/disparos.test.ts`) não foram rodados: o levantamento é só leitura.
Limite: **não tenho WhatsApp real nem a VPS**. O que depende do comportamento real está marcado com ❓.

Regra do projeto: cada item recebe uma prévia, o dono aprova e só então é implementado.

Legenda: ✅ confirmado lendo o código · ❓ depende de VPS, WhatsApp real ou da tela em uso.

## Gravidade ALTA

### A1 — Campanha pausada por "mais de 30% sem WhatsApp" não consegue ser retomada (ALTA) ✅ — **FEITO na v1.161.0 (#344)**
O motor pausa a campanha com a mensagem "…dos números não têm WhatsApp" e, para respeitar a decisão do usuário de retomar, só pausa de novo se
o `motivo` ainda contiver esse texto. Só que `retomarCampanha` (actions.ts) **apaga o `motivo`** ao retomar. Resultado: o usuário clica em Retomar,
sai 1 mensagem e a campanha pausa de novo (a conta continua acima de 30%). Cada retomada envia 1 mensagem e volta a pausar. O teste atual
(`mais de 30% sem WhatsApp pausa a campanha`) só cobre a pausa, não a retomada.

### A2 — Retomar uma campanha agendada que foi pausada começa na hora (ALTA) ✅ — **FEITO na v1.161.0 (#344)**
`pausarCampanha` aceita campanha AGENDADA. `retomarCampanha` põe sempre em EM_ANDAMENTO e ignora `agendadaPara`. Quem agendou para amanhã às 9h,
pausou e retomou hoje às 22h (dentro da janela) começa o disparo na hora, sem querer.

## Gravidade MÉDIA

### M1 — Pausar, retomar e cancelar não conferem o estado na hora de gravar (MÉDIA) ✅ — **FEITO na v1.162.0 (#345)**
As três ações leem a campanha, conferem o status e depois gravam com `update` por `id`, sem repetir a condição (o `iniciarCampanha` faz certo, com
`updateMany` condicionado a RASCUNHO). O motor também conclui com `update` sem condição. Se o motor conclui a campanha no mesmo instante em que o
usuário clica, uma CONCLUÍDA pode virar PAUSADA ou CANCELADA (ou o contrário: uma cancelada virar CONCLUÍDA). Janela pequena, mas o efeito
aparece nas contagens e nos avisos de fim.

### M2 — O ritmo de cada número só existe na memória do serviço (MÉDIA) ✅ — **FEITO na v1.164.0 (#347)**
`estados` e `ultimoNumero` (falhas seguidas, tamanho do bloco, pausa longa a cada 100, descanso de 30 min do número, último intervalo) ficam em
variáveis do processo. Cada atualização da VPS (`atualizar.sh`) ou reinício zera tudo: o número recomeça o bloco, perde a pausa longa e o descanso
após falhas. Com atualizações frequentes, o Antibloqueio fica mais fraco do que a tela promete. ❓ Quantas vezes o serviço reinicia por dia na VPS.

### M3 — O número escolhido que foi removido ou bloqueado vira o principal sem avisar (MÉDIA) ✅ — **FEITO na v1.162.0 (#345)**
`validarSessoes` troca a lista por `[usuarioId]` quando nenhum número escolhido é válido (removido, bloqueado). A campanha sai pelo WhatsApp principal,
que o usuário pode não querer usar para essa campanha (e que pode estar em outra pausa de 30 min).

### M4 — "Eliminar duplicados" (Camada 10) é uma chave sem efeito (MÉDIA) ✅ — **FEITO na v1.163.0 (#346)**
A tela mostra o liga/desliga e grava `eliminarDuplicados`, mas `iniciarCampanha` e `previaLeads` **sempre** removem telefones repetidos (e o banco
também impede repetir). Quem desliga a chave continua sem duplicados. Ou a chave some, ou passa a valer (decisão de produto).

### M5 — O saldo de disparos não é conferido ao iniciar (MÉDIA) ✅ (tela ❓) — **FEITO na v1.163.0 (#346)**
`iniciarCampanha` não compara o saldo (teste grátis ou plano por quantidade) com o total de leads: a campanha começa e só o motor a pausa quando o
saldo acaba. A prévia da aba Leads recebe `restantesTeste`; ❓ conferir se a tela avisa de forma clara "você tem 40 disparos e 500 leads".

### M6 — Concluída mostra "não enviados" sem separar falha de pulado e sem motivo por lead (MÉDIA) ✅ — **FEITO na v1.163.0 (#346)**
Em `page.tsx`, `falhas = FALHOU + PULADO`. O usuário não distingue "não tem WhatsApp", "pediu para sair", "bloqueio 24h", "2 sem resposta" e erro
de envio, e não há lista por lead (o motivo existe em `Envio.motivo`, só não aparece). Para quem precisa entender por que 80 leads não receberam, falta o relatório.

### M7 — Falha de envio vira FALHOU para sempre, sem nova tentativa (MÉDIA) ✅ — **FEITO na v1.166.0 (#349)**
`falha()` marca FALHOU e segue. Não há segunda chance, nem botão "reenviar os que falharam". Reenviar sozinho tem risco de duplicar mensagem; a decisão é de produto.

### M8 — A pausa de 30 min entre campanhas só é conferida ao iniciar (MÉDIA) ❓ — **FEITO na v1.165.0 (#348)**
`iniciarCampanha` filtra os números em pausa de 30 min, mas **agendar**, **retomar** e a ativação da AGENDADA pelo `ciclo()` não conferem. Duas campanhas
do mesmo usuário em andamento são atendidas pela ordem de início (`passo` pega a mais antiga), então a segunda espera sem aviso na tela.
❓ Conferir no teste se a segunda campanha mostra algum motivo na lista e se o número respeita os 30 min nesse caso.

## Gravidade BAIXA

### B1 — Lista de campanhas limitada a 200 por aba, sem busca (BAIXA) ✅ — **FEITO na v1.167.0 (#350)**
`page.tsx` usa `take: 200` sem "Ver mais" e sem busca. Concluídas e Canceladas acumulam; as antigas somem da tela (mesmo caso do B1 do Módulo 3).

### B2 — Cancelar pergunta o motivo com `window.prompt` e Pausar não pede confirmação (BAIXA) ✅ — **FEITO na v1.167.0 (#350)**
Funciona, mas foge do padrão visual do sistema e, em celular, a caixa do navegador é estreita. Um clique em Pausar derruba o ritmo do número.

### B3 — Consultas a mais ao abrir Campanhas (BAIXA) ✅ — **FEITO na v1.167.0 (#350)**
`numerosComEstado` faz 2 consultas por número, é chamada na tela e de novo no `iniciarCampanha`; na aba Em andamento a tela se atualiza a cada 3 s
com `groupBy` de envios. Para poucos usuários não pesa; cresce com o número de contas.

### B4 — Queda do serviço entre o envio e a gravação pode repetir uma mensagem (BAIXA) ❓ — **FEITO na v1.167.0 (#350)**
O envio ao WhatsApp acontece antes do `update` para ENVIADO. Se o serviço cair nesse intervalo, o envio fica PENDENTE e sai de novo ao voltar.
Janela de milissegundos; só se confirma com falha real na VPS.

### B5 — Arquivo de anexo é lido inteiro antes de conferir o tamanho (BAIXA) ❓ — **FEITO na v1.167.0 (#350)**
`/api/campanhas/arquivo` faz `formData()` antes de `salvarAnexo` conferir o limite por tipo. O limite do servidor Next e do proxy da VPS decide quanto
chega à memória; ❓ conferir o `client_max_body_size` do Nginx.

## O que já está bem (conferido)
- Janela, feriados, domingo, limite por dia com aquecimento, limite por hora, ritmo, pausa de bloco, pausa longa e "Quebrado em 2" estão no motor e com testes.
- Trava contra disparo duplicado ao iniciar (`updateMany` condicionado a RASCUNHO) e salvamento automático com aviso de conflito.
- Risco ALTO e confirmação de autorização travam no servidor, não só na tela.
- Plano sem disparos e conta sem acesso pausam ou cancelam no motor.
- Admin da Empresa não acessa Campanhas (decisão #62); Super Admin envia e vê as próprias campanhas (paridade ok).

## Perguntas de produto para você decidir (cada uma com sugestão)
1. **A1:** ao retomar depois da pausa por 30% sem WhatsApp, o que vale? *Sugestão:* a retomada zera a conta; o sistema só volta a pausar se os **próximos 20** processados passarem de 30% de novo.
2. **A2:** retomar uma agendada pausada. *Sugestão:* se a data ainda não passou, volta a AGENDADA para a mesma data; se já passou, começa na hora.
3. **M2:** gravar o ritmo dos números no banco (sobrevive a reinício). *Sugestão:* sim, em colunas da sessão do WhatsApp (precisa de migration).
4. **M3:** número escolhido indisponível. *Sugestão:* recusar iniciar e pedir para escolher outro, em vez de trocar pelo principal.
5. **M4:** "Eliminar duplicados". *Sugestão:* tirar a chave e mostrar "Duplicados sempre removidos" (o banco já impede repetir mesmo).
6. **M5:** saldo menor que os leads. *Sugestão:* só **avisar** na prévia e ao iniciar (a campanha pausa e volta sozinha ao comprar pacote, decisão #102), sem bloquear.
7. **M6:** relatório da campanha concluída. *Sugestão:* contagem por motivo e lista por lead com o motivo, também para o Super Admin.
8. **M7:** reenviar falhas. *Sugestão:* não reenviar sozinho; botão "Reenviar os que falharam" só nas concluídas, com confirmação.
9. **Admin da Empresa e Super Admin:** hoje o Admin não vê campanhas e o Super Admin vê só as próprias. *Sugestão:* manter como está (decisão #62); relatório somente leitura para o Admin fica para depois.

## Ordem sugerida das prévias
A1 → A2 → M1 → M3 → M4 → M5 → M6 → M2 (exige migration) → M7 → M8 (conferir) → baixas B1 a B3.
