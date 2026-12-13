#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$PWD
source scripts/check.sh
source scripts/deploy-infra.sh
source services/deploy.sh
source scripts/status.sh
source scripts/destroy.sh

load_config
cmd=${1:-help}
case "$cmd" in
  plan)
    echo "$AWS_MODE · $AWS_REGION · $STAGE"
    echo "VPC, 2 AZ, ALB, $FRONTEND_INSTANCES web ($FRONTEND_INSTANCE_TYPE), búsqueda ($SEARCH_INSTANCE_TYPE)"
    echo "5 API REST, 32 Lambda, 6 tablas, 3 Streams, S3. No se consultó AWS."
    exit 0 ;;
  test) bash scripts/test.sh; exit ;;
  check|all|api|streams|infra|status|seed|admin|reindex|destroy) ;;
  *) echo "Uso: ./deploy.sh plan|check|infra|api [servicio]|streams|all|admin <institución>|seed [institución]|reindex|status|test|destroy"; exit 2 ;;
esac
check_account
case "$cmd" in
  check) check_tools ;;
  status) status ;;
  admin|seed)
    export PYTHONPATH="$ROOT/services"
    python3 ingestion/main.py "$@" ;;
  reindex) python3 scripts/reindex.py ;;
  api|streams)
    check_tools
    load_network
    if [[ $cmd == api ]]; then deploy_api "${2:-all}"; else service streams deploy; fi ;;
  infra|all)
    check_tools
    prepare_release
    # En una actualización mantenemos la web mientras cambian las API.
    if aws cloudformation describe-stacks --stack-name "campus-infra-$STAGE" > /dev/null 2>.build/check-stack.log; then
      if [[ $(output campus-infra Host) != None ]]; then load_apis; fi
    elif ! grep -q 'does not exist' .build/check-stack.log; then
      cat .build/check-stack.log >&2; exit 1
    fi
    infrastructure deploy
    load_network
    if [[ $cmd == all ]]; then
      deploy_api all
      service streams deploy
      load_apis
      infrastructure deploy
      wait_frontend
    fi
    status ;;
  destroy) destroy ;;
esac
