# Passagem — Avisos em 4 colunas e cartão novo da Aparência (18/12/2026)

> Para quem abrir uma conversa nova (outra conta do dono). Ler antes: `CLAUDE.md`, `docs/passagem-regressao-testes.md` (quadro "ESTADO EM 16/12/2026") e `docs/decisoes.md` a partir da #437.
> Branch: `claude/dashboard-fundo-cor-previa`. **Atualização 18/12/2026:** o item 1 (Avisos em 4 colunas, decisão #441) e o WhatsApp por IP (#440) foram **publicados na v1.189.0** (main `2b94c8d`, diagnóstico 64 OK). O item 2 (Aparência) continua só prévia.

## 1. Avisos em 4 colunas — FEITO NO CÓDIGO, falta testar e publicar
- **Pedido do dono:** novo layout para a tela Avisos, em "3 ou 4 colunas". Prévias em `docs/previas/avisos-3col.png`, `avisos-4col.png` e `avisos-cel.png`. **O dono aprovou as 4 colunas.**
- **Mudança:** só `apps/web/app/(app)/avisos/FormAvisos.tsx`.
  - Grade de cartões: 4 colunas a partir de 1280 px, 2 colunas de 1024 a 1279 px, 1 coluna abaixo disso.
  - Topo: status/número e horário de silêncio lado a lado no PC.
  - Rótulos WhatsApp e Celular só no cabeçalho de cada cartão; a frase de exemplo de cada aviso virou dica (`title`).
  - No Super Admin o bloco "Avisos fixos dos usuários" entra na mesma grade. `cartoes-avisos` é `display: contents` para a contagem da etapa117 (34 avisos) não incluir os fixos.
  - Mantidos os `data-testid` e os nomes dos campos (`w:`, `c:`, `fw:`, `fc:`). Banco, regras, `page.tsx` e `actions.ts` não mudaram.
- **Conferido:** tipos sem erro; tela real (build novo) em 1440, 1100, 390 e 320 px com `scrollWidth == innerWidth`.
- **Falta:**
  1. Rodar as telas `etapa117-avisos-modelo7`, `etapa10b-avisos-anuncios` e `etapa12-logs-app` (uma por vez, ver §5 da passagem de testes) e ajustar o teste se algum seletor mudou.
  2. Conferir o Super Admin (bloco dos fixos + grupo Plataforma) na grade.
  3. Testar com texto longo e 320 px (regra "Texto nunca estoura").
  4. Mostrar o resultado ao dono, subir versão e publicar na VPS (comandos em bloco ```bash, um por etapa).
  5. Registrar a decisão em `docs/decisoes.md` (próximo número: **#441**, porque a #440 ficou com o WhatsApp por IP; texto é do dono confirmar).
- **Observações:** na tela real os cartões são mais estreitos que na prévia, então alguns nomes quebram em 2 ou 3 linhas (ex.: "WhatsApp e conexão"). O botão Salvar no celular ficou no fim da página (48 px, largura total), e não fixo como na prévia, porque fixo ficaria atrás da barra de baixo (mesmo problema antigo do "Aplicar").

## 2. Cartão "Azul escuro + fundo branco" na Aparência — SÓ PRÉVIA, nada implementado
- **Pedido do dono:** "criar um novo cartão em Aparência: menu azul escuro e fundo branco".
- **Prévia:** `docs/previas/aparencia-azul-fundo-branco-pc.png` e `-cel.png` (11º cartão, etiqueta NOVO; bolinhas `#0b1b3a`, `#ffffff`, `#e1e8f5`).
- **Dúvidas para o dono (responder antes de codar):**
  1. É uma 11ª cor, com o fundo da página em branco puro? (Hoje o fundo do app no tema claro é cinza, `--bg-app #abacac`.)
  2. O nome "Azul escuro + fundo branco" serve?
- **Se aprovado, o plano é:** nova entrada em `apps/web/lib/paletas.ts` (id sugerido `azulescuro-branco`), regras de cor em `apps/web/app/globals.css` (menu `#0b1b3a`, fundo branco), conferir o painel "Padrão da plataforma" do Super Admin, e ajustar `etapa114` de 10 para 11 opções. Só depois da aprovação da prévia (regra do `CLAUDE.md`).

## 3. Pendências antigas (continuam em aberto)
Decisão #370 (perguntar o texto ao dono), registrar o `78245b9`, telas fora do middleware, etapa142, SQL 0513 da VPS (o dono precisa explicar do que se trata). Detalhes no quadro de `docs/passagem-regressao-testes.md`.

## 4. Ambiente de teste (se o container reiniciou)
Ver §5 de `docs/passagem-regressao-testes.md`. O site de teste (porta 3005) foi religado com o build que inclui o layout novo de Avisos; se o código mudar, refazer `next build`.
