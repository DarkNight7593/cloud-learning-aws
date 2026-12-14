#!/usr/bin/env bash

# Espera a que el balanceador marque como saludables todas las instancias web.
wait_frontend() {
  local group count attempt
  group=$(output campus-infra TargetGroup)

  # EC2 puede estar activa mientras Docker todavía compila la web.
  for ((attempt=0; attempt<60; attempt++)); do
    count=$(aws elbv2 describe-target-health --target-group-arn "$group" \
      --query "length(TargetHealthDescriptions[?TargetHealth.State=='healthy'])" --output text)
    if [[ $count == "$FRONTEND_INSTANCES" ]]; then
      return
    fi
    sleep 15
  done
  fail "Frontend incompleto. Revisa cloud-init-output.log en EC2."
}

# Muestra los recursos desplegados, la salud de las instancias y la URL del campus.
status() {
  local group
  # 1. Consulta las salidas de infraestructura del entorno.
  aws cloudformation describe-stacks --stack-name "campus-infra-$STAGE" \
    --query 'Stacks[0].Outputs[*].[OutputKey,OutputValue]' --output table
  group=$(output campus-infra TargetGroup)
  # 2. Termina aquí si la pila todavía no tiene un grupo de destino.
  if [[ $group == None ]]; then
    return
  fi

  # 3. Comprueba cada instancia y muestra la URL según la configuración de HTTPS.
  aws elbv2 describe-target-health --target-group-arn "$group" \
    --query 'TargetHealthDescriptions[*].[Target.Id,TargetHealth.State]' --output table
  if [[ $TLS == yes ]]; then
    echo "https://$PUBLIC_DOMAIN"
  else
    echo "http://$(output campus-infra Host)"
  fi
}
