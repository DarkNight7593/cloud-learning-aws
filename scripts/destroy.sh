#!/usr/bin/env bash
destroy() {
  echo "Se eliminarán las instancias y sus discos, la red y las API. Se conservan DynamoDB y S3 con sus posibles costes."
  read -r -p "Escribe $account/$STAGE para continuar: " confirmation
  [[ $confirmation == "$account/$STAGE" ]] || fail "Cancelado"
  # Los consumidores deben soltar las referencias a los streams antes de retirar las tablas.
  local stack
  for stack in sync-elasticsearch api-compras api-curso api-horario api-usuario api-org campus-infra; do
    verify_stack "$stack" || continue
    aws cloudformation delete-stack --stack-name "$stack-$STAGE"
    aws cloudformation wait stack-delete-complete --stack-name "$stack-$STAGE"
  done
}
