#!/usr/bin/env bash
# Retira las pilas del entorno y conserva los datos de DynamoDB y S3.
destroy() {
  # 1. Explica el alcance y solicita la cuenta y el entorno como confirmación.
  echo "Se eliminarán las instancias y sus discos, la red y las API. Se conservan DynamoDB y S3 con sus posibles costes."
  read -r -p "Escribe $account/$STAGE para continuar: " confirmation
  [[ $confirmation == "$account/$STAGE" ]] || fail "Cancelado"
  # 2. Retira primero los consumidores para liberar las referencias a los streams.
  local stack
  for stack in sync-elasticsearch api-compras api-curso api-horario api-usuario api-org campus-infra; do
    # 3. Omite las pilas ausentes y detiene el proceso si encuentra una pila ajena.
    verify_stack "$stack" || continue
    # 4. Espera a que termine cada eliminación antes de pasar a la siguiente pila.
    aws cloudformation delete-stack --stack-name "$stack-$STAGE"
    aws cloudformation wait stack-delete-complete --stack-name "$stack-$STAGE"
  done
}
