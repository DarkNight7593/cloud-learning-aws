#!/usr/bin/env bash
output() {
  aws cloudformation describe-stacks --stack-name "$1-$STAGE" \
    --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue | [0]" --output text
}

load_network() {
  SUBNET_A=$(output campus-infra PrivateA)
  SUBNET_B=$(output campus-infra PrivateB)
  LAMBDA_GROUP=$(output campus-infra LambdaGroup)
  SEARCH_IP=$(output campus-infra SearchPrivateIp)
  export SUBNET_A SUBNET_B LAMBDA_GROUP SEARCH_IP
}

load_apis() {
  ORG_API=$(output api-org ServiceEndpoint)
  USER_API=$(output api-usuario ServiceEndpoint)
  COURSE_API=$(output api-curso ServiceEndpoint)
  SCHEDULE_API=$(output api-horario ServiceEndpoint)
  PURCHASE_API=$(output api-compras ServiceEndpoint)
  for url in "$ORG_API" "$USER_API" "$COURSE_API" "$SCHEDULE_API" "$PURCHASE_API"; do
    [[ $url =~ ^https://[a-z0-9.-]+/[a-z0-9-]+$ ]] || fail "Endpoint de API inválido"
  done
  export ORG_API USER_API COURSE_API SCHEDULE_API PURCHASE_API WEB_ENABLED=yes
}

infrastructure() (
  cd infrastructure
  serverless "$1" --stage "$STAGE" --region "$AWS_REGION"
)

deploy_infrastructure() {
  # En una actualización conservamos la web con sus direcciones actuales.
  if verify_stack campus-infra && [[ $(output campus-infra Host) != None ]]; then
    load_apis
  fi
  infrastructure deploy
  load_network
}

deploy_frontend() {
  # Nginx necesita las URL que API Gateway asigna tras la primera publicación.
  load_apis
  infrastructure deploy
  wait_frontend
}
