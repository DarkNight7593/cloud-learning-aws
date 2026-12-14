#!/usr/bin/env bash
# Comprueba el contenido preparado antes de invocar Serverless.
set -euo pipefail
ROOT=$PWD
source scripts/check.sh
source services/deploy.sh
for name in organizations users courses schedules purchases streams; do
  destination=$(service "$name" inspect)
  test -f "$destination/serverless.yml"
  test -f "$destination/iam-standard.yml"
  test -f "$destination/iam-academy.yml"
  case "$name" in
    users|organizations)
      test -f "$destination/shared/python/http_api.py"
      test -f "$destination/handlers/main.py"
      test -f "$destination/openapi.json" ;;
    streams)
      for stream in course schedule purchase; do
        node --check "$destination/streams/handlers/$stream-stream.js"
      done ;;
    *)
      test -f "$destination/shared/node/api.js"
      test -f "$destination/$name/openapi.json"
      node --check "$destination/$name/handlers/main.js" ;;
  esac
  echo "Listo para empaquetar · $name"
done

# Simula ambas herramientas para probar las decisiones del despliegue sin red.
STAGE=test
AWS_REGION=us-east-1
# Simula la respuesta de CloudFormation para cada escenario de permisos.
aws() {
  case "$scenario" in
    missing) echo "Stack does not exist" >&2; return 1 ;;
    denied) echo "AccessDenied" >&2; return 1 ;;
    foreign) echo "otro-proyecto" ;;
    owned) echo "cloud-learning-aws" ;;
  esac
}

# Registra la operación solicitada sin ejecutar Serverless ni crear recursos.
serverless() {
  echo "Simulación de $1"
}

for scenario in missing owned; do
  result=$(service courses deploy)
  [[ $result == "Simulación de deploy" ]]
done
for scenario in foreign denied; do
  if service courses deploy 2>/dev/null; then
    fail "El despliegue debía detenerse ante $scenario"
  fi
done
echo "OK · comprobación de pertenencia y permisos de las pilas"
