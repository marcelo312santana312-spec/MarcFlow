#!/usr/bin/env bash
set -euo pipefail

# Deploy padrão do MarcFlow na VM de produção (sem compilar na VM).
# A imagem é construída automaticamente pelo GitHub Actions (.github/workflows/docker-image.yml)
# e publicada em ghcr.io/marcelo312santana312-spec/marcflow:latest.

cd /home/azureuser/marcflow

echo "[1/4] Atualizando arquivos do repositório..."
git fetch origin main
git reset --hard origin/main

echo "[2/4] Baixando imagem pré-compilada do GHCR..."
docker compose pull app

echo "[3/4] Recriando container marcflow-app (sem reiniciar o MySQL)..."
docker compose up -d --no-build --no-deps app

echo "[4/4] Limpando imagens antigas e validando /api/health..."
docker image prune -f >/dev/null 2>&1 || true

for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:3000/api/health > /tmp/marcflow-health.json 2>/dev/null; then
    echo "HEALTH_OK:"
    cat /tmp/marcflow-health.json
    echo ""
    exit 0
  fi
  sleep 2
done

echo "HEALTH_TIMEOUT"
docker logs --tail 50 marcflow-app
exit 1
