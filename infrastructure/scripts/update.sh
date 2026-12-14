#!/usr/bin/env bash
set -euo pipefail
# 1. Solicita los permisos del sistema necesarios para actualizar la instancia.
if (( EUID != 0 )); then
  exec sudo /usr/local/bin/update.sh "$@"
fi

cd /opt/campus
# 2. Bloquea las actualizaciones simultáneas en esta máquina.
exec 9>/run/campus-update.lock
flock -n 9 || { echo "Actualización en curso"; exit 1; }
# 3. Guarda el commit actual y descarga las referencias de la rama main.
previous=$(git rev-parse HEAD)
git fetch origin main --tags
target=$(git rev-parse --verify --end-of-options "${1:-origin/main}^{commit}")

# 4. Comprueba que el commit elegido pertenezca al historial de main.
git merge-base --is-ancestor "$target" origin/main

# Activa el commit indicado y ejecuta la instalación que corresponde a esta EC2.
apply_version() {
  git checkout --detach "$1" || return 1
  # Solo las instancias web reciben las URL de API Gateway.
  if [[ -e /etc/campus.env ]]; then
    bash infrastructure/scripts/frontend-init.sh
  else
    bash infrastructure/scripts/search-init.sh
  fi
}

# 5. Aplica la versión elegida y, si falla, intenta restaurar el commit anterior.
if ! apply_version "$target"; then
  echo "Falló la actualización. Restaurando $previous" >&2
  apply_version "$previous"
  exit 1
fi
printf 'Versión activa %s\n' "$target"
