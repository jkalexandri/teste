#!/bin/bash
# IP de saída do proxy da Plataforma ao lado do IP da VPS (somente leitura; não mostra usuário nem senha).
# Uso: bash /opt/filapro/app/deploy/ip-saida.sh
cd "$(dirname "$0")/../apps/worker" || exit 1
# Usa o mesmo banco e o mesmo segredo de criptografia do serviço 24/7
set -a; . ./.env; set +a
npx tsx scripts/ip-saida.ts
