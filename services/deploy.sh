#!/usr/bin/env bash

# El paquete conserva las rutas que usa cada runtime para importar código compartido.
package_service() {
  local name=$1 destination=$2
  local source_dir="services/$name"
  mkdir -p "$destination/shared"
  cp "$source_dir"/*.yml "$destination/"

  case "$name" in
    users|organizations)
      cp -R services/shared/python "$destination/shared/"
      cp -R "$source_dir/handlers" "$source_dir/openapi.json" "$destination/" ;;
    *)
      mkdir "$destination/$name"
      cp -R services/shared/node "$destination/shared/"
      cp -R "$source_dir/handlers" "$destination/$name/"
      if [[ $name != streams ]]; then
        cp "$source_dir/openapi.json" "$destination/$name/"
      fi ;;
  esac
}

service() (
  local name=$1 action=$2 stack destination
  case "$name" in
    users|organizations|courses|schedules|purchases|streams) ;;
    *) fail "Servicio desconocido: $name" ;;
  esac

  if [[ $action == deploy ]]; then
    stack=$(awk '/^service:/ { print $2 }' "services/$name/serverless.yml")
    # Una pila ausente permite el primer despliegue. Una pila ajena detiene el proceso.
    verify_stack "$stack" || true
  fi

  mkdir -p "$ROOT/.build"
  destination=$(mktemp -d "$ROOT/.build/$name.XXXXXX")
  package_service "$name" "$destination"
  if [[ $action == inspect ]]; then
    printf '%s\n' "$destination"
    return
  fi

  cd "$destination"
  serverless "$action" --stage "$STAGE" --region "$AWS_REGION"
)

deploy_api() {
  local name
  if [[ $1 != all ]]; then
    service "$1" deploy
    return
  fi
  for name in users organizations schedules courses purchases; do
    service "$name" deploy
  done
}
