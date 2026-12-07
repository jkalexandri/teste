# Módulo 3 (Planos, venda e pagamento): levantamento

Feito em **03/12/2026** (v1.91.5), **lendo o código** (`lib/asaas.ts`, `confirmar-pedido.ts`, `asaas-avisos.ts`, `pedidos.ts`, `renovacao.ts`,
`upgrade.ts`, `assinatura.ts`, `planos.ts`, `financeiro.ts`, `whatsapp-extra.ts`, `pix.ts`; rotas `/api/asaas/webhook`, `/api/pedidos`,
`/api/renovacao`, `/api/upgrade`, `/api/cron/renovacao`, `/api/planos`, `/api/pagamento/formas`; telas Pagamento, Pedidos e Planos).
**Nada foi alterado.** Os testes (etapas 4a–4d, 16–20, 40–41) não foram rodados nesta etapa: o levantamento é só leitura.
Limite: **não tenho acesso ao Asaas nem à VPS**. O que depende de como o Asaas se comporta de verdade está marcado com ❓ e pede conferência no sandbox.

Regra do projeto: cada item recebe uma prévia, o dono aprova e só então é implementado.

Legenda: ✅ confirmado lendo o código · ❓ depende do comportamento real do Asaas ou da VPS.

## Gravidade ALTA

### A1 — Falha na renovação automática no cartão não é tratada (ALTA) ✅ / ❓ — **FEITO na v1.92.0 (#251)**
O webhook só trata `PAYMENT_CREATED`, `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_REFUNDED` e `PAYMENT_CHARGEBACK_REQUESTED`
(`asaas-avisos.ts`). Eventos como `PAYMENT_OVERDUE`, `PAYMENT_DELETED`, `PAYMENT_CREDIT_CARD_CAPTURE_REFUSED` e
`PAYMENT_REPROVED_BY_RISK_ANALYSIS` são ignorados. Quando o cartão do cliente é recusado na cobrança do período, ninguém é avisado:
o pedido de renovação fica "aguardando" até expirar e o cliente só descobre quando a conta vence. ❓ Quais eventos o Asaas manda de fato em cada caso (confirmar no sandbox).

### A2 — Estorno de qualquer pedido inativa a empresa inteira (ALTA) ✅ — **FEITO na v1.95.0 (#255)**
`estorno()` inativa a empresa mesmo quando o pedido estornado é antigo, um extra (WhatsApp/disparos) ou uma renovação já seguida de outro pagamento.
Decisão de produto necessária: qual estorno bloqueia a conta e qual só gera lançamento no Financeiro.

### A3 — Cancelar um pedido automático não cancela a assinatura no Asaas (ALTA) ✅ — **FEITO na v1.92.1 (#252)**
`cancelarPedido` apaga só a cobrança (`/payments/{id}`). Se o pedido tinha `asaasAssinaturaId` e a assinatura ainda não foi ligada à conta
(1º pagamento não confirmado), a assinatura continua viva no Asaas e pode cobrar o cartão depois, sem conta ligada.

### A4 — Valor pago não é conferido no webhook (ALTA) ✅ — **FEITO na v1.93.0 (#253)**
Para pedidos não automáticos, `PAYMENT_CONFIRMED/RECEIVED` confirma o pedido sem comparar o valor recebido com o valor do pedido
(incluindo o acréscimo de 2% do boleto e os juros do parcelamento). Um valor menor, por erro de configuração no Asaas, libera o plano inteiro.

## Gravidade MÉDIA

### M1 — Limite de pedidos abertos por e-mail permite travar a compra de outra pessoa (MÉDIA) ✅ — **FEITO na v1.111.0 (#274)**
`/api/pedidos` bloqueia (429) quem já tem pedido aguardando. Qualquer pessoa pode abrir pedidos com o e-mail de um cliente (boleto vale 6 dias)
e impedir a compra ou a renovação dele. Não há confirmação de que o e-mail é de quem pediu.

### M2 — `/api/pedidos` ainda revela e-mails cadastrados, com limite (BAIXA/MÉDIA) ✅ — **risco aceito (#274)**
A resposta 409 ("Este e-mail já tem acesso") confirma que o e-mail existe. Já há limite de 5 por hora por endereço (#159), então listar muitos e-mails é lento, mas não impossível. Decidir se aceitamos esse risco.

### M3 — Vencimento da cobrança calculado em UTC (MÉDIA) ✅ — **FEITO na v1.113.0 (#276)**
`dataDaqui()` (`asaas.ts`, linha 139) calcula o `dueDate` da cobrança em UTC; depois das 21h (Brasília) o vencimento cai um dia depois do esperado. Já existe `dataBR()` (linha 184), usada só na assinatura.

### M4 — Aviso de renovação diz "o pagamento é por PIX" (MÉDIA) ✅ — **FEITO na v1.114.0 (#277)**
`lib/renovacao.ts` (linhas 41 e 45) fixa o texto "O pagamento é por PIX", mas hoje o cliente pode pagar por PIX, boleto ou cartão.

### M5 — Cron de renovação usa o horário do servidor (MÉDIA) ✅ — **FEITO na v1.113.0 (#276)**
`diasAte` (`cron/renovacao/route.ts`) e os avisos de 10 e 3 dias contam dias com o horário local do servidor (na VPS pode ser UTC), não de Brasília; perto da meia-noite o aviso pode sair um dia antes ou depois.

### M6 — Corrida na checagem de e-mail ao criar conta (MÉDIA) ✅ — **FEITO na v1.159.0 (#342)**
Em `confirmarPedido`, a checagem "e-mail já existe" e a criação do usuário não são atômicas. Duas confirmações simultâneas (webhook + botão) podem tentar criar o mesmo usuário; o segundo falha com erro técnico em vez de mensagem clara.

### M7 — Validade do link de renovação (MÉDIA) ❓ — **risco aceito (#342)**
Conferido no código: código de 192 bits; sem prazo de validade; vale até a conta ser renovada ou prorrogada (aí é apagado); não é de uso único (até 3 pedidos abertos); vai no caminho do endereço e fica em texto no banco. Quem tem o link só abre um pedido de renovação da própria conta, sem entrar nela nem pagar por ela. O dono aceitou o risco.
Conferir por quanto tempo o token do link vale e se ele continua valendo depois de usado (uso único).

### M8 — Cliente de plano vencido não consegue desligar a cobrança automática (MÉDIA) ✅ — **FEITO na v1.110.0 (#273)**
Registrado no Módulo 1 (#162). Preciso da sua decisão sobre o caminho (por exemplo, link de desligamento no e-mail ou botão na tela de renovação).

## Gravidade BAIXA

### B1 — Tela Pedidos limita a 500 e atualiza expirados ao abrir (BAIXA) ✅ — **FEITO na v1.160.0 (#343)**: busca no banco, 500 mais recentes por status e Ver mais.
`pedidos/page.tsx` lista só os 500 mais recentes (sem busca nem paginação) e faz `updateMany` de expirados a cada abertura da página.

### B2 — `/api/planos` devolve todos os campos do plano (BAIXA) ✅ — **FEITO na v1.160.0 (#343)**: lista fixa de campos; limiteIAUsd fora.
Só tira `criadoEm` e `atualizadoEm`. Hoje não há dado sensível, mas qualquer campo novo vira público por padrão.

### B3 — PIX manual sem conferência automática (BAIXA) ✅ — **FEITO na v1.160.0 (#343)**: aviso uma vez quando passa de 2 h aguardando.
Por decisão #33 a confirmação é manual; fica registrado só como lembrete: não há aviso ao Super Admin de PIX manual aguardando há muito tempo.

### B4 — Pagamento: remover chave do Asaas não apaga o aviso cadastrado (BAIXA) ✅ — **FEITO na v1.160.0 (#343)**: apaga o aviso no Asaas; assinaturas não são canceladas, a tela avisa quantas contas ainda têm cobrança automática.
`removerAsaas` limpa a chave local, mas o webhook continua cadastrado no Asaas, e a assinatura das contas continua viva lá.

## Perguntas de produto para você decidir (cada uma com sugestão)
1. **A2:** só estorno de pedido de plano/renovação **recente** (último pago) inativa a conta; estorno de extra só lança no Financeiro e avisa. Sugestão: sim.
2. **M8:** como o cliente vencido desliga a cobrança automática. Sugestão: botão "Desligar cobrança automática" na tela de renovação e link no e-mail de vencimento.
3. **A1:** avisar o cliente e o Super Admin quando o cartão for recusado na renovação. Sugestão: e-mail ao dono da conta + aviso ao Super Admin.

## Ordem sugerida das prévias
A1 → A3 → A4 → A2 → M8 → M1/M2 → M3/M5 → M4 → M6/M7 → B1–B4.
