#!/usr/bin/env bash
# Testa o proxy de saída do WhatsApp (decisão #217). SOMENTE LEITURA: não altera nada e NUNCA mostra usuário/senha do proxy.
# Lê PROXY_WHATSAPP e PROXY_WHATSAPP_SESSOES de apps/worker/.env e, para cada proxy, confere:
#   1) por qual IP o proxy sai (compara com o IP da VPS);
#   2) se o WhatsApp aceita a conexão (WebSocket) por ele: esperado "101 Switching Protocols".
# Uso (como root):  bash /opt/filapro/app/deploy/testar-proxy.sh
set -uo pipefail
RAIZ="${FILAPRO_RAIZ:-/opt/filapro}"
ENV_WORKER="${FILAPRO_ENV_WORKER:-$RAIZ/app/apps/worker/.env}"
[ -f "$ENV_WORKER" ] || { echo "Arquivo $ENV_WORKER não encontrado."; exit 1; }

# Lê o valor de uma variável do .env (sem 'source': não executa nada do arquivo)
valor() { grep -E "^$1=" "$ENV_WORKER" | tail -1 | sed -E "s/^$1=//; s/^['\"]//; s/['\"]\$//"; }
GERAL="$(valor PROXY_WHATSAPP)"
SESSOES="$(valor PROXY_WHATSAPP_SESSOES)"

# Esconde usuário e senha: mostra só protocolo://host:porta
rotulo() { echo "$1" | sed -E 's#^([a-z0-9]+://)([^@/]*@)?#\1#'; }

testar() {
  local nome="$1" url="$2"
  echo; echo "== $nome: $(rotulo "$url") =="
  local ip_vps ip_proxy ws
  ip_vps="$(curl -s -m 10 https://api.ipify.org || true)"
  ip_proxy="$(curl -s -m 15 --proxy "$url" https://api.ipify.org || true)"
  echo "  IP da VPS:       ${ip_vps:-(não consegui ler)}"
  echo "  IP pelo proxy:   ${ip_proxy:-(FALHOU: o proxy não respondeu)}"
  if [ -z "$ip_proxy" ]; then echo "  [FALHA] o proxy não respondeu (endereço, porta, usuário/senha ou saldo)."; return; fi
  if [ "$ip_proxy" = "$ip_vps" ]; then echo "  [ATENCAO] o IP é o mesmo da VPS: o proxy não está sendo usado."; else echo "  [OK] o proxy sai por outro IP."; fi
  ws="$(curl -s -i --http1.1 -m 15 --proxy "$url" -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H 'Origin: https://web.whatsapp.com' https://web.whatsapp.com/ws/chat 2>/dev/null | head -1 | tr -d '\r')"
  echo "  WhatsApp (WebSocket): ${ws:-(sem resposta)}"
  case "$ws" in *101*) echo "  [OK] o WhatsApp aceita a conexão por este proxy." ;; *) echo "  [FALHA] o WhatsApp não aceitou a conexão por este proxy (esperado: 101 Switching Protocols)." ;; esac
}

[ -z "$GERAL" ] && [ -z "$SESSOES" ] && { echo "Nenhum proxy configurado (PROXY_WHATSAPP e PROXY_WHATSAPP_SESSOES vazios). Tudo sai pelo IP da VPS."; exit 0; }
[ -n "$GERAL" ] && testar "PROXY_WHATSAPP (todos os números)" "$GERAL"
if [ -n "$SESSOES" ] && command -v node >/dev/null 2>&1; then
  while IFS=$'\t' read -r id url; do [ -n "$id" ] && testar "sessão $id" "$url"; done < <(node -e 'try{for(const [k,v] of Object.entries(JSON.parse(process.argv[1])))console.log(k+"\t"+v)}catch{}' "$SESSOES")
fi
