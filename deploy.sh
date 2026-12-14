#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD

# 1. Carga las funciones de validación, despliegue, consulta y retirada.
source scripts/check.sh
source scripts/deploy-infra.sh
source services/deploy.sh
source scripts/status.sh
source scripts/destroy.sh

# 2. Lee el entorno y selecciona el comando solicitado.
load_config
cmd=${1:-help}

# 3. Ejecuta plan y test en local. Para operar en AWS comprueba la cuenta activa.
case "$cmd" in
  plan)
    echo "$AWS_MODE · $AWS_REGION · $STAGE"
    echo "VPC, 2 AZ, ALB, $FRONTEND_INSTANCES web ($FRONTEND_INSTANCE_TYPE), búsqueda ($SEARCH_INSTANCE_TYPE)"
    echo "5 API REST, 32 Lambda, 6 tablas, 3 Streams, S3. No se consultó AWS."
    exit 0 ;;
  test) exec bash scripts/test.sh ;;
  check|all|api|streams|infra|status|seed|admin|reindex|destroy) check_account ;;
  *)
    echo "Uso: ./deploy.sh plan|check|infra|api [servicio]|streams|all|admin <institución>|seed [institución]|reindex|status|test|destroy"
    exit 2 ;;
esac

# 4. Ejecuta la operación elegida. El despliegue completo sigue la opción all.
case "$cmd" in
  check) check_tools ;;
  status) status ;;
  # El operador puede crear administradores o cargar datos de ejemplo.
  admin|seed) PYTHONPATH="$ROOT/services" python3 ingestion/main.py "$@" ;;
  # Reconstruye el índice de búsqueda con los cursos de DynamoDB.
  reindex) PYTHONPATH="$ROOT:$ROOT/services" python3 scripts/reindex.py ;;
  # El despliegue parcial reutiliza la red que ya existe.
  api|streams)
    check_tools
    load_network
    if [[ $cmd == api ]]; then
      deploy_api "${2:-all}"
    else
      service streams deploy
    fi ;;
  infra|all)
    # 5. Verifica las herramientas y que el código coincida con la rama main publicada.
    check_tools
    prepare_release
    # 6. Prepara la red y el servidor de búsqueda. Con infra se salta al paso 10.
    deploy_infrastructure
    if [[ $cmd == all ]]; then
      # 7. Publica las cinco API con sus funciones Lambda y tablas de DynamoDB.
      deploy_api all
      # 8. Prepara el bucket de compras en S3 y conecta las Lambdas a los tres streams.
      service streams deploy
      # 9. Configura la web con las URL de las API y espera a que responda al balanceador.
      deploy_frontend
    fi
    # 10. Muestra las salidas de la pila y la dirección web si está disponible.
    status ;;
  # La retirada exige confirmar la cuenta y el entorno antes de borrar recursos.
  destroy) destroy ;;
esac
