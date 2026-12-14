#!/usr/bin/env bash
set -euo pipefail
cd /opt/campus
install -m 755 infrastructure/scripts/update.sh /usr/local/bin/update.sh
ln -sf /usr/local/bin/update.sh /home/ubuntu/update.sh
apt-get install -y python3-venv
# Elasticsearch necesita suficientes regiones de memoria para abrir sus índices.
echo 'vm.max_map_count=1048576' >/etc/sysctl.d/80-elastic.conf
sysctl -p /etc/sysctl.d/80-elastic.conf
docker pull elasticsearch:8.19.10
python3 -m venv /opt/search-env
/opt/search-env/bin/pip install -r search/requirements.txt

# FastAPI administra los contenedores desde el host de búsqueda.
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
systemctl daemon-reload
systemctl enable campus-search
systemctl restart campus-search
curl -fsS --retry 12 --retry-connrefused http://localhost:8080/health
