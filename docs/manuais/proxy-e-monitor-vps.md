# Proxy do WhatsApp e monitor de IP — passo a passo na VPS

Este guia tem duas partes:
- **Parte 1 — Monitor de bloqueio de IP:** já funciona sozinho depois da atualização. Só precisa conferir.
- **Parte 2 — Proxy do WhatsApp (IP próprio):** fica **desligado** até você configurar. Use quando contratar o proxy.

Regras de segurança: **nunca** cole o usuário e a senha do proxy no chat, em prints ou em e-mails. Eles ficam só no arquivo `.env` da VPS. Todos os comandos abaixo são rodados na VPS, como `root`, um de cada vez.

---

## Parte 1 — Monitor de bloqueio de IP (automático)

### O que ele faz
A cada 10 minutos o serviço testa se o WhatsApp **aceita a conexão** pelo IP da VPS (e por cada proxy configurado). Com **3 testes seguidos com problema** (30 minutos), o Super Admin recebe um aviso no celular (e e-mail, se configurado) dizendo o que fazer. Quando volta ao normal, avisa também. O resultado aparece em **Número da plataforma → Conexão com o WhatsApp** (a tela pede a sua senha de login).

### 1. Atualizar a VPS
```bash
bash /opt/filapro/app/deploy/atualizar.sh
```

### 2. Esperar o primeiro teste (cerca de 1 minuto depois do serviço ligar) e abrir a tela
Entre em **Número da plataforma** e veja o quadro **Conexão com o WhatsApp**: o IP da VPS deve aparecer como **Aceita**.

### 3. Se aparecer "Recusada" ou "Sem resposta"
- **Recusada:** o WhatsApp respondeu, mas não aceitou. Pode ser bloqueio do IP. Veja a Parte 3.
- **Sem resposta:** nem chegou ao WhatsApp. Costuma ser a rede da VPS ou do proxy. Teste a internet da VPS:
```bash
curl -sS -m 10 -o /dev/null -w "web.whatsapp.com: %{http_code}\n" https://web.whatsapp.com/
```

---

## Parte 2 — Ligar o proxy do WhatsApp

### Antes de começar
- Contrate um proxy **ISP/residencial do Brasil, com IP fixo e dedicado** (no seu caso, HProxy: **Estático**, **1 IP**, **1 mês**, local **Brasil**).
- Anote: **endereço (host)**, **porta**, **usuário** e **senha** que o fornecedor mostra depois da compra.
- O protocolo é **SOCKS5**. Seu endereço completo fica assim: `socks5://USUARIO:SENHA@HOST:PORTA`
- Se a senha tiver caracteres especiais (`@`, `:`, `/`, `#`, `%`), troque cada um pelo código: `@` → `%40`, `:` → `%3A`, `/` → `%2F`, `#` → `%23`, `%` → `%25`.
- Comece com **um número novo** (ou só o número da plataforma). Trocar o IP de um número já conectado pode pedir o QR de novo.

### 1. Atualizar a VPS (se ainda não fez)
```bash
bash /opt/filapro/app/deploy/atualizar.sh
```

### 2. Fazer uma cópia de segurança do arquivo de configuração
```bash
cp /opt/filapro/app/apps/worker/.env /opt/filapro/app/apps/worker/.env.antes-do-proxy
```

### 3. Abrir o arquivo de configuração do serviço
```bash
nano /opt/filapro/app/apps/worker/.env
```

### 4. Preencher UMA das opções (no fim do arquivo estão as linhas `PROXY_WHATSAPP=` e `PROXY_WHATSAPP_SESSOES=`)

**Opção A — só o número da plataforma (recomendado para o primeiro teste).** Preencha a linha `PROXY_WHATSAPP_SESSOES` (troque os dados em maiúsculas pelos seus):
```
PROXY_WHATSAPP_SESSOES='{"plataforma":"socks5://USUARIO:SENHA@HOST:PORTA"}'
```

**Opção B — todos os números.** Preencha a linha `PROXY_WHATSAPP`:
```
PROXY_WHATSAPP="socks5://USUARIO:SENHA@HOST:PORTA"
```

Salve: `Ctrl+O`, `Enter`, e saia: `Ctrl+X`.

### 5. Reiniciar o serviço
```bash
pm2 restart filapro-worker
```

### 6. Conferir se o serviço subiu e viu o proxy (aparece só `host:porta`, nunca usuário/senha)
```bash
pm2 logs filapro-worker --lines 30 --nostream | grep -E "proxy|erro|Error"
```
Esperado: uma linha **"proxy do WhatsApp ligado"**. Se aparecer um erro com o nome `PROXY_WHATSAPP`, o endereço está escrito errado (confira aspas e o formato).

### 7. Testar o proxy
```bash
bash /opt/filapro/app/deploy/testar-proxy.sh
```
Esperado:
- **IP pelo proxy** diferente do **IP da VPS**;
- **WhatsApp (WebSocket): HTTP/1.1 101 Switching Protocols**;
- as linhas `[OK]`.

Se aparecer `[FALHA]`, **não continue**: veja "Se der problema" abaixo.

### 8. Conectar o WhatsApp
Abra **Número da plataforma** (ou **Meu WhatsApp**) e toque em **Conectar WhatsApp**. Confira nos logs que ele conectou pelo proxy:
```bash
pm2 logs filapro-worker --lines 40 --nostream | grep -E "conectando por proxy|WhatsApp conectado"
```

### 9. Conferir no monitor
Em **Número da plataforma → Conexão com o WhatsApp** aparece agora também uma linha **Proxy socks5://host:porta**. Em até 10 minutos ela deve ficar **Aceita**.

### 10. Lançar o custo no Financeiro
No **Painel financeiro → Despesas fixas**, cadastre "Proxy WhatsApp" com o valor mensal em reais.

### Se der problema
- **`[FALHA] o proxy não respondeu`:** confira endereço, porta, usuário e senha (e caracteres especiais), e se o saldo do fornecedor não acabou.
- **O WhatsApp não aceita (`não 101`):** pergunte ao fornecedor se o proxy aceita conexão **WebSocket (wss://) na porta 443**.
- **O número não conecta e o proxy está certo:** com proxy configurado e fora do ar, o número **não** volta sozinho para o IP da VPS (de propósito). Para voltar ao normal, desligue o proxy (abaixo).

### Desligar o proxy (voltar a sair pelo IP da VPS)
```bash
cp /opt/filapro/app/apps/worker/.env.antes-do-proxy /opt/filapro/app/apps/worker/.env
```
```bash
pm2 restart filapro-worker
```
(Se você já tinha feito outras mudanças no `.env` depois da cópia, em vez disso abra o arquivo com `nano` e deixe as duas linhas `PROXY_WHATSAPP` vazias.)

---

## Parte 3 — Se o IP da VPS for bloqueado (alerta "Recusada")

1. Confirme que é o IP: rode o teste do WhatsApp **sem proxy**.
```bash
curl -s -i --http1.1 -m 10 -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" -H "Origin: https://web.whatsapp.com" https://web.whatsapp.com/ws/chat | head -1
```
Esperado em condição normal: `HTTP/1.1 101 Switching Protocols`. Qualquer outra coisa (como 405 ou 403) confirma que o WhatsApp está recusando.
2. Saídas possíveis: **(a)** peça à Hostinger para **trocar o IP da VPS** (abra um chamado informando que o IP foi bloqueado por um serviço externo); **(b)** ligue o **proxy** (Parte 2).
3. Depois de mudar o IP, reinicie o serviço e confira o quadro **Conexão com o WhatsApp**:
```bash
pm2 restart filapro-worker
```
4. Se o IP da VPS mudar, atualize também o DNS do domínio **se** a Hostinger não mantiver o mesmo endereço público para o site (confirme com o suporte dela).
