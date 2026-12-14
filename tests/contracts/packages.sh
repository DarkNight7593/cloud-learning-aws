#!/usr/bin/env bash
# Comprueba el contenido preparado antes de invocar Serverless.
set -euo pipefail
ROOT=$PWD
source scripts/check.sh
source services/deploy.sh

for name in "${api_services[@]}" streams; do
  destination=$(service "$name" inspect)
  test -f "$destination/serverless.yml"
  test -f "$destination/iam.yml"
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

source scripts/destroy.sh
account=111122223333
confirmation_text="$account/$AWS_REGION/$STAGE"
bucket_name="campus-compras-$account-$AWS_REGION-$STAGE"

# Registra las operaciones de retirada sin usar credenciales ni acceder a AWS.
aws() {
  case "$1 $2" in
    "cloudformation describe-stacks") echo cloud-learning-aws ;;
    "cloudformation list-stack-resources") echo "$bucket_name" ;;
    "s3api get-bucket-versioning") echo "$version_status" ;;
    "s3 rm"|"cloudformation delete-stack") echo "$3 ${4:-}" ;;
    "cloudformation wait") return 0 ;;
    *) fail "Operación inesperada" ;;
  esac
}

# Comprueba el alcance del borrado y el orden de retirada.
version_status=None
result=$(destroy <<< "$confirmation_text")
[[ $result == *"s3://$bucket_name/ --recursive"* ]]
[[ $(grep -c '^--stack-name ' <<< "$result") == 7 ]]
[[ $result == *"--stack-name sync-elasticsearch-test"*"--stack-name campus-infra-test" ]]
if (destroy <<< "cancelar") >/dev/null 2>&1; then fail "Confirmación inválida"; fi
if (bucket_name=ajeno; destroy <<< "$confirmation_text") >/dev/null 2>&1; then fail "Bucket ajeno"; fi
if (version_status=Enabled; destroy <<< "$confirmation_text") >/dev/null 2>&1; then fail "Bucket versionado"; fi
echo "OK · retirada simulada y protección de los datos"
