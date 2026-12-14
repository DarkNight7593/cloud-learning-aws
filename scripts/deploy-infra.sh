#!/usr/bin/env bash
# Lee una salida de la pila de CloudFormation del entorno activo.
output() {
  aws cloudformation describe-stacks --stack-name "$1-$STAGE" \
    --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue | [0]" --output text
}

# Exporta las subredes, el grupo de seguridad y la IP del buscador para configurar las Lambdas.
load_network() {
  SUBNET_A=$(output campus-infra PrivateA)
  SUBNET_B=$(output campus-infra PrivateB)
  LAMBDA_GROUP=$(output campus-infra LambdaGroup)
  SEARCH_IP=$(output campus-infra SearchPrivateIp)
  export SUBNET_A SUBNET_B LAMBDA_GROUP SEARCH_IP
}

# Obtiene y valida las cinco URL de API Gateway que usará Nginx.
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

# Ejecuta Serverless en la carpeta de infraestructura con la región y el entorno elegidos.
infrastructure() (
  cd infrastructure
  serverless "$1" --stage "$STAGE" --region "$AWS_REGION"
)

# Crea o actualiza los recursos que necesitan las API y la búsqueda.
deploy_infrastructure() {
  # 1. Si la web ya existe, reutiliza sus direcciones de API durante la actualización.
  if verify_stack campus-infra && [[ $(output campus-infra Host) != None ]]; then
    load_apis
  fi
  # 2. Despliega la infraestructura base con CloudFormation.
  infrastructure deploy
  # 3. Lee las salidas de red para que las funciones puedan acceder al buscador.
  load_network
}

# Habilita las instancias web y comprueba su disponibilidad en el balanceador.
deploy_frontend() {
  # 1. Recoge las URL asignadas tras publicar las API.
  load_apis
  # 2. Actualiza la pila para configurar las EC2 web y el balanceador.
  infrastructure deploy
  # 3. Espera a que todas las instancias web superen el control de salud.
  wait_frontend
}
