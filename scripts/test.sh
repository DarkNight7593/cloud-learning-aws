#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# 1. Revisa la sintaxis de los scripts y los paquetes sin consultar AWS.
for file in deploy.sh services/deploy.sh scripts/*.sh infrastructure/scripts/*.sh; do bash -n "$file"; done
bash tests/contracts/packages.sh
# 2. Valida la configuración de Compose y los contratos de los servicios.
docker compose config --quiet
docker compose -f search/docker-compose.yml -f search/compose.ec2.yml config --quiet
docker compose exec -T identity python -B - < tests/contracts/check.py
docker compose exec -T identity python -B - < tests/contracts/seed.py
docker compose exec -T identity python -B - < tests/contracts/logs.py
# 3. Ejecuta las pruebas unitarias en el contenedor de Node.js.
docker compose exec -T api node --test tests/unit/services.test.js tests/unit/logs.test.js
# 4. Prueba el flujo de matrícula con datos ficticios en la demo local.
node tests/integration/flow.mjs
