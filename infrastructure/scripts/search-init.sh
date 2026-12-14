#!/usr/bin/env bash
set -euo pipefail
cd /opt/campus
# 1. Instala el comando de actualización del servidor de búsqueda.
install -m 755 infrastructure/scripts/update.sh /usr/local/bin/update.sh
ln -sf /usr/local/bin/update.sh /home/ubuntu/update.sh
# 2. Prepara Python y ajusta la memoria virtual que necesita Elasticsearch.
apt-get install -y python3-venv
echo 'vm.max_map_count=1048576' >/etc/sysctl.d/80-elastic.conf
sysctl -p /etc/sysctl.d/80-elastic.conf
# 3. Descarga la imagen de Elasticsearch y prepara las dependencias de FastAPI.
docker pull elasticsearch:8.19.10
python3 -m venv /opt/search-env
/opt/search-env/bin/pip install -r search/requirements.txt

# 4. Configura FastAPI como servicio del host con acceso a los contenedores de Docker.
id campus >/dev/null 2>&1 || useradd --system --create-home --groups docker campus
cat >/etc/systemd/system/campus-search.service <<'UNIT'
[Unit]
After=docker.service network-online.target
Requires=docker.service
[Service]
User=campus
WorkingDirectory=/opt/campus/search
ExecStart=/opt/search-env/bin/uvicorn app.main:app --host 0.0.0.0 --port 8080 --no-access-log
Restart=on-failure
NoNewPrivileges=true
[Install]
WantedBy=multi-user.target
UNIT
# 5. Activa el servicio al arrancar y reinícialo con la configuración actual.
systemctl daemon-reload
systemctl enable campus-search
systemctl restart campus-search
# 6. Comprueba que FastAPI responda en el puerto 8080.
curl -fsS --retry 12 --retry-connrefused http://localhost:8080/health
