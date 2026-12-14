#!/usr/bin/env bash
# Se empaqueta una carpeta aislada por servicio. Lambda proporciona boto3 y el SDK JS v3.
service() (
  name=$1
  case "$name" in
    users|organizations|courses|schedules|purchases|streams) ;;
    *) fail "Servicio desconocido: $name" ;;
  esac
  stack=$(awk '/^service:/ { print $2 }' "services/$name/serverless.yml")
  if [[ $2 == deploy ]]; then verify_stack "$stack" || true; fi
  mkdir -p "$ROOT/.build"
  dest=$(mktemp -d "$ROOT/.build/$name.XXXXXX")
  cp services/"$name"/*.yml "$dest/"
  if [[ $name == users || $name == organizations ]]; then
    cp -R services/"$name"/handlers services/"$name"/openapi.json "$dest/"
    mkdir "$dest/shared"
    cp -R services/shared/python "$dest/shared/"
  else
    stack=$(awk '/^service:/ { print $2 }' "services/$name/serverless.yml")
  if [[ $2 == deploy ]]; then verify_stack "$stack" || true; fi
  mkdir -p "$dest/$name" "$dest/shared"
    cp -R services/shared/node "$dest/shared/"
    cp -R services/"$name"/handlers "$dest/$name/"
    if [[ $name != streams ]]; then cp services/"$name"/openapi.json "$dest/$name/"; fi
  fi
  cd "$dest"
  if [[ $2 == inspect ]]; then
    printf '%s\n' "$dest"
  else
    serverless "$2" --stage "$STAGE" --region "$AWS_REGION"
  fi
)

deploy_api() {
  if [[ $1 == all ]]; then
    for name in users organizations schedules courses purchases; do service "$name" deploy; done
  else service "$1" deploy
  fi
}
