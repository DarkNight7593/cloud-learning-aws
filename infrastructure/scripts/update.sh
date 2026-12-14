#!/usr/bin/env bash
set -euo pipefail
if (( EUID != 0 )); then
  exec sudo /usr/local/bin/update.sh "$@"
fi

cd /opt/campus
# Evita dos actualizaciones simultáneas en la misma máquina.
exec 9>/run/campus-update.lock
flock -n 9 || { echo "Actualización en curso"; exit 1; }
previous=$(git rev-parse HEAD)
git fetch origin main --tags
target=$(git rev-parse --verify --end-of-options "${1:-origin/main}^{commit}")

# Solo se permiten versiones publicadas en main.
git merge-base --is-ancestor "$target" origin/main

apply_version() {
  git checkout --detach "$1" || return 1
  # Solo las instancias web reciben las URL de API Gateway.
  if [[ -e /etc/campus.env ]]; then
    bash infrastructure/scripts/frontend-init.sh
  else
    bash infrastructure/scripts/search-init.sh
  fi
}

if ! apply_version "$target"; then
  echo "Falló la actualización. Restaurando $previous" >&2
  apply_version "$previous"
  exit 1
fi
printf 'Versión activa %s\n' "$target"
