# Passagem — conserto da regressão de testes (15/12/2026)

> Para quem abrir uma conversa nova: este arquivo resume o que foi descoberto e decidido. **Só os testes foram alterados** (`apps/web/tests/*.e2e.cjs`); nenhuma tela foi mudada. Última publicação: commit `20ee9ac` na branch `claude/dashboard-fundo-cor-previa`.
> Regras do projeto continuam valendo (`CLAUDE.md`): corrigir só o item pedido, mostrar o plano antes, perguntar em caso de dúvida de regra, nunca inventar regra. Os hooks do ambiente pedem commit e push ao fim de cada entrega.

## 1. Por que a regressão parecia ter dezenas de falhas
A maior parte **não era bug do produto**. Causas já resolvidas (todas só no banco/ambiente de TESTE):
1. **Empresa Exemplo vencida.** `Empresa.expiraEm` de `teste-empresa-exemplo` tinha vencido em 14/12; o login da Ana e do admin dava "Acesso expirado" e o teste ficava em loop de redirecionamento. Corrigido com `update "Empresa" set "expiraEm" = ... where id='teste-empresa-exemplo'`. Se voltar a vencer, repetir.
2. **Senha da Ana alterada** por um teste de uma rodada anterior (senha esperada `User@12345678`). Restaurada (script `reset-senhas.ts`, ver §5). Nenhuma rodada limpa mostrou o teste responsável.
3. **`next dev` lento** (páginas levam 10 a 24 s para compilar na 1ª visita). Resolvido rodando contra `next build && next start`.
4. **Container reinicia** entre mensagens: o Postgres, o site e o worker caem. Muitos testes falhando de uma vez = ambiente caído (ver §5).
5. **Porta 4010 em uso** (Asaas falso): os testes que dependem dele (etapa96, 19a a 19d) sobem o próprio; deixar um ligado dá `EADDRINUSE`. O `sobe-ambiente.sh` atual **não** sobe o Asaas.
6. **Porta 4000 em uso** (worker): a etapa6 exige a porta livre; parar o worker antes dela (`pkill -f "src/[i]ndex.ts"`).

## 2. Decisões do dono nesta rodada
1. Importação de planilha: o arquivo é lido **ao ser escolhido**, sem botão de confirmar.
2. Sem WhatsApp conectado a importação **entra na fila com aviso** (popup "WhatsApp não conectado", botão OK), e não é bloqueada.
3. etapa83 (SDR): **ajustar o teste**, não repor `sdr-bloqueado`/`sdr-dashboard` na tela.
4. Pode **mover as 14 linhas de histórico** de dentro do quadro dos 12 módulos de `docs/modulos/README.md` para "Histórico de ajustes" (mostrar antes e depois).
5. Decisão **#370** é citada em `GavetaAdicionar.tsx` mas **não existe** em `docs/decisoes.md` (a numeração pula da #369 para a #371). Não inventar o texto: perguntar ao dono o que ela dizia.
6. Plano da Empresa Exemplo nos testes: o **etapa13 grava um plano por disparo** no começo e o **etapa4d devolve o plano** que encontrou ao terminar. Não mexer no seed.

## 3. O que já foi corrigido (todos passam sozinhos contra o build de produção)
| Teste | Resultado | Mudança |
|---|---|---|
| etapa48, 137, 50, 129, 135, 7, 45 (Leads) | todos passam | abrir o popup "Adicionar leads", escolher a aba (Planilha, Colar, Contatos), arquivo lido na hora (resumo em `quadros-arquivo`/`detalhes-arquivo`, salvar em `salvar-importacao`), janela larga (1280 px) |
| etapa129 | 26/26 | também: pacote com leads tem botão de excluir; usuária da equipe é recusada com "O seu perfil não exclui leads" |
| etapa50 | 9/9 | popup de fila sem WhatsApp; descarta a fila antes de conectar para não duplicar |
| etapa53, 55 | 17/17 cada | `#assunto` em vez de `input.first()` |
| etapa57 | 9/9 | contar `Passo N de 4` só visíveis |
| etapa100 | 27 passam, falta 1 | `>> visible=true`; coluna lateral do PC mostra só nome curto e não lidas (decisão de design, commit 15dc47f) |
| etapa8a | 27 passam, falta 1 | `>> visible=true` no ritmo |

Passaram **sem alterar nada** no build de produção (eram só lentidão do `next dev`): etapa123, 131, 14b, 19b, 21, 37, 40, 44, 66, 71, 8c e login-regras.

## 4. O que falta (fatos verificados pelo diagnóstico; "suspeita" = ainda não confirmado)
**Próximo grupo combinado — popup Planos e leads marcados nas campanhas:**
- **19c, 19d:** o seletor `article [data-parte=botao]` não existe mais no popup do login; usar `tests/_popup-planos.cjs` (`escolherPlano`) (#420/#421).
- **8b, 10c, resto do 8a:** campanha sem pacote/lead marcado não avança, e "Iniciar disparo" fica desabilitado (#357); marcar um pacote ou lead. O 10c ainda usa o seletor antigo do popup Planos (linha ~142).

**Dados entre testes:**
- **13:** a Empresa Exemplo fica sem `planoId` (o 4d zera); o `finally` gera SQL inválido com `PLANO=''`. Aplicar a decisão 6.
- **4d:** em /renovar todo plano mensal passa pelo passo da forma de pagamento (#319); restaurar o `planoId` no fim.
- **3:** "Pedidos 3" no menu do Super Admin (há pedidos pendentes deixados por outros testes); comparar sem o contador.
- **8c:** a saúde do número usa `MemoriaNumero` (#417); limpar ou preencher a tabela do telefone.
- **60:** as 45 imagens têm o mesmo conteúdo e desde #236 reaproveitam o arquivo (SHA-256); gerar conteúdo diferente por arquivo.
- **63:** espera o lead `L00796`, que não existe mais.
- **12b:** `docs/modulos/README.md` (decisão 4) e espera maior pelas imagens.

**Expectativas que seguem decisões novas:** 5 (menu ganhou "Aparência", #395), 59 (camada 10 também "Sempre ativa", #346/#406), 64 ("máximo 4", #406), 74 (Individual mostra "Seus dados", #299), 49 (Dashboard virou Monitor, #325), 14 (ações de /leads ficam fora do middleware, a40a4cf; testar o 503 em outra tela), 101 (marcas de entrega viraram `<svg>`, #373), 83 (ajustar o teste, decisão 3).

**Sem causa fechada (rodar sozinho com a saída completa):** 38, 39 e 10 estouram o tempo até em produção; 36 e 8a terminam em `TimeoutError`; 40 já passou em produção. 39 e 71/131 sugeriam bug no salvamento automático, mas 71 e 131 já passam em produção.

**Suspeita de problema real de tela:** etapa100 no celular (390 px): o botão "Aplicar" do painel de filtros não aparece na captura e **parece coberto pela barra de baixo** (Início, Leads, Criar, Conversas, Mais). Não confirmado e não alterado; decidir com o dono.

**Testes unitários do worker:** 403 passam e 18 falham, todos em arquivos que usam o banco; não se sabe quais. Rodar `apps/worker` sozinho com o worker real parado e ler as linhas `not ok`.

**etapa6:** deu `EADDRINUSE` na porta 4000 só porque o worker estava ligado; refazer com o worker parado.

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

- O site precisa do build: `cd apps/web && set -a && . ./.env.local && set +a && npx next build` (uns 5 min). Se o `.next` sumir, refazer o build antes do `next start`.
- Conferir os dados de teste depois de subir: `expiraEm` da `teste-empresa-exemplo` no futuro; login da Ana (`ana@empresaexemplo.com.br` / `User@12345678`, clicar "Módulo Business") e do individual (`usuario@disparopro.com.br` / `User@12345678`) funcionando.
- Rodar um teste: `node apps/web/tests/etapaNN-*.e2e.cjs <pasta-prints>` na raiz do repositório. Rodar **um por vez**: os testes compartilham o mesmo banco.
- Regressão completa: `bash scripts/regressao.sh` (~40 min; ele mesmo para e religa o worker nas etapas 6, 8b e 16b).

## 6. Arquivos de apoio da sessão (podem sumir; o essencial está acima)
Pasta `/tmp/claude-0/-home-user-teste/4b7a00cd-e728-527c-bfd0-cfad74b8178c/scratchpad/`: `final.txt` (último resultado por teste na rodada com `next dev`), `r6-final.txt` (47 testes repetidos contra o build de produção), `roda.sh` (repete uma lista de testes e vigia a senha da Ana), `sobe-ambiente.sh`, `reset-senhas.ts`, `ana.hash`.
