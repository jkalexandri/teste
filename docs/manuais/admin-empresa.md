# Manual do Admin da Empresa — FilaPro Leads

Este manual é para o **administrador de uma empresa** no plano **Business**. O Admin **não envia mensagens**: ele cria e
cuida dos usuários (que enviam), acompanha os resultados da equipe, ensina a IA sobre a empresa e define as regras de envio.

Para o passo a passo do que os usuários fazem (campanhas, conversas, WhatsApp), veja o **Manual do Usuário**.

## Primeiro acesso

1. Depois da compra, você recebe por e-mail um **link para criar a sua senha** (vale 7 dias e só pode ser usado uma vez).
2. Abra o link e crie a sua senha (12 caracteres ou mais, com maiúscula, minúscula, número e caractere especial) —
   ou use **Gerar senha forte** e **Copiar senha**.
3. Abra **filaproleads.com.br**, escolha **Módulo Business** e entre com o e-mail e a senha que você criou.
   Se o link expirar, use **Esqueci minha senha** na tela de login.

## Dashboard

Mostra os números somados da empresa: leads, enviados hoje, fila, bloqueados 24h e qualificados pela IA, e o resumo por usuário
(sem contar o Admin).

![Dashboard do Admin](prints/a-dashboard.png)

### Disparos do período e pacote extra

Se o plano da empresa tem **quantidade de disparos por período**, o Dashboard mostra o saldo **da empresa** (todos os usuários usam o
mesmo): usados, total e quantos restam. Contam só as mensagens de campanha enviadas com sucesso.

- Quando o saldo acaba, as campanhas de todos os usuários **pausam com aviso**; a IA continua atendendo.
- **Comprar pacote:** escolha a quantidade de pacotes e pague o PIX. Quando o pagamento é confirmado, o saldo aumenta e as campanhas
  pausadas por falta de saldo voltam sozinhas. Só o Admin compra.
- O saldo (inclusive o dos pacotes) **zera na renovação**.

## Usuários

Menu **Usuários**: quem envia as mensagens pela empresa.

![Usuários](prints/a-usuarios.png)

- **Novo usuário:** nome, e-mail, WhatsApp, **permissões** e **limite de leads**. Um link para criar a senha vai sozinho por e-mail (vale 7 dias).
- **Permissão "SDR":** libera para o usuário o módulo de reativação de leads (item **SDR** no menu). Vem desmarcada em novos usuários; só funciona se a conta contratou o SDR.
- **Vagas:** o seu plano define quantos usuários a empresa pode ter. O Admin não conta no limite.
- **Permissões** (o que cada usuário vê): Leads, Campanhas, Conversas IA, Arquivos e Atendimento IA. Dashboard, WhatsApp, Avisos e Ajuda
  ficam sempre liberados.
- **Limite de leads:** um máximo por usuário (dentro do limite da empresa) ou ilimitado.
- **Redefinir verificação:** aparece nos usuários que usam a verificação em duas etapas (chip **2 etapas**). Use só se a pessoa perdeu o celular e os códigos de recuperação e você **confirmou quem ela é por outro canal**: a verificação dela é desativada, as sessões saem, ela é avisada por e-mail e volta a entrar só com a senha.
- **Resetar senha:** **redefine o acesso** do usuário: a senha atual deixa de valer, as sessões dele são encerradas e um link para criar a nova senha é enviado por e-mail. Quem ainda não criou a senha aparece como **Aguardando criar a senha**.
- **Senha provisória:** gera uma senha pelo sistema e envia **só por e-mail** ao usuário (você não a vê). Vale 24 horas, a senha atual deixa de valer, as sessões caem e a pessoa cria a definitiva ao entrar. **Trocar e-mail:** edite o usuário; as sessões dele caem e o e-mail antigo recebe um aviso.
- **Desativar:** o usuário não entra mais e a vaga é liberada. **Reativar** só com vaga disponível.
- **Excluir:** antes, você escolhe para qual usuário os **leads passam**.

## Leads da equipe

Menu **Leads**: você vê os leads de **todos os usuários**, com a coluna **Usuário**.

![Leads da empresa](prints/a-leads.png)

- Pode cadastrar e importar leads **escolhendo o dono** (o usuário que vai atender).
- Pode editar nome e telefone, mudar o status e **inativar/reativar**.
- Pode **excluir** lead (pede confirmação e fica no Log). O usuário da equipe só inativa.
- Marque vários leads (ou **todos da página**) e use **Inativar**, **Reativar** ou **Mudar status…** de uma vez (até 200). Quem pediu para sair só volta com confirmação.
- **Exportar CSV** baixa a lista com os filtros da tela (inclui o pacote).
- Todo lead fica em um **pacote de leads**: ao cadastrar ou importar, escolha o usuário dono e **crie um pacote novo ou use um existente** (obrigatório). Em **Pacotes de leads** você vê, renomeia e exclui (vazios) os pacotes de todos os usuários, e move leads com **Mover para pacote…** (só entre pacotes do mesmo usuário).
- O mesmo telefone não se repete na empresa: fica com quem cadastrou primeiro.

## Todos os disparos

Os envios e campanhas de todos os usuários da empresa, com a **saúde do número** de cada um.

![Todos os disparos](prints/a-todos-disparos.png)

## Conversas IA (somente leitura)

Você vê as conversas de **todos os usuários**, com quem é o dono de cada uma, mas **não responde** (o Admin não envia mensagens).

![Conversas IA do Admin](prints/a-conversas.png)

## Atendimento IA (só o Admin altera)

Tudo o que a IA usa para atender fica no grupo **Atendimento IA** do menu. O mesmo conhecimento vale para todos os usuários. A IA atende com **uma recepcionista para a empresa toda** e **um atendimento para cada produto** (o organograma completo está no Manual do Usuário, seção *Atendimento IA*).

- **Dados da empresa:** nome, endereço, telefone, WhatsApp e atividade (**Editar dados**) e **Ver ficha da IA**.
- **Máximo de respostas da IA por conversa, por dia** (em *Editar dados*): de 10 a 200 (padrão 30). Ao chegar no limite a IA para de responder aquele lead e você recebe um aviso; ela **volta sozinha no dia seguinte** (Brasília) ou assim que você aumentar o limite. Conversas que você assumiu não voltam sozinhas: use **Devolver para a IA**.
- **Recepção:** o **script da recepção** (antes era o *Script de Atendimento* das Conversas IA), com **Salvar**, **Voltar ao anterior** e **Script padrão** (coloca na caixa o texto padrão do FilaPro; troque os textos entre colchetes e salve; só funciona depois que o FilaPro define o texto padrão). Também fica aqui o **Como qualificar os leads** (opcional; em branco, a IA usa interesse, prazo e orçamento; o **Texto sugestão** preenche um roteiro pronto; até 12.000 caracteres).
- **Produtos:** cada produto tem as abas **Script** (vazio = usa o da recepção), **Apelidos** (outros nomes que o lead pode usar), **Materiais** e **Arquivos** (o que a IA pode enviar ao lead).
- **Materiais:** link ou site (até 20 páginas), texto, imagem JPG/PNG (até 5 MB) ou PDF (até 20 MB / 100 páginas). A IA lê e monta a **Ficha da IA**. **Esquecer** um material: a ficha é refeita sem ele. **Ler de novo:** relê um site que mudou. O plano pode ter limite de **materiais por período** e de **páginas por mês**. Ao usar "Esquecer", a vaga não volta; o contador zera na renovação.
- **Testar atendimento:** mostra onde o lead seria atendido (recepção ou produto) e a resposta da IA.
- **Aviso "Lead sem produto":** quando nenhum produto serve ao lead, a recepcionista pergunta o perfil e você recebe o aviso (liga e desliga em **Avisos**).

## Estilo de conversa (IA mais humana)

Em **Atendimento IA > Estilo de conversa** você ensina a IA do **Conversas IA** a falar do seu jeito.

- **Tamanho das respostas:** Normal (1 a 3 frases) ou Curta (até 2 frases).
- **Frases que a IA nunca deve usar:** uma por linha. O botão **Usar a lista sugerida** traz as mais comuns de robô ("Como posso ajudar?", "Fico à disposição"…).
- **Exemplos de conversas que deram certo:** cole de 3 a 10 trocas reais do seu melhor atendente. A IA imita o tom e o ritmo, mas não copia preços nem dados.
- Clique em **Salvar estilo** e use **Testar o estilo** para ver uma resposta. Se a IA escapar e usar uma frase proibida, a tela avisa: reforce nos exemplos ou no script.
- Vale para os leads do Conversas IA. Não muda os fatos (preço, prazo), que vêm da ficha, dos materiais e do script. Não vale para o SDR.

## Configurações (janela de envio)

Menu **Configurações**: o horário em que os usuários podem disparar campanhas (segunda a sábado, sem feriados), dentro da faixa
permitida pela plataforma.

![Configurações](prints/a-configuracoes.png)

## Avisos

Menu **Avisos**: cadastre o seu WhatsApp para receber os avisos de **todos os usuários** da empresa (lead Quente, lead de anúncio,
lead respondeu), com o nome do usuário na frente. Também dá para receber no celular, pelo app (veja o Manual do Usuário).

## Logs

Menu **Logs**: o histórico dos últimos 90 dias da empresa — entradas no sistema, senhas erradas e bloqueios, usuários criados ou
alterados, leads cadastrados ou alterados, campanhas iniciadas, pausadas ou canceladas, e WhatsApp conectado ou desconectado.
Filtre por usuário, tipo e período.

No tipo **WhatsApp**, cada queda de um número vira uma linha (quando voltou, quando e por que caiu, quanto ficou fora e as tentativas); quedas longas ganham uma linha extra aos 3 minutos e às 2 horas, e o reinício do serviço aparece como "reconectado depois do reinício do serviço".

![Logs](prints/a-logs.png)

## Suporte e mensagens do FilaPro Leads

- **Ícone do atendente** (verde, ao lado do botão Sair; no celular, no canto de baixo): chat em tempo real com o suporte, com imagem ou PDF. Se o suporte chamar, o chat abre
  sozinho. Você **não vê** as conversas dos seus usuários com o suporte (cada um vê só a própria).
- **Mensagens no centro da tela:** avisos do FilaPro Leads; leia e clique em **OK**.

## Sistema em atualização

Durante uma atualização aparece a tela **"Sistema em atualização"** (alguns minutos) para você e para os usuários. As campanhas
param e continuam depois, sem perder nem repetir envios.

## Plano e renovação

- O menu **Empresas** mostra o pacote, o vencimento e os usuários da empresa.
- **10 dias** e **3 dias** antes do vencimento você recebe por e-mail (e WhatsApp) o **link de renovação**, onde pode manter ou trocar
  o plano. O pagamento é por PIX, cartão (planos trimestrais e anuais em até 6x) ou boleto, informando o CPF/CNPJ de quem paga.
- No pagamento você escolhe o **Prazo**: 1, 3, 6 ou 12 meses de uma vez (o Super Admin pode dar desconto nos prazos maiores). Vale na compra,
  na renovação, no upgrade e no SDR. No cartão com cobrança automática, a cobrança passa a ser no ciclo escolhido.
- Nos planos com pacotes (ex.: Padrão 10, 20… 50 usuários) você escolhe a quantidade **no cartão do plano**; o preço muda na hora.
  Disparos e limite de leads acompanham a quantidade. Usuários a mais só na renovação (ou pelo suporte).
- Se renovar com **menos usuários** do que tem, os mais recentes ficam **bloqueados**; você escolhe em Usuários quem reativar,
  dentro do limite.
- Também dá para renovar pelo botão **Planos** da tela de login, usando o seu e-mail de acesso.
- **Fazer upgrade quando quiser:** toque no selo **Expira em X dias** no topo → **Fazer upgrade**. Escolha um plano igual ou maior
  (ou mais usuários) e pague ali mesmo. Você paga o valor cheio; os dias que faltavam são somados e, entre planos por disparo, os
  disparos que sobraram passam para o novo período. Plano menor, só na renovação.
- **Cobrança automática no cartão:** ao pagar com **Cartão**, a opção **Cobrar automaticamente a cada período** vem marcada (planos
  mensais, trimestrais, semestrais e anuais; sempre à vista). O cartão fica guardado no Asaas e é cobrado sozinho no dia do vencimento;
  o acesso renova sem você fazer nada. Com ela ligada, o selo do topo mostra **Renova em X dias**: toque nele para ver a data e, se
  quiser, **Desligar cobrança automática** (o acesso continua até o vencimento). Se o plano já venceu e você não consegue entrar, use o **link de desligar** que vai no aviso de e-mail/WhatsApp (ou a página de renovação, que mostra o mesmo link). Você recebe um aviso 3 dias antes de cada cobrança.
- Venceu sem renovar: os usuários deixam de entrar, mas os dados ficam guardados.

## Perguntas frequentes

**Um usuário saiu da empresa. O que faço?**
Desative (libera a vaga) ou exclua transferindo os leads para outro usuário.
- Ao excluir, o **WhatsApp do usuário é desconectado** do FilaPro Leads (fica registrado em Logs).

**Por que não consigo enviar campanhas?**
O Admin não envia: crie um usuário para você mesmo, se quiser enviar.

**Posso ver o que a IA respondeu para um lead?**
Sim, em **Conversas IA** (somente leitura).

## Segurança (verificação em duas etapas)

No menu **Segurança** você protege a sua conta: além da senha, o login passa a pedir o **código de 6 dígitos** do app autenticador (Google Authenticator, Microsoft Authenticator ou Authy). É **opcional e recomendado** para o Admin da Empresa, que vê os dados de todos os usuários.

1. **Ativar** → leia o QR Code com o app → digite o código em **Confirmar e ativar**.
2. Guarde os **10 códigos de recuperação** fora do celular: cada um entra uma vez se você perder o celular.

Cada código do app vale uma vez; 10 erros em 15 minutos bloqueiam o código por 15 minutos (os códigos de recuperação continuam funcionando) e você recebe um e-mail. Esqueci minha senha **não dispensa** o código. Se perder o celular **e** os códigos, peça ao suporte para redefinir.

## Roleta (leads das redes sociais)

Disponível nos planos **Business com Redes Sociais**. Em **Roleta**: (1) gere o **endereço da empresa** e coloque-o no Google Ads e no Facebook/Instagram (pelo Make ou Zapier); (2) **marque quem participa** e salve — quem entra agora vai para o final da fila; (3) acompanhe a **fila de espera** e as **últimas entregas**. Cada lead vai para **um** participante, em rodízio: quem recebe sai do sorteio até todos receberem. Só recebe quem está **logado** (usou o sistema nos últimos 2 minutos) e com o **WhatsApp conectado**; quem está fora mantém a vez. A IA atende e qualifica o lead pelo WhatsApp de quem o recebeu. Se ninguém estiver disponível por mais de **2 horas**, o lead é marcado como **"sem atendimento"** e você recebe um aviso; ele sai da fila assim que alguém ficar disponível.

## Fundo animado no tema escuro (v1.62.0)

No **tema escuro** (botão lua/sol do topo), todas as telas ganham um fundo animado em azul, o mesmo do login. No tema claro nada muda.

## SDR (reativação de leads)
- O item **SDR** do menu fica com cadeado se o SDR não foi contratado. Clique nele para ver o preço e **Contratar**; só o dono da conta (Admin da Empresa) contrata e renova.
- Vale **30 dias** a partir do pagamento, separado do plano principal. Você recebe e-mail 10 e 3 dias antes de vencer.
- Se o plano principal vencer, só o SDR continua liberado (os outros itens ficam com cadeado e, ao clicar, abrem os planos).

- **Seu nome:** em **Segurança**, o campo "Seu nome" permite alterar o seu nome. O e-mail de acesso não muda.

### Conversas IA do SDR
- Item **Conversas IA** no fim do menu do SDR: mostra as conversas da IA com os leads (lista à esquerda, conversa à direita, atualiza sozinha). É só para acompanhar, não há caixa de escrever.
- **Assumir conversa** para a IA naquele lead (nem responde, nem faz retorno de 48 h); continue pelo seu WhatsApp. **Devolver para a IA** a religa. O botão **IA pausada** filtra as conversas paradas.
- O dono da conta vê e pausa todas; o membro da equipe só as dos leads que estão com ele.

### Scripts e Simulador do SDR
- **Scripts** (menu SDR → Reativação): **+ Novo script**, dê um nome, cole o texto (ou **Importar .txt**) e salve. O limite é de 30.000 caracteres e o texto fica exatamente como colado. Todo script novo nasce **Inativo**.
- Na lista: **Editar**, **Testar Script**, **Ativar/Inativar**, **Duplicar** (cria "Cópia de …") e **Arquivar** (marque "Mostrar arquivados" para ver ou desarquivar).
- **Simulador:** escolha o script, clique **Preencher exemplo** (ou preencha o lead e até 5 opções) e **Iniciar teste**. Responda como se fosse o cliente. **Simular outro dia** mostra como a IA retoma a conversa. Nada vai para o WhatsApp e a conversa não é salva.
- Quando gostar do resultado, clique **Aprovar script**. Só scripts ativos aparecem ao criar Ações. Se editar o script depois, teste de novo para poder ativá-lo.
- A equipe não vê Scripts nem Simulador: só o dono da conta (você) cuida deles.

### WhatsApp do SDR
- **WhatsApp do SDR** (menu SDR): clique em **Conectar** e leia o QR Code com um chip **dedicado ao SDR**. Ele não pode ser o mesmo número usado no FilaPro e não conta no limite de números do plano. Se o número cair, o envio pausa sozinho e volta quando reconectar.

### Como o SDR envia
- O 1º contato e o retorno de 48 h terminam com uma frase de saída ("responda SAIR"), escolhida entre 3 modelos. Quem responde SAIR ou "não quero mais" sai da Ação. Isso reduz denúncias.
- Depois de conectar o WhatsApp do SDR e **iniciar uma Ação**, o envio é automático: 1 contato por vez, no horário e intervalo da Ação, de segunda a sábado e fora de feriados. Números novos respeitam o aquecimento (poucos envios por dia nas primeiras semanas).
- Sem resposta em 48 horas, a IA chama de novo (sem limite de tentativas). Quem pede para sair fica "Sem interesse"; quem demonstra interesse fica "Interessado" e a IA para.
- Se o WhatsApp do SDR cair, o envio pausa e volta sozinho.

### Treinamento da IA do SDR (v1.134.0)
- Em **SDR > Treinamento da IA** você cadastra os **produtos** que a IA do SDR pode apresentar e os materiais de cada um (link, texto, imagem, PDF). Pode **copiar** um produto já treinado no FilaPro Leads. É um treinamento só do SDR.
- A IA começa pelo produto mais parecido com o do lead e troca de produto conforme percebe a preferência do cliente.
- Sem nenhum produto treinado, o SDR não contata ninguém.
- **Máximo de respostas da IA por lead, por dia** (de 10 a 200, padrão 50): ao chegar no limite a IA para de responder aquele lead, você recebe um aviso e ela **volta sozinha no dia seguinte** e responde quem ficou esperando.
- Em **SDR > Leads**, use **Adicionar leads** (planilha ou um lead) para colocar leads direto na **Ação padrão** e o resgate começa sozinho.

### Leads frios para o SDR (v1.133.0)
- Em **SDR > Configurações** você liga/desliga o envio automático (padrão: ligado, **120 horas** sem retorno), ajusta as horas e escolhe a **Ação padrão** que recebe os leads. Sem Ação padrão nada é enviado.
- Qualquer usuário pode usar **Enviar ao SDR** na lista de Leads. O lead sai do FilaPro Leads com o histórico e só volta se o SDR o resgatar.

### Roleta SDR (extinta na v1.132.0)
- A Roleta SDR não existe mais: o lead resgatado é entregue pela **Roleta** do FilaPro Leads (Configurações > Roleta).
- **Novo (v1.131.0):** o lead que a IA do SDR qualifica como interessado **sai do SDR e é entregue pela Roleta do FilaPro Leads** (a mesma lista de participantes das redes sociais), indo para a **Conversas IA** de quem a Roleta escolher. O SDR avisa o lead que um consultor vai chamar de outro número (texto editável no passo 4 da Ação). No SDR o lead fica como **Transferido ao FilaPro**.
- Em **Roleta SDR** você marca quem da equipe recebe os leads que a IA classificou como **interessados** (só aparece para marcar quem tem a permissão **SDR**, liberada em Usuários).
- A entrega é em rodízio entre quem está **logado**; quem recebe vai para o final da fila. Sem participantes, o lead fica com você.
- Se ninguém estiver logado por 2 horas, você recebe um aviso; o lead continua na fila.

### Leads do SDR e resultado
- Em **Leads** (menu SDR) você vê todos os leads das suas Ações; filtre por status, Ação ou responsável. Clique no nome para abrir a **ficha**: dados, conversa da IA (só leitura) e **Abrir no WhatsApp**.
- Marque **Comprou** ou **Sem interesse** (com observação opcional) em qualquer lead. Só você pode **Desfazer** um resultado marcado à mão (o lead volta a Interessado). Quem comprou ou ficou sem interesse não recebe mais contato.
- Depois que o lead fica interessado, a IA para e quem atende é o responsável, pelo WhatsApp dele.

### Painel e Fila de envio do SDR
- **Painel** (menu SDR): escolha **Hoje, 7 dias, 30 dias ou Tudo**. O funil mostra quantos leads foram **contatados**, **responderam**, ficaram **interessados** e **compraram**, com as taxas. Abaixo, a situação atual por status e a tabela **por Ação**.
- **Fila de envio** (só você): mostra se o WhatsApp do SDR está conectado, quantos primeiros contatos esperam em cada Ação, os **retornos de 48 horas** agendados e as falhas (por exemplo, número sem WhatsApp). É só leitura: o envio é automático.

### Exportar leads e pausar uma Ação
- Em **Leads**, aplique os filtros e clique em **Exportar CSV**: baixa uma planilha com os leads filtrados (nome, telefone, status, Ação, responsável, última resposta, datas e observação). Só você exporta.
- **WhatsApp do SDR:** conecte até **2 números** (o 2º é opcional). Os primeiros contatos se alternam entre eles; cada lead fica sempre no número que falou com ele primeiro. Se um número cair, os contatos novos saem pelo outro. A **saúde de cada número** aparece no Dashboard SDR.
- **Painel de Atendimento** (menu SDR): até 4 telas com as conversas da IA com os leads em tempo real. Cada conversa ativa (mensagem nos últimos 10 min) ocupa uma tela livre; sem conversa, a tela fica vazia. O **Simulador** agora abre por **Scripts > Testar Script**.
- Em **Leads**, o botão **Mover** passa o lead para outra Ação (ativa ou pausada), com histórico e status. Em **Ações**, **Excluir** apaga a Ação; se ela tem leads, você escolhe num popup a Ação que vai recebê-los (transferência imediata, com confirmação; telefone repetido no destino é descartado). Se excluir a Ação padrão, escolha outra em **Configurações**.
- Em **Ações**, **Pausar** faz o SDR parar de enviar e de responder os leads daquela Ação; as respostas dos leads continuam guardadas. **Retomar** volta tudo ao normal.

### Ações do SDR
- **Ações → + Nova Ação.** Passo 1: escolha um script **ativo**, confira o produto de origem e dê um nome. Passo 2: coloque os leads (planilha .xlsx/.csv com Nome, Telefone, Produto de Origem, Data de Entrada e Motivo de Não Fechamento; ou digite/cole; ou **Do FilaPro (sem retorno)**). Passo 3: cadastre **exatamente 5 opções** de imóvel (a primeira é a principal). Passo 4: nome do atendente, objetivo, horário e intervalo entre envios.
- A tela mostra a lista de leads que **não** entraram (telefone inválido ou repetido, ou já em outra Ação ativa).
- **Iniciar Ação** deixa a Ação ativa; depois disso ela não pode mais ser editada. Rascunhos podem ser continuados ou excluídos na lista.
- **Contato automático:** sem resposta em 48 horas, a IA chama de novo, repetindo a cada 48 horas até o cliente responder, pedir para sair ou comprar.
- **Devolver leads ao FilaPro:** leads "Sem interesse" podem voltar ao FilaPro.

## Conexão segura do WhatsApp (v1.139.0)
- Cada número do WhatsApp passa a conectar por um IP exclusivo da sua empresa. Se aparecer **Aguardando liberação**, o sistema está preparando a conexão: não precisa fazer nada; ele conecta sozinho ou avisa para tocar em **Conectar**.
- Se o IP do número cair, o sistema espera confirmar e depois troca sozinho: a tela mostra "Refazendo a conexão com a troca de IP" com a previsão em minutos. Não precisa fazer nada.
