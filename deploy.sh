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

# 3. Ejecuta las pruebas en local o comprueba la cuenta antes de operar en AWS.
case "$cmd" in
  test) exec bash scripts/test.sh ;;
  check|all|api|streams|infra|status|seed|admin|reindex|destroy) check_account ;;
  *)
    echo "Uso: ./deploy.sh check|infra|api [servicio]|streams|all|admin <institución>|seed [institución]|reindex|status|test|destroy"
    exit 2 ;;
esac

# 4. Ejecuta la operación elegida. El despliegue completo sigue la opción all.
case "$cmd" in
  check) check_tools ;;
  status) status ;;
  # El operador puede crear administradores o cargar datos de ejemplo.
  admin|seed)
    # Git Bash identifica la terminal de MinTTY aunque Python reciba una tubería.
    if [[ $OSTYPE == msys* && -t 1 ]]; then export CAMPUS_MINTTY=1; fi
    PYTHONPATH="$ROOT/services" PYTHONUTF8=1 python3 ingestion/main.py "$@" ;;
  # Reconstruye el índice de búsqueda con los cursos de DynamoDB.
  reindex) PYTHONPATH="$ROOT:$ROOT/services" python3 scripts/reindex.py ;;
  # El despliegue parcial reutiliza la red que ya existe.
  api|streams)
    check_tools
    if [[ $cmd == api && ( ${2:-all} == users || ${2:-all} == all ) ]]; then
      require_demo_http
    fi
    load_network
    if [[ $cmd == api ]]; then
      deploy_api "${2:-all}"
    else
      service streams deploy
    fi ;;
  infra|all)
    # 5. Verifica las herramientas y que el código coincida con la rama main publicada.
    check_tools
    require_demo_http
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
