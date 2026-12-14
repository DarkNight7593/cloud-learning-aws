import json
import os
import subprocess
from functools import lru_cache
from pathlib import Path
from threading import Lock

import requests
from fastapi import HTTPException

SHARED = os.getenv("ELASTIC_URL")
MAPPING = json.loads((Path(__file__).parents[1] / "mappings/courses.json").read_text())
LOCK = Lock()


# Ejecuta Docker con un límite de tiempo y devuelve su salida.
def docker(*args):
    return subprocess.run(["docker", *args], capture_output=True, text=True, check=True, timeout=10).stdout.strip()


# Obtiene y guarda en caché la dirección del índice de cada institución.
@lru_cache(maxsize=32)
def index(tenant):
    if SHARED:
        return f"{SHARED}/cursos-{tenant}"
    port = docker("port", "campus-" + tenant, "9200/tcp").split(":")[-1]
    return f"http://127.0.0.1:{int(port)}/cursos"


# Crea un contenedor por institución si hay capacidad y aún no existe.
def ensure_container(tenant):
    name = "campus-" + tenant
    names = docker("ps", "-a", "--filter", "label=campus.search", "--format", "{{.Names}}").splitlines()
    if name in names:
        return
    if len(names) >= int(os.getenv("MAX_TENANTS", "3")):
        raise HTTPException(409, "Límite de organizaciones alcanzado.")

    # El puerto asignado por Docker solo se publica en la interfaz local.
    docker(
        "run", "-d", "--name", name, "--label", "campus.search",
        "--restart", "unless-stopped", "--memory", "950m",
        "-p", "127.0.0.1::9200",
        "-v", name + ":/usr/share/elasticsearch/data",
        "-e", "discovery.type=single-node",
        "-e", "xpack.security.enabled=false",
        "-e", "xpack.ml.enabled=false",
        "-e", "ingest.geoip.downloader.enabled=false",
        "-e", "ES_JAVA_OPTS=-Xms320m -Xmx320m",
        "elasticsearch:8.19.10",
    )


# Prepara el índice y comprueba si Elasticsearch ya acepta consultas.
def prepare(tenant):
    # Dos solicitudes simultáneas no deben crear el mismo índice.
    with LOCK:
        if not SHARED:
            ensure_container(tenant)
            index.cache_clear()
        url = index(tenant)
        status = requests.head(url, timeout=3)
        if status.status_code == 404:
            requests.put(url, json=MAPPING, timeout=10).raise_for_status()
            status = requests.head(url, timeout=3)
        return status.ok
