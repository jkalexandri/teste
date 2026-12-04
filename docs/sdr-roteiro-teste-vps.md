# SDR — roteiro de teste na VPS com chip de teste

Objetivo: confirmar, com WhatsApp de verdade, o que os testes automáticos não alcançam (envio, resposta do cliente, retorno de 48 h, saída, Roleta).
Use **um chip de teste só para o SDR** e **outro celular** fazendo o papel de cliente. Nunca use o chip principal do FilaPro.

## Antes de começar
1. Publique a versão mais recente (comando abaixo) e confira que o worker subiu.
2. Entre como **Admin da Empresa** (ou Usuário Individual) de uma conta de teste com o SDR liberado (Super Admin → Empresas → **Liberar SDR +30 dias**).
3. Tenha um **script ativo** (SDR → Scripts → Testar → Aprovar). Para o teste, use um script curto de 3 passos.
4. Em **Usuários**, libere a permissão **SDR** para 2 membros da equipe de teste (para a Roleta).

```bash
bash /opt/filapro/app/deploy/atualizar.sh
```

```bash
curl -s http://127.0.0.1:4000/saude
```

## Passo a passo

| # | Faça | Esperado |
|---|---|---|
| 1 | SDR → **WhatsApp do SDR** → Conectar e ler o QR com o chip de teste | Mostra **Conectado** e o número. O número **não** aparece na tela WhatsApp do FilaPro |
| 2 | Crie uma **Ação** com **1 lead** (o número do celular "cliente"), 5 opções, horário que inclua agora (dia útil) e **Iniciar Ação** | Ação ATIVA; em até ~1 min o celular "cliente" recebe o **1º contato** com "digitando…" |
| 3 | Responda como cliente | A IA responde em **8 a 15 s**, seguindo o script (passo 2, 3…) |
| 4 | Mande um **áudio** | A IA pede para escrever (não tenta ouvir) |
| 5 | Pare de responder. Para não esperar 48 h, no servidor adiante o retorno (bloco abaixo) | O celular recebe o **retorno automático**; um novo retorno fica agendado |
| 6 | Responda e depois escreva **SAIR** | Lead fica **Sem interesse**, **sem resposta** e sem novos contatos |
| 7 | Crie outro lead de teste e responda com **interesse claro** (ex.: "quero visitar") | A IA para; o lead vira **Interessado** e é entregue pela **Roleta SDR** |
| 8 | Em **Roleta SDR**, marque os 2 membros; deixe só 1 logado | Só o logado recebe; ele recebe o **aviso** no WhatsApp de avisos e o cartão "Leads interessados com você" sobe para 1 |
| 9 | Deslogue todos os membros e gere outro lead interessado | Fica na **fila de espera**; depois de **2 h** o Admin recebe 1 aviso (para testar antes, veja o bloco 2 abaixo) |
| 10 | Derrube a conexão (Desconectar o SDR) com a Ação ativa | O envio **pausa** e volta sozinho ao reconectar |
| 11 | Número sem WhatsApp como lead | Fica **Número inválido** e o envio segue |
| 12 | Abra **Leads** → a ficha do lead interessado | Mostra a conversa da IA e o botão **Abrir no WhatsApp** com o número certo; o membro só vê os leads dele |
| 13 | Na ficha, **Comprou** (com observação) | Status **Comprou**; some o retorno da **Fila de envio**; só o Admin vê **Desfazer resultado** |
| 14 | Abra **Painel** (Hoje) e **Fila de envio** | Painel: contatados, responderam, interessados e compraram batem com o que você fez. Fila (só Admin): retornos agendados e falhas |
| 14b | Olhe o 1º contato recebido no celular de teste | Termina com a frase de saída ("…responda SAIR"); as respostas da IA durante a conversa não têm a frase |
| 15 | Em **Ações**, **Pausar** a Ação ativa e mande uma mensagem como cliente | Nada novo é enviado e a IA **não responde**; a mensagem fica guardada. **Retomar** volta ao normal |
| 16 | Em **Leads**, **Exportar CSV** | Baixa a planilha com os leads filtrados; o membro não vê o botão |

## Atalhos para não esperar (apenas na conta de teste)
Adiantar o retorno de 48 h do lead do passo 5 (troque o telefone pelo do lead de teste):

```bash
sudo -u postgres psql filaproleads -c "UPDATE \"SdrFilaEnvio\" SET \"agendadoPara\" = now() WHERE status = 'AGENDADO' AND \"sdrLeadId\" IN (SELECT id FROM \"SdrLead\" WHERE telefone LIKE '%TELEFONE_DO_TESTE');"
```

Adiantar as 2 h do aviso "sem atendimento" (passo 9):

```bash
sudo -u postgres psql filaproleads -c "UPDATE \"SdrLead\" SET \"interessadoEm\" = now() - interval '3 hours' WHERE \"aguardandoRoleta\" = true AND telefone LIKE '%TELEFONE_DO_TESTE';"
```

## O que observar
- Nada do SDR deve aparecer em **Conversas** do FilaPro.
- Os limites do chip (aquecimento: 20/dia nos primeiros 3 dias) valem para chip novo.
- Se algo falhar, copie as últimas linhas do log do worker e envie:

```bash
pm2 logs filapro-worker --lines 80 --nostream
```

## Critério de aprovação
Todos os 16 passos com o resultado esperado. Anote data, versão e o que falhou.
