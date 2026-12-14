#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Primero comprobamos los scripts y los paquetes sin consultar AWS.
for file in deploy.sh services/deploy.sh scripts/*.sh infrastructure/scripts/*.sh; do bash -n "$file"; done
bash tests/contracts/packages.sh
# Las pruebas de integración escriben únicamente en la demo local.
docker compose config --quiet
docker compose exec -T identity python -B - < tests/contracts/check.py
docker compose exec -T api node --test tests/unit/services.test.js
node tests/integration/flow.mjs
