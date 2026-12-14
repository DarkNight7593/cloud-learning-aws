#!/usr/bin/env bash
set -euo pipefail
cd /opt/campus
install -m 755 infrastructure/scripts/update.sh /usr/local/bin/update.sh
ln -sf /usr/local/bin/update.sh /home/ubuntu/update.sh
# El compilador de TypeScript puede exceder la memoria de una micro.
if [[ ! -f /swapfile ]]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# La configuración de cada entorno vive fuera del repositorio.
docker compose --env-file /etc/campus.env -f frontend/docker-compose.yml up -d --build --wait
