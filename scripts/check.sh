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
        AWS_PROFILE|AWS_REGION|STAGE|FRONTEND_INSTANCE_TYPE|SEARCH_INSTANCE_TYPE|FRONTEND_INSTANCES|ALLOW_HTTP_DEMO)
          export "$key=${value%$'\r'}" ;;
        *) fail "Variable desconocida. Revisa .env.example" ;;
      esac
    done <.env
  fi
  # 2. Aplica los valores predeterminados a los campos sin configurar.
  export AWS_REGION=${AWS_REGION:-us-east-1} STAGE=${STAGE:-dev}
  export AWS_DEFAULT_REGION=$AWS_REGION AWS_PAGER="" WEB_ENABLED=no
  export FRONTEND_INSTANCE_TYPE=${FRONTEND_INSTANCE_TYPE:-t4g.micro} SEARCH_INSTANCE_TYPE=${SEARCH_INSTANCE_TYPE:-t4g.small}
  export FRONTEND_INSTANCES=${FRONTEND_INSTANCES:-2}
  # 3. Valida el nombre del entorno y el número de instancias web.
  [[ $STAGE =~ ^[a-z][a-z0-9-]{0,11}$ && $STAGE != local ]] || fail "Revisa STAGE"
  [[ $FRONTEND_INSTANCES =~ ^[12]$ ]] || fail "FRONTEND_INSTANCES admite 1 o 2"
  # La imagen de Ubuntu es ARM64 y los créditos estándar requieren instancias de ráfaga.
  [[ $FRONTEND_INSTANCE_TYPE == t4g.* && $SEARCH_INSTANCE_TYPE == t4g.* ]] || fail "La plantilla requiere instancias T4g con Ubuntu ARM64. Revisa .env.example"
}

# Comprueba que Git, Node.js, Serverless y Python estén disponibles.
check_tools() {
  for tool in git node serverless python3; do
    command -v "$tool" >/dev/null || fail "Falta $tool"
  done
  echo "Herramientas encontradas. Verifica tu sesión de Serverless v4 antes de desplegar."
}

# Muestra la cuenta que usará el despliegue, la región y el entorno.
check_account() {
  command -v aws >/dev/null || fail "Falta AWS CLI"
  account=$(aws sts get-caller-identity --query Account --output text)
  echo "Cuenta $account · $AWS_REGION · $STAGE"
}

# Exige permiso explícito para publicar la demo sin cifrado.
require_demo_http() {
  [[ ${ALLOW_HTTP_DEMO:-false} == true ]] || fail "Usa ALLOW_HTTP_DEMO=true solo para pruebas HTTP con datos ficticios."
}

# Obtiene de origin el proyecto público que clonarán las EC2 por HTTPS.
prepare_release() {
  local origin
  origin=$(git remote get-url origin 2>/dev/null) || fail "Configura el remoto origin de GitHub."
  origin=${origin%/}
  origin=${origin%.git}
  [[ $origin =~ ^(https://github\.com/|git@github\.com:|ssh://git@github\.com/)([A-Za-z0-9_-]+/[A-Za-z0-9_.-]+)$ ]] ||
    fail "Usa un origin de GitHub público por HTTPS o SSH, sin tokens en la URL."
  export DEPLOY_REPO=${BASH_REMATCH[2]}

  # El código descargado debe coincidir con la copia local.
  DEPLOY_SHA=$(git rev-parse HEAD)
  export DEPLOY_SHA
  [[ -z $(git status --porcelain) ]] || fail "Usa una copia limpia para desplegar"
  [[ $(git ls-remote "https://github.com/$DEPLOY_REPO.git" refs/heads/main | cut -f1) == "$DEPLOY_SHA" ]] ||
    fail "HEAD debe coincidir con main publicado"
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
