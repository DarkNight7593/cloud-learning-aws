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
