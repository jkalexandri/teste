# Módulos e revisões

A plataforma é revisada **por módulo** (decisões #129 e #131). Este quadro aparece também no sistema, em
**Ajuda → Módulos e revisões** (só para o Super Admin), e é atualizado em toda entrega.

**Status:**
- 🟢 **Revisado** — revisão completa concluída (data, hora e versão) e nenhum ajuste depois dela.
- 🟡 **Em revisão** — auditoria feita ou iniciada, correções em andamento.
- 🔴 **Sem revisão** — nunca teve revisão completa, **ou** foi ajustado depois da última revisão completa
  (veja a coluna "Último ajuste").

## Quadro

| # | Módulo | Status | Revisão (data e hora) | Versão da revisão | Último ajuste |
|---|---|---|---|---|---|
| v1.172.0 | 07/12/2026 | 5 Leads | Ajuste do dono: pacotes de leads (#355) | — | Não (faltam baixas B1–B4) |
| v1.171.0 | 07/12/2026 | 5 Leads | M4 Admin/Individual excluem lead; M5 exportar CSV e ações em lote (#354) | — | Não (faltam baixas B1–B4) |
| v1.170.0 | 07/12/2026 | 5 Leads | M2 limite de leads com trava em cadastros simultâneos; M3 CSV em Windows-1252/UTF-16 mantém acentos (#353) | — | Não (faltam M4, M5 e baixas) |
| v1.169.0 | 07/12/2026 | 5 Leads | M1 reativar quem pediu para sair só com permissão e confirmação; A3 teto de 500 testes de WhatsApp por dia e uma importação por vez (#352) | — | Não (faltam M2 a M5 e baixas) |
| v1.168.0 | 07/12/2026 | 5 Leads | A1 anúncio repetido em 10 min não é atendido de novo; A2 pedido de saída por frase (#351) | 6 Campanhas e envio (registro de resposta) | Não (faltam M1, A3, M2 a M5 e baixas) |
| — | 07/12/2026 | 5 Leads | Levantamento só de leitura (`auditoria-modulo-5.md`): 3 ALTAS, 5 MÉDIAS, 4 BAIXAS, nada alterado | — | Não (aguarda aprovação das prévias) |
| v1.167.0 | 07/12/2026 | 6 Campanhas e envio | B1 a B5: busca e Ver mais, quadro de confirmação, consultas agrupadas, envio interrompido não duplica, anexo grande recusado cedo (#350) | — | Não |
| v1.166.0 | 07/12/2026 | 6 Campanhas e envio | M7 botão Reenviar os que falharam (só erro de envio, com confirmação) (#349) | — | Não |
| v1.165.0 | 07/12/2026 | 6 Campanhas e envio | M8 fila de campanhas com motivo visível e pausa de 30 min também em agendar/retomar/fila (#348) | — | Não |
| v1.164.0 | 07/12/2026 | 6 Campanhas e envio | M2 ritmo dos números guardado no banco (sobrevive a reinício) (#347) | — | Não |
| v1.163.0 | 07/12/2026 | 6 Campanhas e envio | M4 Higienização sempre ativa; M5 já avisado na tela; M6 relatório da campanha com motivos e lista por lead (#346) | — | Não (faltam M2, M7, M8 e baixas) |
| v1.162.0 | 07/12/2026 | 6 Campanhas e envio | M1 pausar/cancelar/concluir só no estado esperado; M3 recusa iniciar com número indisponível (#345) | — | Não (faltam M2, M4 a M8 e baixas) |
| v1.161.0 | 07/12/2026 | 6 Campanhas e envio | A1 retomar após pausa por 30% sem WhatsApp recomeça a conta; A2 retomar agendada volta a aguardar a data (#344) | — | Não (faltam M1 a M8 e baixas) |
| — | 07/12/2026 | 6 Campanhas e envio | Levantamento só de leitura (`auditoria-modulo-6.md`): 2 ALTAS, 8 MÉDIAS, 5 BAIXAS, nada alterado | — | Não (aguarda aprovação das prévias) |
| 1 | Acesso e segurança | 🟢 Revisado | 27/11/2026 11:00 | v1.47.0 | v1.47.0 — 27/11/2026 11:00 (revisão concluída: S1 a S10; falta só a limpeza S9 Fase 3) |
| 2 | Contas e usuários | 🔴 Sem revisão | nunca | — | v1.44.0 — 26/11/2026 18:30 (semáforo e chaves da IA em 4 pontos) |
| 3 | Planos, venda e pagamento | 🟡 Em revisão | levantamento em 03/12/2026 | v1.91.5 | v1.160.0 — 07/12/2026 (todas as falhas do levantamento tratadas; falta conferir no sandbox do Asaas os itens ❓) |
| 4 | WhatsApp (conexão) | 🟢 Revisado | 26/11/2026 23:59 | v1.45.4 | v1.45.4 — 26/11/2026 23:59 (revisão concluída: baixas B1–B5) |
| 5 | Leads | 🟡 Em revisão | levantamento em 07/12/2026 (ver auditoria-modulo-5.md) | v1.167.0 | v1.41.0 — 25/11/2026 02:31 (lead achado com ou sem o 9º dígito) |
| 6 | Campanhas e envio | 🟡 Em revisão | levantamento em 07/12/2026 (ver auditoria-modulo-6.md) | v1.160.0 | v1.174.0 — 07/12/2026 (inserção de leads nas campanhas, #357; antes, v1.167.0: todas as falhas do levantamento tratadas; falta conferir na VPS o limite de anexo do Nginx e o envio real com 2 campanhas) |
| 7 | IA de mensagens | 🔴 Sem revisão | nunca | — | v1.38.0 — 24/11/2026 18:52 (Texto sugestão no Como qualificar) |
| 8 | Conversas IA (atendimento) | 🟡 Em revisão | iniciada em 25/11/2026 13:31 (auditoria a fazer) | v1.41.2 | v1.41.6 — 25/11/2026 19:08 (rolagem da tela: cabeçalho e caixa de escrever fixos) |
| 9 | Interessados (site) | 🔴 Sem revisão | nunca | — | anterior a 24/11/2026 (ver Novidades) |
| 10 | Relatórios e painéis | 🔴 Sem revisão | nunca | — | v1.40.1 — 25/11/2026 01:13 (selos do Dashboard) |
| 11 | Comunicação | 🔴 Sem revisão | nunca | — | v1.49.1 — 27/11/2026 (atendimentos do suporte numerados: tela limpa ao encerrar) |
| 12 | Operação (VPS) | 🟢 Revisado | 27/11/2026 14:00 | v1.49.0 | v1.49.0 — 27/11/2026 14:00 (revisão concluída: Passo 0 e O1–O8; diagnóstico real 63 OK, 0 atenção, 0 falha) |

Ordem combinada: **4 e 8** → **6** (passos 2–6 da decisão #128) → **5** → **3** → demais.

## O que cada módulo cobre

| # | Módulo | O que cobre | Telas | Serviço 24/7 | Testes |
|---|---|---|---|---|---|
| 1 | Acesso e segurança | Login, primeiro acesso, 2 etapas, bloqueio, expiração, trava das telas | Login, Primeiro acesso, Verificação, Segurança | — | login-regras, 15, 16b, 21, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36 |
| 2 | Contas e usuários | Empresas, usuários, individuais, menu por perfil | Empresas, Usuários, Usuários Individuais, Conta | — | 3, 4c, 5, 18b |
| 3 | Planos, venda e pagamento | Planos, compra, Asaas, pedidos, renovação, upgrade, financeiro | Planos, Pagamento, Pedidos, Renovar, Financeiro | — | 4a, 4b, 4d, 16, 17, 18, 19a–d, 20 |
| 4 | WhatsApp (conexão) | QR Code, reconexão, vários números, número da plataforma | WhatsApp, Número da plataforma | sessões, queda, números | 6, 10c |
| 5 | Leads | Cadastro, importação, status, pediu para sair, leads de anúncios | Leads, Leads de anúncios | — | 7, leads-unit |
| 6 | Campanhas e envio | Criação, antibloqueio, fila, disparos, painéis | Campanhas, Arquivos, Regras de envio, Disparos | motor de disparos | 8a, 8b, 8c |
| 7 | IA de mensagens | Gerar mensagem, Empresa \| IA, chaves e modelos, custos | Empresa \| IA, Inteligência Artificial, Despesas IA | aprendizado | 9a, 9b |
| 8 | Conversas IA (atendimento) | Resposta automática, assumir/devolver, avisos ao usuário | Conversas IA | conversas, avisos, notificações | 10, 10b |
| 9 | Interessados (site) | Chat do site, teste grátis, vendedor IA | Atendimento | interessados | 14b |
| 10 | Relatórios e painéis | Dashboard, relatórios, logs, online | Dashboard, Relatórios, Logs, Online | — | 11, 12, 13 |
| 11 | Comunicação | Avisos, comunicados, suporte, ajuda, app no celular | Avisos, Comunicados, Ajuda | notificações | 12b, 13, 17b |
| 12 | Operação (VPS) | Atualizar, manutenção, backup, voltar versão | — (terminal da VPS) | manutenção | 14 |

## Histórico de ajustes

Cada ajuste fica no módulo do **comportamento que muda para o usuário**; "Toca também" lista os outros módulos mexidos.

| Versão | Data e hora | Módulo | O que mudou | Toca também | Revisão completa? |
|---|---|---|---|---|---|
| v1.183.0 | 09/12/2026 | 3 Leads | Importação inteligente de planilha (#369): leitura por conteúdo, nome com vários telefones, fixo/sem DDD/inválido fora, lista dos não importados e DDD informado pelo usuário; no disparo/IA só o nome. |
| v1.182.0 | 09/12/2026 | 3 IPs / Dashboard | IP da Plataforma com 3 fases (Plataforma, Usuários, Desligado): cadastro na tela IPs, chave com LED no Dashboard do Super Admin e troca aos poucos pelo serviço 24/7 (#368) | Serviço 24/7, financeiro (custo do IP) | não |
| v1.181.1 | 09/12/2026 | 5 Leads | Filtro por qualificação da IA (Quente/Morno/Frio) na Lista e no Funil (#367) | — | não |
| v1.181.0 | 08/12/2026 | 5 Leads | Tela Leads com as abas Lista (faixa de status, chips de pacote, painel do lead) e Funil (colunas por etapa com arrastar e soltar) (#366) | — | não |
| v1.180.0 | 08/12/2026 | 10 Relatórios e painéis | Dashboard do usuário e do Admin da Empresa trocado pelo modelo 1 "painel de números" (período Hoje/7/30 dias, gráfico em linhas) (#365) | — | não |
| v1.179.1 | 08/12/2026 | 10 Relatórios e painéis | Dashboard: ajustes para ficar igual à prévia C (título, fila, legenda do gráfico) (#364) | — | não |
| v1.179.0 | 08/12/2026 | 10 Relatórios e painéis | Central de trabalho para usuário e Admin da Empresa: fila de atendimento, faixa do dia, gráfico de 7 dias em linhas, funil, campanhas, saúde e SDR (#364) | 8 Conversas IA (link Abrir) | não |
| v1.178.1 | 08/12/2026 | 8 Conversas IA (inclui SDR) | SDR: contato LID resolvido pelo número real e log de cada saída silenciosa (#363) | — | não |
| v1.178.0 | 08/12/2026 | 8 Conversas IA (inclui SDR) | IA marca a mensagem do lead como lida antes de responder e "digitando…" proporcional ao texto, com variação (#362) | 6 Campanhas e envio (não mudou) | não |
| v1.177.0 | 08/12/2026 | 8 Conversas IA (inclui SDR) | SDR: tela Conversas IA para acompanhar as conversas e parar/devolver a IA por lead (#361) | — | não |
| v1.176.0 | 07/12/2026 | 8 Conversas IA (inclui SDR) | SDR: limite de respostas da IA por lead por dia configurável (10 a 200, padrão 50), aviso e retomada no dia seguinte (#360) | 6 Campanhas e envio (nenhum) | não |
| v1.175.0 | 07/12/2026 | 8 Conversas IA | Escrever uma mensagem não pausa mais a IA; só Assumir conversa pausa (#359) | — | não |
| v1.174.1 | 07/12/2026 | 6 Campanhas e envio | Nova campanha: a mensagem vermelha do Avançar some assim que o usuário corrige o campo (#358) | — | não |
| v1.174.0 | 07/12/2026 | 6 Campanhas e envio | Inserção de leads nas campanhas: pacotes e leads avulsos juntos, lead que já está em outra campanha fica de fora (caixa para incluir), lista fixada ao Agendar/Iniciar, sem filtro por status; migração `campanha_leads_mistos` (#357) | 5 Leads (pacotes) | não |
| v1.173.0 | 07/12/2026 | 4 WhatsApp (conexão — IPs) | IPs dos WhatsApp: campo Colar dados do fornecedor (ip:porta:usuario:senha, senha com `:`), teste automático ao preencher e resultado no rodapé do popup que continua depois de salvar; IP que falha é salvo como Sem conexão (#356) | — | não |
| v1.160.0 | 07/12/2026 | 3 Planos, venda e pagamento | B1 busca e contagens reais em Pedidos; B2 /api/planos com lista fixa; B3 aviso de PIX manual parado (2 h); B4 remover chave apaga o aviso no Asaas e avisa das assinaturas (#343) | 10 Relatórios e painéis (rotina de 5 min do serviço) | não |
| v1.159.0 | 07/12/2026 | 3 Planos, venda e pagamento | M6: confirmações simultâneas de pedido viram mensagem clara (sem erro técnico); M7: risco do link de renovação aceito (#342) | — | não |
| v1.91.0 | 03/12/2026 | 8 Conversas IA (atendimento) e 9 Empresa \| IA | A IA envia arquivos (PDF, imagem, vídeo) ao lead: cadastrados por produto, só depois de qualificar ou quando o lead pede, trava de 4 mensagens e Morno/Quente, 2 por dia (#250) | sim (`ArquivoProduto`) | não |
| v1.90.3 | 02/12/2026 | 9 Empresa \| IA | Dados da empresa em cartão compacto com Editar dados e Ver ficha da IA em popup, como na prévia aprovada (#246) | — | não |
| v1.90.2 | 02/12/2026 | 7 IA de mensagens e 8 Conversas IA (atendimento) | Script de Atendimento manda no nome do atendente e no jeito de atender; outro nome nos demais campos é ignorado (#249) | — | não |
| v1.90.1 | 02/12/2026 | 9 Empresa \| IA | Lista de Produtos passa para o topo da tela, como na prévia aprovada (#246) | — | não |
| v1.90.0 | 02/12/2026 | 10 Leads de anúncios e 8 Conversas IA (atendimento) | Campo campanha do formulário = nome do produto; ligação ao produto cadastrado; campanha e anúncio valem os dois e a IA pergunta qual; migração `produto_anuncio` (#248) | 9 Empresa \| IA (produtos) | não |
| v1.89.0 | 02/12/2026 | 7 IA de mensagens e 8 Conversas IA (atendimento) | IA do Conversas IA lê por produto (blocos, regra de perguntar o produto, produto do lead, prioridade quando passa do limite), Ficha só com dados da empresa, Testar pergunta por produto (#247) | 9 Empresa \| IA | não |
| v1.88.0 | 02/12/2026 | 9 Empresa \| IA e 6 Campanhas e envio | Produtos no Empresa \| IA (lista, materiais por produto, excluir tudo com confirmação, ver texto lido), produto obrigatório na Nova campanha, produto do lead pela última campanha, migração `produtos_ia` (#246) | 8 Conversas IA, 11 Super Admin (popup Treinamento da IA) | não |
| v1.87.1 | 02/12/2026 | 9 Empresa \| IA (materiais) | Texto colado vale mesmo se o resumo falhar; Testar pergunta lista os materiais não usados (#245) | 8 Conversas IA | não |
| v1.87.0 | 02/12/2026 | 7 IA de mensagens e 8 Conversas IA (atendimento) | IA do Conversas IA lê o texto completo dos materiais (busca de trechos acima de 60 mil letras), resumos até 2.500 palavras, cartão Testar uma pergunta de lead em Empresa \| IA (#244) | 9 Empresa \| IA (materiais) | não |
| v1.86.1 | 02/12/2026 | 8 Conversas IA (atendimento) | Limite do Script de Atendimento sobe de 12.000 para 20.000 caracteres (#243) | — | não |
| v1.86.0 | 02/12/2026 | 8 Conversas IA (atendimento) | Botão Script de Atendimento com popup (Limpar e Salvar) e campo novo `FichaEmpresa.scriptAtendimento` lido pela IA dos leads (#243), migração `script_atendimento` | 7 IA de mensagens (texto-base da conversa) | não |
| v1.85.1 | 02/12/2026 | 8 Empresa e IA (editor de texto) e 6 Campanhas e envio | Editor grande de texto desenhado no body (Salvar não fica coberto), REMOVER nos Termos, fim do texto "Em breve" das camadas (#242); teste `etapa22` corrigido | 12 Operação (Termos) | não |
| v1.85.0 | 02/12/2026 | 6 Campanhas e envio | Antibloqueio Etapa 4D (#241): curva do intervalo e pausa longa (camada 3), início variável da janela e pausa de almoço opcional (camada 9), migração `pausa_almoco_campanha` | 12 Operação (janela de envio) | não |
| v1.84.0 | 02/12/2026 | 6 Campanhas e envio | Antibloqueio Etapa 4C (#240): Camada 11, score de risco em pontos e trava do envio no risco Alto (tela e servidor), sem banco novo | — | não |
| v1.83.0 | 02/12/2026 | 6 Campanhas e envio | Antibloqueio Etapa 4B (#239): variável {origem} (Facebook ou Google, só lead de anúncio) na Camada 7, sem banco novo | 9 Leads de anúncios (origem) | não |
| v1.82.0 | 02/12/2026 | 6 Campanhas e envio | Antibloqueio Etapa 4A (#238): Camada 10 com relatório da lista e confirmação obrigatória de autorização (log e `Campanha.autorizacaoEm`), migração `autorizacao_campanha` | 12 Operação (log) | não |
| v1.81.0 | 02/12/2026 | 6 Campanhas e envio | Antibloqueio Etapa 3C-2 (#237): links alternados com {link} na Camada 6, pendência de {link} sem links, migração `links_campanha` | — | não |
| v1.80.0 | 02/12/2026 | 6 Campanhas e envio | Antibloqueio Etapa 3C-1 (#236): Camada 6 com imagens alternadas (até 4 extras), recusa de imagem idêntica (hash), contagem honesta das camadas 1, 2 e 6, migração `midias_campanha` | 12 Operação (arquivos) | não |
| v1.79.0 | 02/12/2026 | 6 Campanhas e envio | Antibloqueio Etapa 3B-2 (#235): Camada 2 (estruturas e Quebrado em 2 mensagens), limites do número contando mensagens, regra da marca na IA, migração `estrutura_campanha` | 7 IA de mensagens (proibição de citar a plataforma) | não |
| v1.78.0 | 02/12/2026 | 6 Campanhas e envio | Layout da prévia aprovada no Antibloqueio (#234): painel por camada, opções movidas para dentro delas, Prévia real com balões, rodapé com Cancelar campanha e nível Alto/Médio/Baixo; substitui os 3 blocos da seção 9 do prompt | — | não |
| v1.77.1 | 01/12/2026 | 3 Planos, venda e pagamento (Financeiro) e 12 Operação | Impressão sem o fundo da plataforma e cabeçalho da tabela sem "grudar" (#233), em relatórios, manuais e financeiro | 1 Acesso e segurança (relatórios do Super Admin), 12 Operação (ajuda) | não |
| v1.77.0 | 01/12/2026 | 6 Campanhas e envio | Antibloqueio Etapa 3B-1 (#232): Camada 1, lista de versões da mensagem (IA 10 por vez, até 3 gerações, editar/excluir/manual), sorteio sem repetir no envio, migração `versoes_campanha` | 7 IA de mensagens (nova geração de versões) | não |
| v1.76.2 | 01/12/2026 | 11 Comunicação (suporte e interessados) | Envio de arquivos nos chats do suporte e dos interessados: rotas fora do middleware (cópia do corpo se perdia) e manutenção conferida por função única (#231) | 6 Campanhas (função compartilhada), 1 Acesso e segurança (middleware) | não |
| v1.76.1 | 01/12/2026 | 6 Campanhas e envio | Correção do anexo da campanha (#230): a rota de envio saiu do middleware (cópia do corpo se perdia) e confere a manutenção sozinha | 1 Acesso e segurança (middleware), 12 Operação | não |
| v1.76.0 | 01/12/2026 | 6 Campanhas e envio | Antibloqueio Etapa 3A (#229): carimbo de data e hora em linha separada com 3 modelos, 3 frases de cancelamento sorteadas (texto do usuário vale sempre) e REMOVER como palavra de saída | 5 Leads, 8 Conversas IA (palavra de saída) | não |
| v1.57.0 | 30/11/2026 | 3 Planos, venda e pagamento (Roleta) | Roleta dos leads das redes sociais para o Business: endereço da empresa, participantes escolhidos pelo Admin, rodízio em rodadas com sorteio (quem recebe vai para o final da fila), fila de espera e "sem atendimento" após 2 h (#198) | 8 Conversas IA, 6 Campanhas (avisos) | não |
| v1.56.0 | 29/11/2026 | 6 Campanhas e envio | Avisos de início e de fim de campanha pelo WhatsApp que recebe os avisos, ligados na tela Avisos (#197) | 12 Operação (migração) | não |
| v1.55.0 | 29/11/2026 | 1 Acesso e segurança (login) | Botão de tema alterna o login entre a tela verde e a variação azul (#196) | — | não |
| v1.52.0–v1.54.2 | 28/11/2026 | 3 Planos, venda e pagamento | Menu de categorias do popup Planos no modelo do dono, pulso de cometa no menu do login, no plano em destaque e na aba escolhida, Sobre editável, nome Envios e Redes Sociais Individual com 1 usuário (#186–#195) | 1 Acesso e segurança (login) | não |
| v1.50.0–v1.51.0 | 28/11/2026 | 3 Planos, venda e pagamento | Planos em 4 categorias (Individual, Business, Redes Sociais, Redes Sociais + Envios), nome Business no lugar de Empresarial, planos de Redes Sociais sem disparos e upgrade (#183–#185) | 6 Campanhas, 2 Contas e usuários | não |
| v1.49.3 | 28/11/2026 | 11 Comunicação (Fale conosco) | Correção: a IA do Fale conosco passa a seguir o script do dono e o material comercial (texto-base próprio do consultor); o teste mostra o que a IA recebeu (#179) | — | não |
| v1.49.2 | 27/11/2026 | 11 Comunicação (Fale conosco) | Script do Fale conosco (Empresa | IA), material comercial e planos com promoções como cadastradas para a IA do chat da tela de Planos (#178) | 3 Planos, 12 Operação (migração) | não |
| v1.49.1 | 27/11/2026 | 11 Comunicação (suporte) | Atendimentos do suporte numerados: a tela limpa ao encerrar, a próxima mensagem abre um atendimento novo (a IA começa do zero), "Atendimentos anteriores" só leitura para o Super Admin; nada apagado (#177) | 12 Operação (migração) | não |
| v1.49.0 | 27/11/2026 | 12 Operação (VPS) | Rotação de segredos de baixo impacto com desfazer automático; auditoria semanal de dependências (deepmerge-ts corrigido) e ensaio mensal do desastre (#175) | 1 Acesso e segurança (segredos), Prisma/dependências | não |
| v1.48.3 | 27/11/2026 | 12 Operação (VPS) | SSH só com chave: cadastro seguro da chave pública, travar com prova de login real e desfazer automático, diagnóstico da configuração efetiva (#174) | 1 Acesso e segurança | não |
| v1.48.2 | 27/11/2026 | 12 Operação (VPS) | Cópia do backup fora da VPS no Backblaze B2: criptografada na VPS, imutável, conferida por hash, com aviso no vigia, `--baixar` e roteiro de desastre (#173) | 1 Acesso e segurança (senhas de criptografia) | não |
| v1.48.1 | 27/11/2026 | 12 Operação (VPS) | Rotação de logs com o logrotate do sistema (logs do FilaPro e do pm2, journal limitado), permissão 600 e conferência no diagnóstico (#172) | — | não |
| v1.48.0 | 27/11/2026 | 12 Operação (VPS) | Avisos automáticos por e-mail (backup parado, teste de restauração, disco, memória, reinício pendente, relógio, certificado) via `vigia-vps.sh` a cada 15 min, e monitor externo (`/api/monitor?t=TOKEN`); reinício controlado documentado (#171) | 1 Acesso e segurança (e-mails aos Super Admins, `AlertaServico`) | não |
| v1.47.6 | 27/11/2026 | 12 Operação (VPS) | Restauração segura (`restaurar-backup.sh`: restaura num banco temporário, confere, pede RESTAURAR, guarda o banco antigo e devolve se a migração falhar) e teste de restauração semanal; `voltar-versao.sh` sem `dropdb` (#170) | 1 Acesso e segurança (backup dos dados) | não |
| v1.47.3 | 27/11/2026 13:00 | 12 Operação (VPS) | Backup completo em camadas: banco + arquivos enviados + chaves criptografadas; dumps do banco a cada 6 h; retenção 14 diários, 8 semanais, 6 mensais; arquivos 600 e conferência de cada peça; diagnóstico e rotinas ajustados (#169) | 1 Acesso e segurança (chaves), 4 WhatsApp (login guardado no banco) | não |
| v1.47.1 | 27/11/2026 12:00 | 12 Operação (VPS) | `deploy/diagnostico-vps.sh`: diagnóstico somente leitura da VPS (sistema, relógio, serviços, backup, arquivos, .env só os nomes, banco, aplicação, logs) (#168) | — | não |
| v1.47.0 | 27/11/2026 11:00 | 1 Acesso e segurança | **Revisão concluída (S1 a S10, decisões #157 a #166):** 14 testes de ponta a ponta e 13 unitários passando; pendente só a limpeza da senha temporária (S9 Fase 3, 8 dias ou mais depois da v1.46.9) (#167) | — | não |
| v1.47.0 | 27/11/2026 10:00 | 1 Acesso e segurança | S7: verificação em duas etapas opcional para Admin da Empresa, Individual e Usuário (menu Segurança, convite ao dono); redefinir a verificação de quem perdeu o celular (Admin/Super Admin); aviso por e-mail no congelamento (#166) | 2 Contas e usuários (menu e telas de gestão) | não |
| v1.46.9 | 27/11/2026 09:00 | 1 Acesso e segurança | S9 Fase 2: conta nova, usuário criado e Resetar/Reenviar acesso por link de uso único (7 dias); redefinir invalida a senha atual e encerra sessões; login de conta sem senha com o mesmo tempo (#165) | 2 Contas e usuários, 3 Planos (compra e teste grátis) | não |
| v1.46.8 | 27/11/2026 08:00 | 1 Acesso e segurança | S9 Fase 1: "Esqueci minha senha" envia link de uso único (30 min, hash no banco, código no fragmento); definir a senha encerra sessões e desfaz bloqueios; tela /definir-senha; 3 frases do painel de recuperação do login (#164) | 2 Contas e usuários (primeiro acesso) | não |
| v1.46.7 | 27/11/2026 07:00 | 1 Acesso e segurança | S8: endereço de internet = última entrada do X-Forwarded-For (Caddy define); IPv6 pelo bloco /64; teto de 20 mil chaves em memória; Caddyfile com header_up explícito (#163) | 12 Operação (VPS: Caddyfile) | não |
| v1.46.6 | 27/11/2026 06:00 | 1 Acesso e segurança | S3: rotas de arquivos, suporte, comunicados, manual e rotas do Super Admin conferem sessão, primeiro acesso e situação da conta (`sessaoDaRota`); cobrança automática recusa primeiro acesso e bloqueado (#162) | 3 Planos (cobrança automática), 11 Comunicação | não |
| v1.46.5 | 27/11/2026 05:00 | 1 Acesso e segurança | S6: código do app autenticador vale uma vez (atômico); código de recuperação de uso único mesmo simultâneo; 10 códigos errados congelam o código de 6 dígitos (recuperação segue valendo) com alerta ao Super Admin (#161) | — | não |
| v1.46.4 | 27/11/2026 04:00 | 1 Acesso e segurança | S5: bloqueio por e-mail + endereço (só quem errou); proteção da conta com 30 erros de vários endereços; senha temporária do e-mail sempre entra; recuperação 3/h e 10 min; e-mail de aviso ao dono (#160) | 2 Contas e usuários (primeiro acesso) | não |
| v1.46.3 | 27/11/2026 03:00 | 1 Acesso e segurança | S4: login com o mesmo tempo e as mesmas respostas para e-mail com ou sem conta; bloqueio por tentativas igual para qualquer e-mail; recuperação responde na hora; limite de 5/h nas respostas "e-mail já existe" da compra (#159) | 3 Planos (compra) | não |
| v1.46.2 | 27/11/2026 02:10 | 1 Acesso e segurança | S2: conta vencida, inativa ou bloqueada pausa campanhas e IA no serviço 24/7 (volta sozinha); sem avisos; sessões e notificações encerradas ao inativar/bloquear; limpeza de sessões vencidas (#158) | 2 Contas e usuários, 6 Campanhas e envio, 8 Conversas IA, 3 Planos (estorno e renovação) | não |
| v1.46.1 | 27/11/2026 01:15 | 1 Acesso e segurança | S1: trocar senha só no primeiro acesso; senha nova diferente da temporária; sessões antigas encerradas e token novo; e-mail de aviso e Logs; sessão de primeiro acesso de 30 min (#157) | 2 Contas e usuários (primeiro acesso) | não |
| v1.46.0 | 27/11/2026 00:30 | 11 Comunicação | Suporte: atendimento encerrado após 10 min de inatividade do cliente (selo "Encerrada", reabre ao escrever; nunca encerra com o cliente esperando o atendente) (#156) | 9 Interessados (Atendimento) | não |
| v1.45.4 | 26/11/2026 23:59 | 4 WhatsApp (conexão) | Revisão concluída (B1–B5): tela só consulta com a aba visível; "Conectado desde" mantém a data e mostra "Última reconexão"; chaves do WhatsApp medidas por semana; guardar o login com 3 tentativas; intervalo mínimo no Conectar/Tentar agora (#155) | 10 Relatórios e painéis (Logs) | **sim** |
| v1.45.3 | 26/11/2026 23:00 | 4 WhatsApp (conexão) | Porteiro das aberturas automáticas (2 por vez, 1,5 s entre elas), ordem plataforma → campanha em andamento → demais, variação de ±25% no intervalo e serviço que sobe na hora (M5) | 12 Operação (VPS) | não |
| v1.45.2 | 26/11/2026 22:00 | 4 WhatsApp (conexão) | Logs: uma linha por queda na volta (hora, motivo com código, tempo fora, tentativas), linhas extras aos 3 min e 2 h, e "reconectado depois do reinício do serviço" separado (M4) | 10 Relatórios e painéis (Logs) | não |
| v1.45.1 | 26/11/2026 21:00 | 4 WhatsApp (conexão) | Número já conectado em outro espaço: a conexão nova é recusada (a antiga segue); números já repetidos só nos Logs do Super Admin (M3) | 2 Contas e usuários, 10 Relatórios e painéis (Logs) | não |
| v1.45.0 | 26/11/2026 20:00 | 4 WhatsApp (conexão) | Serviço 24/7 fora do ar: selo "Serviço fora do ar" na tela (botões e QR desativados) e e-mail ao Super Admin (3 min sem sinal e na volta), vigia a cada 5 min na VPS (M2) | 12 Operação (VPS) | não |
| v1.44.1 | 26/11/2026 19:10 | 12 Operação (VPS) | `atualizar.sh` e `voltar-versao.sh`: apagam os tipos velhos antes do build; tentativa repetida mantém o ponto de volta e o backup da 1ª (#150) | — | não |
| v1.44.0 | 26/11/2026 18:30 | 7 IA de mensagens | Semáforo (verde/amarelo/vermelho) e chaves liga/desliga dos 4 pontos de IA (Leads, Campanhas, Suporte, Visitante); avisos de mudança; religar atende quem esperou (#149) | 8 Conversas IA, 9 Interessados, 10 Relatórios e painéis (Dashboard), 11 Comunicação | não |
| v1.43.0 | 26/11/2026 17:00 | 11 Comunicação | Orientações do suporte (texto do Super Admin lido só pela IA do suporte) e caixa "Testar uma pergunta" na tela Empresa \| IA (#148) | 7 IA de mensagens | não |
| v1.42.1 | 26/11/2026 16:00 | 2 Contas e usuários | Quadrinho do selo de vencimento fecha ao clicar fora ou com Esc (#147) | 3 Planos (upgrade) | não |
| v1.42.0 | 26/11/2026 15:30 | 11 Comunicação | IA responde o suporte dos clientes (chave geral desligada por padrão); passa para o atendente em assunto sensível, arquivo, pedido ou dúvida; limite de 20/dia (#146) | 7 IA de mensagens, 9 Interessados (Atendimento) | não |
| v1.41.15 | 26/11/2026 14:50 | 11 Comunicação | Atendimento (suporte): cabeçalho da conversa e caixa de escrever fixos; só as mensagens rolam; abre na mais recente | 9 Interessados (aba do Atendimento) | não |
| v1.41.14 | 26/11/2026 14:20 | 4 WhatsApp (conexão) | Falha ao abrir a conexão agenda nova tentativa, mostra o motivo e nunca apaga o login; Logs só com a 1ª falha e a recuperação (M1) | — | não |
| v1.41.13 | 26/11/2026 05:40 | 4 WhatsApp (conexão) | Número da plataforma: fila com cadência 5–10 s, limite de 200/dia, prioridade e validade de 6 h; alerta de queda ao Super Admin por celular e e-mail (A7) | 3 Planos (renovação), 9 Interessados, 11 Comunicação, 1 Acesso (alertas de segurança) | não |
| v1.41.12 | 26/11/2026 04:30 | 4 WhatsApp (conexão) | Aviso de número caído: 3 min fora, na volta, 2 h (selo "Com problema") e desconexão de vez com o motivo; cópia ao Admin da Empresa (A6) | 9 Avisos | não |
| v1.41.11 | 26/11/2026 01:03 | 4 WhatsApp (conexão) | Chip diferente no mesmo espaço recomeça o aquecimento; o mesmo chip mantém (A5) | 6 Campanhas e envio | não |
| v1.41.10 | 26/11/2026 00:53 | 4 WhatsApp (conexão) | Número que saiu do plano: o serviço não religa nem conecta; sai do WhatsApp e mantém as conversas (A4) | 3 Planos (renovação) | não |
| v1.41.9 | 25/11/2026 23:30 | 4 WhatsApp (conexão) | Estado "Reconectando…": quando caiu, tentativa, próxima; "Tentar agora" sem apagar o login (A2) | — | não |
| v1.41.8 | 25/11/2026 23:13 | 4 WhatsApp (conexão) | Usuário excluído: WhatsApp desconectado; o serviço nunca recria nem religa número sem dono (A3) | 2 Contas e usuários | não |
| v1.41.7 | 25/11/2026 19:27 | 11 Comunicação | Ícone do atendente (suporte) ao lado do Sair, que ficou menor | 2 Contas e usuários (menu), 8 Conversas IA | não |
| v1.41.6 | 25/11/2026 19:08 | 8 Conversas IA | Tela: só a lista e as mensagens rolam; busca, cabeçalho da conversa e caixa de escrever fixos | — | não |
| v1.41.5 | 25/11/2026 18:28 | 4 WhatsApp (conexão) | API do serviço 24/7 só por dentro da VPS; pela internet só /saude (M5) | 12 Operação (VPS) | não |
| v1.41.4 | 25/11/2026 18:22 | 4 WhatsApp (conexão) | Um serviço 24/7 por vez; "aberto em outro lugar" mantém o login; porta única por número (C2 e A1) | 12 Operação (VPS) | não |
| v1.41.3 | 25/11/2026 15:50 | 11 Comunicação | Ajuda → Módulos e revisões (só Super Admin) | — | não |
| v1.41.3 | 25/11/2026 15:50 | 1 Acesso e segurança | Cada tela confere quem pode abrir (falha C1 da auditoria do Módulo 4) | todos (trava em todas as telas); 4 em especial | não |
| v1.41.2 | 25/11/2026 13:31 | 8 Conversas IA | Resposta no endereço de onde o lead escreveu (contatos LID) | 4 WhatsApp | não |
| v1.41.1 | 25/11/2026 12:02 | 6 Campanhas e envio | A mesma campanha nunca sai duas vezes; abre Em andamento depois de iniciar | — | não |
| v1.41.0 | 25/11/2026 02:31 | 8 Conversas IA | IA responde sempre e mais rápido; tentativas, texto reserva, "não sei" não pausa | 4 WhatsApp, 5 Leads | não |

## Como cada módulo é revisado

1. **Mapa** — o que o módulo faz, telas, botões e regras (com as decisões aprovadas), em linguagem simples.
2. **Auditoria** — código comparado com as decisões; falhas classificadas em CRÍTICA / ALTA / MÉDIA / BAIXA.
3. **Respostas do dono** — perguntas com sugestão.
4. **Correções** — um passo por vez, com prévia, teste e versão.
5. **Ficha do módulo** (`docs/modulos/<nome>.md`) — funcionamento, regras, testes e pendências; base da próxima revisão.
6. **Encerramento** — revisão completa concluída: status 🟢 Revisado com data, hora e versão.
