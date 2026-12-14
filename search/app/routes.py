import requests
from fastapi import APIRouter, Response

from .elasticsearch import index, prepare
from .schemas import Course, Organization, Search, Tenant

router = APIRouter()


# Prepara la búsqueda de la institución y devuelve HTTP 202 si sigue arrancando.
@router.post("/crear-tenant")
def crear_tenant(data: Organization, response: Response):
    try:
        available = prepare(data.tenant_id)
    except requests.RequestException:
        available = False
    if not available:
        response.status_code = 202
    return {"ready": available}


# Crea o reemplaza el documento del curso en el índice de su institución.
@router.put("/documentos/{tenant}/{course}")
def upsert(tenant: Tenant, course: Course, document: dict):
    requests.put(f"{index(tenant)}/_doc/{course}", json=document, timeout=4).raise_for_status()
    return {"ok": True}


# Elimina el curso del índice y acepta que ya se haya retirado.
@router.delete("/documentos/{tenant}/{course}")
def remove(tenant: Tenant, course: Course):
    result = requests.delete(f"{index(tenant)}/_doc/{course}", timeout=4)
    if result.status_code != 404:
        result.raise_for_status()
    return {"ok": True}


# Busca por texto y rango de precios y devuelve los identificadores de los cursos.
@router.post("/buscar")
def search(data: Search):
    filters = [{"range": {"precio": {"gte": data.precio_min, "lte": data.precio_max}}}]
    # El nombre pesa más y los prefijos permiten buscar mientras se escribe.
    matches = [
        {"multi_match": {"query": data.q, "fields": ["nombre^3", "descripcion", "instructor_nombre"],
                         "fuzziness": "AUTO"}},
        {"multi_match": {"query": data.q, "fields": ["nombre.prefix", "descripcion.prefix"]}}
    ]
    query = {"bool": {"filter": filters, "should": matches, "minimum_should_match": 1}}
    result = requests.post(index(data.tenant_id) + "/_search", timeout=4,
                           json={"query": query, "size": 500, "_source": ["curso_id"]})
    result.raise_for_status()
    return [hit["_source"]["curso_id"] for hit in result.json()["hits"]["hits"]]
