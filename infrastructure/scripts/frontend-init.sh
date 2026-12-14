#!/usr/bin/env bash
set -euo pipefail
cd /opt/campus
# 1. Instala el comando de actualización de la instancia web.
install -m 755 infrastructure/scripts/update.sh /usr/local/bin/update.sh
ln -sf /usr/local/bin/update.sh /home/ubuntu/update.sh
# 2. Reserva memoria de intercambio para compilar TypeScript en instancias pequeñas.
if [[ ! -f /swapfile ]]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 3. Compila la web, configura Nginx con las URL de las API y espera a que responda.
docker compose --env-file /etc/campus.env -f frontend/docker-compose.yml up -d --build --wait
