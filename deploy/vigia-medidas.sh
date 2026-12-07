#!/usr/bin/env bash
# Medidas rápidas da VPS (decisão #333): CPU, RAM, disco e tempo ligada, a cada 1 minuto (cron do root), para o dashboard do Super Admin
# ficar "ao vivo". É leve e SÓ LÊ: não verifica backups nem certificado (isso é do vigia-vps.sh, a cada 15 min).
# Uso: vigia-medidas.sh [--mostrar]  (--mostrar só imprime o JSON, não envia)
set -uo pipefail
RAIZ="${FILAPRO_RAIZ:-/opt/filapro}"
PASTA="${FILAPRO_BACKUPS:-$RAIZ/backups}"
URL="${FILAPRO_VIGIA_URL:-http://127.0.0.1:3000/api/cron/vps}"
ENV_WEB="$RAIZ/app/apps/web/.env.production"
MEMINFO="${FILAPRO_MEMINFO:-/proc/meminfo}"; STAT="${FILAPRO_STAT:-/proc/stat}"
MOSTRAR=false; [ "${1:-}" = "--mostrar" ] && MOSTRAR=true
# CPU: média de 1 segundo (duas leituras de /proc/stat)
CPU=""
if [ -r "$STAT" ]; then
  l1=$(head -1 "$STAT"); sleep "${FILAPRO_CPU_ESPERA:-1}"; l2=$(head -1 "$STAT")
  CPU=$(awk -v a="$l1" -v b="$l2" 'BEGIN{n=split(a,x," ");split(b,y," ");ta=0;tb=0;for(i=2;i<=n;i++){ta+=x[i];tb+=y[i]};ia=x[5]+x[6];ib=y[5]+y[6];d=tb-ta;if(d>0)printf "%d",100*(d-(ib-ia))/d}')
fi
# RAM usada = 100 − disponível
RAM=""
if [ -r "$MEMINFO" ]; then
  MT=$(awk '/^MemTotal:/{print $2}' "$MEMINFO"); MA=$(awk '/^MemAvailable:/{print $2}' "$MEMINFO")
  [ "${MT:-0}" -gt 0 ] 2>/dev/null && RAM=$(( 100 - 100 * ${MA:-0} / MT ))
fi
DISCO=$(df -P "$PASTA" 2>/dev/null | awk 'NR==2{gsub("%","",$5); print $5}'); [[ "${DISCO:-}" =~ ^[0-9]+$ ]] || DISCO=""
UPS=$(awk '{printf "%d",$1}' "${FILAPRO_UPTIME:-/proc/uptime}" 2>/dev/null)
JSON="{\"itens\":[],\"medidas\":{\"cpu\":${CPU:-null},\"ram\":${RAM:-null},\"disco\":${DISCO:-null},\"uptimeS\":${UPS:-null}}}"
if $MOSTRAR; then echo "$JSON"; exit 0; fi
SEGREDO=$(grep '^CRON_SECRET=' "$ENV_WEB" 2>/dev/null | cut -d= -f2- | tr -d '"')
[ -n "$SEGREDO" ] || { echo "ERRO: CRON_SECRET não encontrado em $ENV_WEB"; exit 1; }
printf '%s' "$JSON" | curl -fsS -m 10 -o /dev/null -X POST -H "Authorization: Bearer $SEGREDO" -H 'content-type: application/json' --data-binary @- "$URL" || echo "$(date '+%Y-%m-%d %H:%M') falha ao enviar"
