#!/usr/bin/env bash
set -euo pipefail
cd /opt/campus
# 1. Instala el comando de actualización del servidor de búsqueda.
install -m 755 infrastructure/scripts/update.sh /usr/local/bin/update.sh
ln -sf /usr/local/bin/update.sh /home/ubuntu/update.sh
# 2. Ajusta el límite de regiones de memoria que necesita Elasticsearch.
echo 'vm.max_map_count=1048576' >/etc/sysctl.d/80-elastic.conf
sysctl -p /etc/sysctl.d/80-elastic.conf

# 3. Arranca un nodo compartido y publica únicamente la API de búsqueda.
docker compose -f search/docker-compose.yml -f search/compose.ec2.yml up -d --build --wait

# 4. Confirma que el host puede alcanzar FastAPI.
curl -fsS --retry 12 --retry-connrefused http://localhost:8080/health
