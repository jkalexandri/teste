#!/bin/bash
# Regressão completa (site + serviço 24/7) — ambiente de TESTE, nunca na VPS de produção (os testes criam e apagam dados).
# Pré-requisitos: Postgres de teste em /var/tmp:5433 (banco "filapro", com seed de demonstração),
# site em http://localhost:3005 (CRON_SECRET=segredo-teste MONITOR_TOKEN=token-monitor-teste-1234567890abcdef ASAAS_URL=http://127.0.0.1:4010 — Asaas de mentira dos testes) e serviço 24/7 em 127.0.0.1:4000 (DISPAROS=desligado).
# Uso: bash scripts/regressao.sh   (leva ~40 minutos)
export VERIFICACAO_WHATSAPP_SIMULADA=1   # só no ambiente de teste: sem WhatsApp real, o número terminado em 0 "não tem WhatsApp" e os outros "têm"
cd "$(dirname "$0")/.."
PRINTS=${PRINTS:-/tmp/regressao-prints}; mkdir -p "$PRINTS"
Q='psql -h /var/tmp -p 5433 -U postgres -d filapro -tAc'
# Liga o serviço 24/7 de teste (o padrão "src/[i]ndex" evita que o pkill derrube este próprio script)
ligar_worker() { (cd apps/worker && set -a && . ./.env && set +a && PASTA_ARQUIVOS=/var/tmp/filapro-arquivos nohup npx tsx src/index.ts > /tmp/worker-teste.log 2>&1 &); sleep 7; }
# Teste que para no meio (erro/tempo esgotado) conta como falha: "PAROU NO MEIO"
conta() { o=$(timeout 600 node apps/web/tests/$1.e2e.cjs "$PRINTS" 2>&1); c=$?; p=""; [ $c -ne 0 ] && p="PAROU NO MEIO (código $c) —"; echo "$1: $(echo "$o" | grep -c '^PASSOU') passaram, $(echo "$o" | grep -c '^FALHOU') falharam $p $(echo "$o" | grep -m3 -E '^FALHOU|Error' | tr '\n' ' ')"; }
# O teste login-regras troca a senha da conta de demonstração "usuario@…": volta a senha padrão
restaura() { $Q "update \"Usuario\" u set \"senhaHash\"=a.\"senhaHash\", \"bloqueadoAte\"=null, \"tentativasFalhas\"=0, \"senhaTempHash\"=null from \"Usuario\" a where a.email='ana@empresaexemplo.com.br' and u.email='usuario@disparopro.com.br'" >/dev/null; $Q 'delete from "TentativaLogin"' >/dev/null; }
for t in etapa3-layout login-regras etapa27-primeiro-acesso etapa28-conta-sem-acesso etapa29-enumeracao etapa30-bloqueio-conta etapa31-dois-fatores-uso-unico etapa32-rotas-conta etapa33-limites-endereco etapa34-link-senha etapa35-acesso-novo-link etapa36-dois-fatores-perfis etapa37-alertas-vps etapa38-atendimentos etapa39-script-visitante etapa40-categorias-planos etapa41-planos-redes etapa42-barra-menu-login etapa43-roleta etapa44-fundo-super-admin etapa45-importar-contatos etapa46-selecionar-leads etapa47-campanhas-tempo-real etapa48-importar-arquivo etapa49-dashboard-tempo-real etapa50-validacao-whatsapp etapa51-cofre-leads etapa52-saude-rede etapa53-autosave-campanha etapa54-painel-leads-campanha etapa55-cancelar-campanha etapa56-ia-avancar etapa57-campanha-ajustes etapa58-escolha-numeros etapa59-camadas-antibloqueio etapa60-anexo-concorrente etapa61-upload-chat etapa62-versoes etapa63-impressao-sem-fundo etapa64-layout-antibloqueio etapa65-estruturas etapa66-imagens etapa67-links etapa68-autorizacao etapa69-origem etapa70-risco etapa71-ritmo etapa72-script-atendimento etapa73-testar-conversa etapa74-produtos etapa75-ia-por-produto etapa76-produto-anuncio etapa83-sdr-acesso etapa84-sdr-compra etapa85-nome etapa86-numeros-conectados etapa87-sdr-scripts etapa88-sdr-acoes etapa89-sdr-whatsapp etapa90-leads-origem etapa92-sdr-leads etapa93-sdr-painel etapa94-sdr-csv-pausar etapa95-estilo-conversa etapa96-desligar-cobranca-link etapa97-pedidos-limite-email etapa98-campanha-numero etapa99-script-padrao etapa100-conversas-chips etapa101-marcas-entrega etapa102-audio etapa103-saude-numeros etapa104-super-admin-cria etapa105-menu-sdr etapa106-datas-lista etapa107-sdr-transferencia etapa108-sdr-leads-frios etapa109-sdr-treinamento etapa110-sdr-mover-excluir etapa111-sdr-atendimento etapa112-sdr-dois-whatsapp etapa113-prazo-meses etapa114-ips-custo etapa115-ips-distribuicao etapa116-ips-queda etapa117-avisos-modelo7 etapa118-dashboard-monitor etapa119-cpu-ram-vps etapa120-sala-operacao; do conta $t; restaura; done
for t in etapa4a-planos etapa4b-compra etapa4c-empresas etapa4d-renovacao etapa5-usuarios etapa7-leads etapa8a-campanhas etapa8c-paineis etapa9a-ia etapa9b-empresa-ia etapa10-conversas etapa10b-avisos-anuncios etapa10c-whatsapp-extra etapa11-relatorios etapa12-logs-app etapa12b-ajuda etapa13-online-suporte etapa14-manutencao etapa14b-interessados etapa15-seguranca etapa16-financeiro etapa17-planos-abas etapa17b-instalar-app etapa18-preco-quantidade etapa18b-individuais-tipo etapa19a-asaas-config etapa19b-asaas-pagamento etapa19c-asaas-confirmacao etapa19d-asaas-automatica etapa20-upgrade etapa21-acesso-telas legal; do conta $t; restaura; done
# A etapa 6 precisa da porta 4000 livre; a 8b precisa do motor de envios ligado
pkill -f "src/[i]ndex.ts"; sleep 2
conta etapa6-whatsapp; restaura
DISPAROS= ligar_worker
conta etapa8b-envio
# O teste do status do login espera o motor de envios desligado
pkill -f "src/[i]ndex.ts"; sleep 2
(cd apps/worker && set -a && . ./.env && set +a && DISPAROS=desligado PASTA_ARQUIVOS=/var/tmp/filapro-arquivos nohup npx tsx src/index.ts > /tmp/worker-teste.log 2>&1 &); sleep 7
conta etapa16b-status-login
pkill -f "src/[i]ndex.ts"; sleep 1
(cd apps/worker && set -a && . ./.env && set +a && echo "worker-unit: $(npx tsx --test --test-concurrency=1 tests/*.test.ts 2>&1 | grep -E '^# (pass|fail)' | tr '\n' ' ')")
(cd packages/ia && set -a && . ../../apps/web/.env.local && set +a && echo "ia-unit: $(npx tsx --test --test-concurrency=1 tests/*.test.ts 2>&1 | grep -E '^# (pass|fail)' | tr '\n' ' ')")
(cd apps/web && set -a && . ./.env.local && set +a && echo "web-unit (leads, endereços e avisos da VPS): $(../worker/node_modules/.bin/tsx --test tests/leads-unit.test.ts tests/ip-unit.test.ts tests/alerta-vps-unit.test.ts tests/contatos-unit.test.ts tests/colchetes-unit.test.ts tests/envio-camadas-unit.test.ts tests/versoes-unit.test.ts tests/midia-unit.test.ts tests/risco-unit.test.ts tests/anuncios-form-unit.test.ts tests/sdr-importar-unit.test.ts tests/menu-sdr-unit.test.ts tests/imagem-similar-unit.test.ts tests/sdr-leads-status-unit.test.ts tests/sdr-csv-unit.test.ts tests/dias-br-unit.test.ts tests/aviso-renovacao-unit.test.ts tests/campanha-numeros-unit.test.ts tests/conversas-chips-unit.test.ts 2>&1 | grep -E '^# (pass|fail)' | tr '\n' ' ')")
(cd apps/worker && set -a && . ./.env && set +a && DISPAROS=desligado PASTA_ARQUIVOS=/var/tmp/filapro-arquivos nohup npx tsx src/index.ts > /tmp/worker-teste.log 2>&1 &)
echo FIM
