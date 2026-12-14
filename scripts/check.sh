#!/usr/bin/env bash
# Muestra el motivo del error y detiene el script.
fail() { echo "$*" >&2; exit 1; }

# Carga los parámetros permitidos y comprueba la configuración del entorno.
load_config() {
  # 1. Lee las variables admitidas sin ejecutar el contenido del archivo.
  if [[ -f .env ]]; then
    while IFS='=' read -r key value || [[ -n "$key" ]]; do
      [[ -z "$key" || "$key" == '#'* ]] && continue
      case "$key" in
        AWS_PROFILE|AWS_REGION|AWS_MODE|STAGE|FRONTEND_INSTANCE_TYPE|SEARCH_INSTANCE_TYPE|FRONTEND_INSTANCES|CERTIFICATE_ARN|PUBLIC_DOMAIN|REPOSITORY_URL|ALLOW_HTTP_DEMO)
          export "$key=${value%$'\r'}" ;;
        *) fail "Variable desconocida. Revisa .env.example" ;;
      esac
    done <.env
  fi
  # 2. Completa los valores que faltan con los predeterminados del laboratorio.
  export AWS_REGION=${AWS_REGION:-us-east-1} AWS_MODE=${AWS_MODE:-academy} STAGE=${STAGE:-dev}
  export AWS_DEFAULT_REGION=$AWS_REGION AWS_PAGER="" WEB_ENABLED=no TLS=no
  export FRONTEND_INSTANCE_TYPE=${FRONTEND_INSTANCE_TYPE:-t3.micro} SEARCH_INSTANCE_TYPE=${SEARCH_INSTANCE_TYPE:-t3.medium}
  export FRONTEND_INSTANCES=${FRONTEND_INSTANCES:-2}
  # 3. Valida el modo, el nombre del entorno y el número de instancias web.
  [[ $AWS_MODE =~ ^(standard|academy)$ && $STAGE =~ ^[a-z][a-z0-9-]{0,11}$ && $STAGE != local ]] || fail "Revisa AWS_MODE y STAGE"
  [[ $FRONTEND_INSTANCES =~ ^[12]$ ]] || fail "FRONTEND_INSTANCES admite 1 o 2"
  # 4. Si hay certificado, exige el dominio y desactiva el modo HTTP de prueba.
  if [[ -n ${CERTIFICATE_ARN:-} ]]; then
    [[ -n ${PUBLIC_DOMAIN:-} ]] || fail "Configura PUBLIC_DOMAIN"
    export TLS=yes ALLOW_HTTP_DEMO=false
  fi
}

# Comprueba que Git, Node.js, Serverless y Python estén disponibles.
check_tools() {
  for tool in git node serverless python3; do
    command -v "$tool" >/dev/null || fail "Falta $tool"
  done
  echo "Herramientas encontradas. Verifica tu sesión de Serverless v4 antes de desplegar."
}

# Identifica la cuenta de AWS y, con check en Academy, comprueba el rol y el perfil del laboratorio.
check_account() {
  command -v aws >/dev/null || fail "Falta AWS CLI"
  account=$(aws sts get-caller-identity --query Account --output text)
  echo "Cuenta $account · $AWS_REGION · $STAGE · $AWS_MODE"
  if [[ $AWS_MODE == academy && $cmd == check ]]; then
    aws iam get-role --role-name LabRole --query Role.RoleName --output text
    aws iam get-instance-profile --instance-profile-name LabInstanceProfile --query InstanceProfile.InstanceProfileName --output text
  fi
}

# Comprueba qué versión descargarán las instancias EC2 y cómo se accederá a la web.
prepare_release() {
  mkdir -p .build
  # 1. Obtiene la URL de GitHub de la configuración o del remoto origin.
  export REPOSITORY_URL=${REPOSITORY_URL:-$(git remote get-url origin)}
  [[ $REPOSITORY_URL =~ ^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail "Usa una URL pública HTTPS de GitHub"
  # 2. Verifica que el commit local coincida con main y que no haya cambios pendientes.
  DEPLOY_SHA=$(git rev-parse HEAD)
  export DEPLOY_SHA
  [[ $(git ls-remote "$REPOSITORY_URL" refs/heads/main | cut -f1) == "$DEPLOY_SHA" ]] || fail "HEAD debe coincidir con main publicado"
  [[ -z $(git status --porcelain) ]] || fail "Usa una copia limpia para desplegar"
  # 3. Exige HTTPS salvo que se haya habilitado la demo HTTP de forma explícita.
  if [[ $TLS != yes && ${ALLOW_HTTP_DEMO:-false} != true ]]; then
    fail "Configura HTTPS o habilita ALLOW_HTTP_DEMO=true solo para datos ficticios."
  fi
}

# Comprueba que la pila pertenezca al proyecto y distingue su ausencia de un error de permisos.
verify_stack() {
  local owner
  if ! owner=$(aws cloudformation describe-stacks --stack-name "$1-$STAGE" \
    --query "Stacks[0].Tags[?Key=='Project'].Value | [0]" --output text 2>&1); then
    if [[ $owner == *"does not exist"* ]]; then return 1; fi
    fail "$owner"
  fi
  [[ $owner == cloud-learning-aws ]] || fail "La pila $1-$STAGE no pertenece al proyecto."
}
