# Módulo 5 (Leads): levantamento

Feito em **07/12/2026** (v1.167.0), **lendo o código**: ações e telas de Leads (`leads/actions.ts`, `page.tsx`, `ListaLeads.tsx`), regras (`lib/leads.ts`,
`leads-status.ts`, `telefone.ts`, `planilha.ts`, `packages/db/src/leads.ts`), importação com teste de WhatsApp (`worker/src/importacoes.ts`,
`verificador-whatsapp.ts`), Leads de anúncios (tela, ação, rota pública `/api/anuncios/[token]` e `conversas.ts`) e o registro de "pediu para sair" (`disparos.ts`, `conversas.ts`, `sdr-motor.ts`).
**Nada foi alterado.** Os testes do módulo (7, 45, 46, 48, 51, 54, 81, 90, `leads-unit`) não foram rodados nesta etapa: o levantamento é só leitura.
Limite: **não tenho WhatsApp real nem o Google/Meta Ads**. O que depende deles está marcado com ❓.

Regra do projeto: cada item recebe uma prévia, o dono aprova e só então é implementado.

Legenda: ✅ confirmado lendo o código · ❓ depende de WhatsApp real, anúncios reais ou da VPS.

## Gravidade ALTA

### A1 — Lead de anúncio enviado duas vezes recebe duas aberturas da IA (ALTA) ✅ — **FEITO na v1.168.0 (#351)**
A rota `/api/anuncios/[token]` grava **um registro novo a cada chamada**, sem conferir se o mesmo telefone acabou de chegar. Repetição é comum (nova tentativa do Make/Zapier,
formulário enviado duas vezes, Meta reenviando). Cada registro novo vira `primeiraVez` no serviço: o usuário recebe **dois avisos** "Novo lead de anúncio" e a IA
escreve **duas mensagens de abertura** ao mesmo lead, seguidas. Para o WhatsApp isso é cara de spam.

### A2 — "Pediu para sair" só vale para a palavra solta (ALTA) ✅ — **FEITO na v1.168.0 (#351)**
Em campanhas e na IA (`registrarResposta`, `conversas.ts`), só a mensagem exata SAIR, PARAR, STOP, CANCELAR ou REMOVER marca o lead. Quem escreve "não quero mais receber"
ou "pare de me mandar mensagem" **continua na fila da campanha e a IA segue conversando**. O SDR já entende frases (`FRASE_SAIR` em `sdr-motor.ts`); o resto do sistema não.
Risco de denúncia/bloqueio do número e de problema com a LGPD.

### A3 — Teste de WhatsApp em massa, sem teto e sem fila por dono (ALTA) ❓ — **FEITO na v1.169.0 (#352)**
Cada importação aceita até 2.000 números e testa 20 a cada 1,5 s pelo WhatsApp do próprio cliente (cerca de 800 consultas por minuto). Vários pedidos do mesmo dono rodam **ao mesmo tempo**
(`processarPendentes` dispara até 20). O cache de 30 dias só ajuda em números repetidos. Não há limite diário de consultas por número. ❓ Consulta em massa de "tem WhatsApp?" é um sinal conhecido
de bloqueio, mas o limite real só se vê com WhatsApp de verdade.

## Gravidade MÉDIA

### M1 — Qualquer usuário desfaz o "Pediu para sair" mudando o status (MÉDIA) ✅ — **FEITO na v1.169.0 (#352)**
`mudarStatusLead` aceita qualquer status e, ao sair de "Pediu para sair", **apaga a data** do bloqueio de 45 dias. O próprio usuário, ou um clique sem querer, devolve o lead à fila de envio.
(O lead de anúncio que pede contato de novo já desbloqueia por regra, decisão #94.)

### M2 — Importações simultâneas podem passar do limite de leads (MÉDIA) ✅ — **FEITO na v1.170.0 (#353)**
`adicionarLeads` conta as vagas e depois grava, sem trava. Duas importações juntas (ou uma importação e um lead de anúncio) enxergam as mesmas vagas e a conta ultrapassa o limite do plano.

### M3 — CSV é lido só como UTF-8 (MÉDIA) ✅ — **FEITO na v1.170.0 (#353)**
`analisarArquivo` decodifica `.csv` e `.txt` como UTF-8. CSV salvo pelo Excel do Windows costuma ser Windows-1252: nomes com acento (João, Conceição) viram "�". Não há aviso nem alternativa.

### M4 — Só o Super Admin exclui lead; não existe "apagar a pedido do titular" (MÉDIA) ✅ — **FEITO na v1.171.0 (#354)**
Decisão #56: Individual, Admin da Empresa e usuário só **inativam**. Para atender um pedido de exclusão de dados (LGPD) o cliente precisa chamar o Super Admin.

### M5 — Sem exportar leads e sem ações em lote (MÉDIA) ✅ — **FEITO na v1.171.0 (#354)**
Não há exportação (CSV) nem seleção para inativar, mudar status ou excluir vários. Para mudar 300 leads é um por um. Ao exportar, o Super Admin teria de respeitar o cofre (#214).

## Gravidade BAIXA

### B1 — Registros de anúncios e importações nunca são apagados (BAIXA) ✅
Não há limpeza de `LeadAnuncio` (inclusive os recusados: sem recurso, sem telefone, sem WhatsApp), `ImportacaoLeads` nem do cache `NumeroWhatsapp`. Com 60 chamadas por minuto permitidas por endereço, o banco cresce sem fim (e spam no endereço secreto também fica gravado).

### B2 — O limite por endereço de anúncios usa o texto antes de validar o formato (BAIXA) ✅
`dentroDoLimite("anuncio-token:"+token)` roda antes de conferir o padrão do token: textos aleatórios criam chaves na memória. O limite por IP (120/min) segura, mas a chave não precisava existir.

### B3 — Corpo do endereço de anúncios é lido inteiro antes de conferir 100 KB (BAIXA) ❓
`req.text()` carrega tudo e só depois compara com `MAX_CORPO`. O limite real depende do servidor Next e do Nginx.

### B4 — Planilha .xlsx de até 10 MB é lida inteira na memória (BAIXA) ❓
`readSheet` descompacta o arquivo no servidor. Um .xlsx malicioso (compactação extrema) pode consumir memória. Exige conta ativa com permissão de leads.

## O que já está bem (conferido)
- Telefone validado e normalizado (DDD, fixo/celular, internacional), repetidos tratados na lista, na conta e entre usuários da empresa.
- Escopo de leads no servidor por perfil (Usuário só os seus, Admin da empresa, Super Admin separado com cofre), inclusive em editar, inativar e mudar status.
- Teste de WhatsApp antes de cadastrar, com cache de 30 dias, e relatório do que ficou de fora.
- Origem do lead, códigos sem colisão (`reservarCodigos`) e `skipDuplicates` contra cadastro simultâneo do mesmo número.
- Endereço secreto de anúncios com token longo, limite por IP e por endereço, e troca de endereço que invalida o antigo.
- Paridade do Super Admin: tem Leads (com cofre para os dos usuários) e Leads de anúncios; o Admin da Empresa não recebe anúncios direto (usa a roleta, decisão #198).

## Perguntas de produto para você decidir (cada uma com sugestão)
1. **A1:** o mesmo telefone chegando de novo por anúncio. *Sugestão:* se já chegou há **menos de 10 minutos**, o registro é guardado como "Repetido", sem novo aviso e sem nova abertura da IA.
2. **A2:** frases de saída. *Sugestão:* reconhecer as mesmas frases do SDR **só em mensagens curtas** (até 6 palavras, como "não quero mais receber"), para não pegar "não quero agora, me chama amanhã". Marca "Pediu para sair" e tira da fila.
3. **A3:** teto de consultas. *Sugestão:* uma importação por vez por dono (as outras esperam), no máximo **500 números novos por dia** por WhatsApp; o resto fica na fila para o dia seguinte, com aviso na tela.
4. **M1:** desfazer "Pediu para sair". *Sugestão:* só o Admin da Empresa/Individual/Super Admin, com confirmação ("o lead pediu para sair; reativar mesmo assim?") e registro no Log; usuário da equipe não desfaz.
5. **M3:** CSV. *Sugestão:* tentar UTF-8 e, se houver caracteres inválidos, ler como Windows-1252 automaticamente.
6. **M4:** exclusão. *Sugestão:* o Admin da Empresa e o Individual podem **excluir** lead (com confirmação e Log); o usuário da equipe só inativa.
7. **M5:** exportar e lote. *Sugestão:* exportar CSV da lista filtrada (Super Admin só com o cofre aberto) e seleção com "Inativar" e "Mudar status" em lote; excluir em lote fica para depois.
8. **B1:** limpeza. *Sugestão:* apagar `LeadAnuncio` recusado com mais de 90 dias, `ImportacaoLeads` concluída com mais de 30 dias e `NumeroWhatsapp` com mais de 90 dias, na rotina diária.

## Ordem sugerida das prévias
A1 → A2 → M1 → A3 → M2 → M3 → M4 → M5 → baixas (B1 a B4).
