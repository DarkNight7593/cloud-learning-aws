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


def docker(*args):
    return subprocess.run(["docker", *args], capture_output=True, text=True, check=True, timeout=10).stdout.strip()


@lru_cache(maxsize=32)
def index(tenant):
    if SHARED:
        return f"{SHARED}/cursos-{tenant}"
    port = docker("port", "campus-" + tenant, "9200/tcp").split(":")[-1]
    return f"http://127.0.0.1:{int(port)}/cursos"


def prepare(tenant):
    with LOCK:
        if not SHARED:
            name = "campus-" + tenant
            names = docker("ps", "-a", "--filter", "label=campus.search", "--format", "{{.Names}}").splitlines()
            if name not in names:
                if len(names) >= int(os.getenv("MAX_TENANTS", "3")):
                    raise HTTPException(409, "Límite de organizaciones alcanzado.")
                docker("run", "-d", "--name", name, "--label", "campus.search",
                       "--restart", "unless-stopped", "--memory", "950m", "-p", "127.0.0.1::9200",
                       "-v", name + ":/usr/share/elasticsearch/data",
                       "-e", "discovery.type=single-node", "-e", "xpack.security.enabled=false",
                       "-e", "xpack.ml.enabled=false", "-e", "ingest.geoip.downloader.enabled=false",
                       "-e", "ES_JAVA_OPTS=-Xms320m -Xmx320m", "elasticsearch:8.19.10")
            index.cache_clear()
        url = index(tenant)
        if requests.head(url, timeout=3).status_code == 404:
            requests.put(url, json=MAPPING, timeout=10).raise_for_status()
        return requests.head(url, timeout=3).ok
