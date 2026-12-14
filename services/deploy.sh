#!/usr/bin/env bash

# El plan y el despliegue recorren las API en el mismo orden.
api_services=(users organizations schedules courses purchases)

# Lee el nombre que Serverless usa como prefijo de la pila.
service_name() {
  local name
  name=$(awk '/^service:/ { print $2; exit }' "$1/serverless.yml")
  [[ -n $name ]] || fail "Falta el nombre de servicio en $1/serverless.yml"
  echo "$name"
}

# Copia el código y la configuración del servicio sin alterar sus rutas de importación.
package_service() {
  local name=$1 destination=$2
  local source_dir="services/$name"
  # 1. Prepara la carpeta compartida y copia los manifiestos de Serverless e IAM.
  mkdir -p "$destination/shared"
  cp "$source_dir"/*.yml "$destination/"

  # 2. Coloca los controladores y las dependencias donde los espera Python o Node.js.
  case "$name" in
    users|organizations)
      cp -R services/shared/python "$destination/shared/"
      cp -R "$source_dir/handlers" "$source_dir/openapi.json" "$destination/" ;;
    *)
      mkdir "$destination/$name"
      cp -R services/shared/node "$destination/shared/"
      cp -R "$source_dir/handlers" "$destination/$name/"
      # Los consumidores de eventos no publican una API HTTP.
      if [[ $name != streams ]]; then
        cp "$source_dir/openapi.json" "$destination/$name/"
      fi ;;
  esac
}

# Prepara un único servicio para inspeccionarlo en local o desplegarlo en AWS.
service() (
  local name=$1 action=$2 stack destination
  # 1. Acepta solo los servicios definidos en el proyecto.
  case "$name" in
    users|organizations|courses|schedules|purchases|streams) ;;
    *) fail "Servicio desconocido: $name" ;;
  esac

  # 2. Antes de desplegar, comprueba que la pila sea propia o aún no exista.
  if [[ $action == deploy ]]; then
    stack=$(service_name "services/$name")
    verify_stack "$stack" || true
  fi

  # 3. Prepara el paquete en una carpeta temporal independiente.
  mkdir -p "$ROOT/.build"
  destination=$(mktemp -d "$ROOT/.build/$name.XXXXXX")
  package_service "$name" "$destination"
  # 4. Para las pruebas locales, devuelve la ruta del paquete y termina aquí.
  if [[ $action == inspect ]]; then
    printf '%s\n' "$destination"
    return
  fi

  # 5. Ejecuta Serverless desde el paquete con el entorno y la región seleccionados.
  cd "$destination"
  serverless "$action" --stage "$STAGE" --region "$AWS_REGION"
)

# Publica una API concreta o recorre las cinco API en el orden indicado.
deploy_api() {
  local name
  if [[ $1 != all ]]; then
    service "$1" deploy
    return
  fi
  for name in "${api_services[@]}"; do
    service "$name" deploy
  done
}
