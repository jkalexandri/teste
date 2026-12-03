# Plano: a IA do Conversas IA envia arquivos ao lead (v1.91.0, decisão #250)

**Status: IMPLEMENTADO na v1.91.0 (03/12/2026); as dúvidas da seção 8 foram decididas (ver decisão #250).** Este documento é autossuficiente: quem for implementar (outra pessoa ou outra sessão) deve ler
primeiro `CLAUDE.md`, `docs/continuidade.md` (seção "Como começar a nova sessão") e a decisão **#250** em `docs/decisoes.md`. Em conflito, vale `decisoes.md`.

## 1. O pedido do dono (palavras dele, pt-BR)
"A IA consegue enviar algum material para o lead?" → hoje **não** (só texto). O dono aprovou a proposta abaixo, com estas **mudanças dele**:
- **Quando oferecer:** *nunca nas primeiras mensagens*; a IA deve **qualificar o máximo possível** antes de oferecer o book, **ou enviar quando o cliente pedir**.
- **Tipos:** PDF, imagem **e vídeo**.
- Demais itens: "sugestão" (valem as sugestões abaixo).

## 2. Regras aprovadas (a decisão #250 deve repetir isto)
1. **Área "Arquivos que a IA pode enviar ao lead" dentro de cada PRODUTO** (não é uma caixa nos materiais, porque vídeo não é material de aprendizado). O usuário escolhe arquivos da
   sua lista de **Arquivos** (modelo `Arquivo`, já existente; mesmos limites: imagem JPG/PNG 5 MB, PDF 15 MB, vídeo 16 MB — `ANEXOS` em `packages/db/src/envio.ts`) e escreve uma
   **descrição curta** (o que é e quando oferecer; ex.: "Book completo do VM268 com plantas e valores"). **A IA só envia o que está nessa lista**: material de treinamento
   (PDF/imagem/site lidos) **nunca** é enviado por engano.
2. **Quando enviar:** a IA **oferece** ("Quer receber o book?") e **só envia quando o lead aceitar ou pedir**.
3. **Trava no sistema (não só no prompt):** só envia se (a) o lead já escreveu **4 mensagens ou mais** na conversa **e** (b) o lead está classificado **Morno, Quente ou Qualificado**
   (`Lead.qualificacao` MORNO/QUENTE ou `Lead.status` QUALIFICADO) — **exceção:** o lead **pede** o material de forma clara (a IA marca `pedidoDoLead: true`). Os números 4 e
   "Morno/Quente" são constantes em um só lugar (`packages/db/src/arquivos-ia.ts`, novo) e podem ser ajustados pelo dono.
4. **Limite:** até **2 arquivos por conversa por dia** (conta as `Mensagem` com `autor = IA` e `arquivoId` não nulo desde o início do dia de São Paulo — `inicioDoDiaSP` já existe em
   `apps/worker/src/conversas.ts`).
5. **Tipos:** PDF, imagem e vídeo. Áudio e outros não.
6. **Produto certo:** a IA só envia arquivos do produto de que o lead está falando (produto da campanha `Lead.produtoId` e/ou do anúncio `Lead.produtoAnuncioId`; sem vínculo: a IA
   primeiro confirma o produto). O sistema **confere** que o arquivo escolhido pertence a um produto do lead ou ao produto citado; na dúvida, não envia.
7. **Aviso e registro:** a conversa mostra o arquivo enviado (a `Mensagem` da IA guarda `arquivoId`, `arquivoNome` e `tipo`; a tela Conversas IA já exibe mensagens com arquivo) e o
   envio fica no histórico. Texto da mensagem: algo como "A IA enviou: nome do arquivo" (rótulo na tela, sem mudar o que o lead recebe).
8. **Testar uma pergunta de lead** (Empresa | IA) mostra "a IA enviaria: nome do arquivo (motivo)" **sem enviar de verdade**.
9. Vale **só para o Conversas IA** (leads por WhatsApp). Não muda chat do site (Fale conosco) nem suporte.

## 3. Como está hoje (pontos exatos do código, conferidos em 02/12/2026)
- Resposta da IA: JSON `{resposta, temperatura, status, naoSei, motivo}` — `ESQUEMA_CONVERSA` e `lerJsonConversa` em `packages/ia/src/conversa.ts`. **Só texto.**
- Envio ao lead: `Atendente.enviarComoEmpresa(lead, texto, autor, …)` em `apps/worker/src/conversas.ts` chama `this.remetente.enviar(numero, jid, { texto })` — **sem anexo**.
- Envio manual com anexo (modelo a copiar): `Atendente.enviarManual` na mesma classe monta `anexo = { caminho: join(pastaArquivos, arquivo.id), tipo, nome }` e chama
  `remetente.enviar(numero, destinoDo(lead), { texto, anexo })`; grava `Mensagem` com `tipo: tipoDoArquivo(arquivo.tipo)`, `arquivoId`, `arquivoNome`.
- Contexto da IA: `responderConversa(...)` (`packages/ia/src/conversa.ts`): bloco fixo `contexto` (ficha, "Como qualificar", materiais por produto, regra dos produtos, Script de
  atendimento — **o script vai por último**) e `corpo` (nome, produto do lead, trechos, resumo, últimas mensagens). Os dois pontos de chamada no serviço: resposta ao lead e primeira
  mensagem de lead de anúncio (`atenderAnuncioAgora`), mais `Atendente.testar`.
- Produtos: `Produto`, `MaterialIA.produtoId`, `Campanha.produtoId`, `Lead.produtoId` (última campanha) e `Lead.produtoAnuncioId` (último anúncio) — decisões #246 a #248.
- Arquivos do usuário: `Arquivo` (id, usuarioId, nome, tipo, tamanho, hash), arquivo físico na pasta de arquivos do serviço com o nome = id. **Atenção:** `Arquivo` pertence a um
  **usuário**; os produtos pertencem a uma **ficha da conta** (empresa). Em conta de empresa, o arquivo escolhido deve ser de um usuário da mesma empresa que pode editar a ficha
  (administrador/individual/Super Admin), e o envio usa a pasta de arquivos do serviço (confirme como `guardarArquivoNoWorker` grava e que o `lead.usuarioId` consegue enviar o arquivo
  de outro usuário da mesma empresa — **decisão técnica a registrar**; alternativa: copiar o arquivo para o dono do lead ou guardar a lista de arquivos por produto com o
  `usuarioId` do dono do arquivo).

## 4. O que implementar
### 4.1 Banco (migração `arquivos_produto_ia`)
Novo modelo `ArquivoProduto { id, produtoId (FK Produto, onDelete Cascade), arquivoId (FK Arquivo, onDelete Cascade), descricao String, criadoEm }`, `@@unique([produtoId, arquivoId])`.
Relações nomeadas em `Produto` e `Arquivo`. **Cuidado com `prisma format`:** ele realinha o arquivo inteiro e polui o diff (já aconteceu); edite o `schema.prisma` à mão e rode só
`prisma validate`, `migrate deploy` e `generate`. Antes de apagar um `Arquivo`, conferir o uso em `ArquivoProduto` (como já se faz para campanhas em `excluirArquivo`, `campanhas/actions.ts`).
### 4.2 Regras puras — `packages/db/src/arquivos-ia.ts` (novo) + testes
Constantes `MIN_MENSAGENS_LEAD = 4`, `QUALIFICACOES_OK = [MORNO, QUENTE]`, `MAX_ARQUIVOS_DIA = 2`, tipos aceitos (reuse `regraAnexo`: imagem, PDF, vídeo), e a função pura
`podeEnviarArquivo({ mensagensDoLead, qualificacao, status, enviadosHoje, pedidoDoLead })` → `{ pode, motivo }`. Testar todos os caminhos (menos de 4 mensagens; sem qualificação; com
pedido; limite do dia; combinações).
### 4.3 IA — `packages/ia/src/conversa.ts`
- `ESQUEMA_CONVERSA` e `RespostaConversa`: novos campos `enviarArquivo: string | null` (id de `ArquivoProduto`) e `pedidoDoLead: boolean`; `lerJsonConversa` tolerante (campo ausente = nulo/falso; id fora da lista é descartado no serviço).
- Novo parâmetro de `responderConversa`: `arquivosParaEnviar?: { id; nome; tipo; produto; descricao }[]`. Bloco no contexto (só leads, **nunca** `visitanteSite`): lista dos arquivos
  e a regra: "Você pode OFERECER um destes arquivos, mas só depois de qualificar o lead (entender o que ele procura, momento e interesse) — NUNCA nas primeiras mensagens. Só ENVIE
  (preencha enviarArquivo) quando o lead aceitar sua oferta ou pedir o material; marque pedidoDoLead=true quando ele pedir. Envie só o arquivo do produto de que ele fala. Nunca invente
  arquivo. A mensagem `resposta` deve avisar o que está sendo enviado."
- Mantenha a regra #249: o Script de Atendimento manda em quem a IA é.
### 4.4 Serviço 24/7 — `apps/worker/src/conversas.ts` (+ `api.ts` para o teste)
- Carregar os `ArquivoProduto` dos produtos do lead (campanha/anúncio; sem vínculo: lista dos produtos da conta, para a IA confirmar o produto) e passar à IA.
- Depois de enviar o texto da resposta, se `enviarArquivo` for válido (id está na lista, produto confere) e `podeEnviarArquivo(...)` permitir: enviar o arquivo com
  `remetente.enviar(numero, jid, { texto: "", anexo })` (confirme se o `Remetente` aceita texto vazio; senão, legenda curta), gravar `Mensagem` da IA com `arquivoId`/`arquivoNome`/`tipo`.
  Falha no envio do arquivo **não** repete a resposta de texto e **não** conta no limite; registrar no log.
- Contagem dos mensagens do lead e do dia: consultas em `Mensagem`.
- `Atendente.testar`: devolver `arquivoQueSeriaEnviado` (nome + motivo/trava), sem enviar.
### 4.3 Tela — Empresa | IA, dentro do produto aberto (`ProdutosIA.tsx`/`TelaEmpresaIA.tsx`/`actions.ts`)
Cartão "Arquivos que a IA pode enviar ao lead": lista (nome, tipo, tamanho, descrição, remover) e botão "＋ Adicionar arquivo" (popup: escolher da lista de Arquivos do usuário + descrição obrigatória).
Ações do servidor: adicionar/remover (mesma regra de quem edita: administrador, individual, Super Admin). Mostrar o limite de tamanho por tipo. No "Testar uma pergunta de lead" (`TesteConversaIA.tsx`) mostrar o arquivo que seria enviado.
### 4.4 Documentação (obrigatória neste projeto — `CLAUDE.md`)
Decisão **#250** em `docs/decisoes.md` (regras da seção 2), `docs/manuais/usuario.md`, `docs/manuais/novidades.md`, `docs/modulos/README.md`, `docs/continuidade.md`, `docs/comercial/fale-conosco.md`
(se mudar benefício; regra #178), `package.json` → **1.91.0**.

## 5. Testes que devem existir (e passar)
- Unitário das regras puras (`arquivos-ia`): ver 4.2.
- `packages/ia`: o bloco de arquivos entra só em leads (nunca no chat do site); a regra "nunca nas primeiras mensagens" no texto; leitura do JSON com e sem `enviarArquivo`; id desconhecido descartado.
- `apps/worker/tests/conversas.test.ts` (servidor de IA falso, como os testes de script e produtos): envia o arquivo certo quando permitido; **não** envia com menos de 4 mensagens
  e sem qualificação; envia quando o lead pede; respeita 2 por dia; ignora id fora da lista; arquivo de produto errado; falha no envio não duplica o texto.
- e2e (`apps/web/tests/etapa77-arquivos-ia.e2e.cjs`): cartão no produto, adicionar/remover, descrição obrigatória, limites por tipo, "Testar uma pergunta" mostra o arquivo.
- Ajustar testes existentes que dependam do formato do JSON da IA.

## 6. Como rodar o ambiente de teste (resumo; detalhes em `docs/continuidade.md`)
- O ambiente **reinicia entre mensagens**: Postgres cai (`/usr/lib/postgresql/16/bin/pg_ctl -D /var/tmp/pgfila/data -o '-p 5433 -k /var/tmp' -l /var/tmp/pgfila/log start`, como `postgres`), site e serviço também. Muitos testes falhando de uma vez = banco caído.
- Site: `cd apps/web && pnpm build` (~5 min) e `ASAAS_URL=http://127.0.0.1:4010 CRON_SECRET=segredo-teste pnpm start -p 3005`. **Pare o servidor antigo antes de reconstruir** (`fuser -k 3005/tcp`), senão
  os arquivos ficam inconsistentes (`ChunkLoadError`). Serviço: `cd apps/worker && DISPAROS=desligado npx tsx src/index.ts` (com `VERIFICACAO_WHATSAPP_SIMULADA=1` para testes de anúncio).
- Testes: e2e `node apps/web/tests/etapaNN-*.e2e.cjs <pasta>`; serviço `npx tsx --test --test-concurrency=1 tests/*.test.ts` em `apps/worker`; IA em `packages/ia`; unitários com `../worker/node_modules/.bin/tsx --test`.
- Contas de teste: `usuario@disparopro.com.br` / `User@12345678` (individual), `ana@empresaexemplo.com.br` (empresa, Módulo Business), `superadmin@disparopro.com.br` / `Super@12345678`.
- A cada entrega: conferir o login por print (tem que ficar idêntico), rodar os testes ligados à mudança, registrar decisão/manual/novidades, subir a versão, commit e push para a `main` (autorizado quando os testes passam).

## 7. Regras do dono que valem aqui
Perguntar quando algo não estiver claro (nunca inventar regra); mostrar o plano antes de algo grande; corrigir só o pedido; comentários de código em português; comandos para a VPS em blocos
```bash``` separados; login idêntico; stack fixa (TypeScript, Next.js 15, Tailwind, PostgreSQL + Prisma). Respostas ao dono em pt-BR, simples, sem jargão.

## 8. Pontos em aberto para quem implementar (confirmar com o dono se necessário)
1. **De quem é o arquivo** (usuário × conta) — ver o alerta na seção 3.
2. **Legenda do arquivo:** enviar só o arquivo ou com uma frase curta.
3. **Sem vínculo e produto não confirmado:** a IA só pergunta; o sistema não envia.
4. **Números da trava (4 mensagens, Morno/Quente) e o limite de 2 por dia** são sugestões aprovadas: deixar fáceis de mudar.
