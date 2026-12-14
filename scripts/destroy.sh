#!/usr/bin/env bash
# Vacía solo el bucket de compras creado por la pila de este entorno.
empty_purchases() {
  local bucket version
  bucket=$(aws cloudformation list-stack-resources --stack-name "sync-elasticsearch-$STAGE" \
    --query "StackResourceSummaries[?LogicalResourceId=='ComprasBucket' &&
      (ResourceStatus=='CREATE_COMPLETE' || ResourceStatus=='UPDATE_COMPLETE' || ResourceStatus=='DELETE_FAILED')].PhysicalResourceId" \
    --output text)
  [[ -n $bucket ]] || return 0
  [[ $bucket == "campus-compras-$account-$AWS_REGION-$STAGE" ]] || fail "Bucket ajeno al entorno."

  # Un bucket con versiones requiere revisar también los objetos históricos.
  version=$(aws s3api get-bucket-versioning --bucket "$bucket" --expected-bucket-owner "$account" --query Status --output text)
  [[ $version == None ]] || fail "El bucket tiene historial de versiones. Revisa sus datos antes de retirarlo."
  aws s3 rm "s3://$bucket/" --recursive --only-show-errors
}

# Elimina las pilas del entorno y todos sus datos de prueba.
destroy() {
  local confirmation stack
  echo "Se eliminarán las instancias, discos, red, API, tablas y compras de S3. Los datos no se podrán recuperar."
  read -r -p "Escribe $account/$AWS_REGION/$STAGE para confirmar: " confirmation
  [[ $confirmation == "$account/$AWS_REGION/$STAGE" ]] || fail "Cancelado"

  # Retira los consumidores antes de las tablas y deja la red para el final.
  for stack in sync-elasticsearch api-compras api-curso api-horario api-org api-usuario campus-infra; do
    verify_stack "$stack" || continue
    if [[ $stack == sync-elasticsearch ]]; then
      empty_purchases
    fi
    aws cloudformation delete-stack --stack-name "$stack-$STAGE"
    aws cloudformation wait stack-delete-complete --stack-name "$stack-$STAGE"
  done
}
