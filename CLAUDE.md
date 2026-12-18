# FilaPro Leads — regras de trabalho

## Antes de qualquer código
- Ler `docs/prompt_claude_code_filapro.md` (especificação principal), `docs/decisoes.md` e `docs/login-referencia.md`.
- Em conflito entre documentos, vale: `decisoes.md` > `prompt_claude_code_filapro.md` > `especificacao-api-whatsapp.md`.

## Regras do dono do projeto
- **Se alguma regra de funcionamento não estiver clara, PERGUNTAR antes de implementar.** Nunca inventar regra, dado ou função.
- **Revisar o funcionamento de cada etapa antes de avançar** (testar, conferir telas, listar o que foi feito e o que ficou pendente).
- Mostrar o plano de arquivos antes de criar algo grande.
- Corrigir só o item pedido, sem mudar o resto.
- Código comentado em português.
- **Responder sempre em português do Brasil** (regra do dono, 18/12/2026), inclusive os avisos curtos entre uma etapa e outra.
- **Comandos para a VPS:** sempre em bloco de código (```bash), um bloco por etapa, na ordem, para o dono copiar com o botão; sem texto misturado dentro do bloco.

- **Paridade com o Super Admin (regra do dono, 05/12/2026): tudo que é disponibilizado para o usuário (Individual, Usuário da equipe ou Admin da Empresa) TEM que estar disponível também para o Super Admin, a menos que o dono peça para não colocar.** Ao criar ou mudar qualquer tela, menu ou função de usuário, conferir o menu do Super Admin na mesma entrega.

## Design de telas (script do dono)
- **Antes de criar ou mudar qualquer tela de computador, ler também `docs/padrao-design-desktop.md`** (tela larga, menu fixo, tabelas limpas, ações em lote).
- **Antes de criar ou mudar qualquer tela, ler `docs/padrao-design-mobile.md`** (mobile first, botões de 48 px, 1 ação principal, sem poluição, prévia em imagem antes de implementar, só aplicar após aprovação).
- **Texto nunca estoura (regra do dono, 13/12/2026): nenhum texto pode passar do limite da tela, do cartão, do botão ou do campo.** Quebrar linha ou usar reticências com o conteúdo completo em outro lugar, e testar com textos longos e tela de 320 px (`scrollWidth <= innerWidth`) antes de entregar. Detalhes no item 5 dos dois scripts de design.

## Login (regra máxima)
- A tela de login deve ficar **idêntica** à prévia (`docs/login-referencia.md`): fundo, cores, circuitos, feixes, animações, fontes, tamanhos e posições.
- Não redesenhar, não simplificar, não remover animação. A cada entrega, conferir o login com prints antes de avançar.

## Stack (não mudar)
TypeScript, Next.js 15 (App Router), React + Tailwind CSS, PostgreSQL + Prisma.
Publicação na VPS da Hostinger (decisão #99, autorizada pelo dono): site em `filaproleads.com.br`, banco PostgreSQL na mesma VPS com backup diário.
Serviço 24/7 separado em `api.filaproleads.com.br` (API, fila, sessões WhatsApp por QR Code). Sem API oficial da Meta.

## Estrutura
- `apps/web` — Next.js (telas)
- `apps/worker` — serviço 24/7 (etapas futuras)
- `packages/*` — código compartilhado (banco, tipos, regras)
