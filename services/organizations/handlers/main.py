import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from shared.python.http_api import Problem, document, endpoint, pages, profile, require, table, tenant_id, text

# Entrega el contrato OpenAPI de organizaciones.
Lambda_Doc = document(__file__)


# Solicita el índice a FastAPI y distingue falta de capacidad de fallos temporales.
def prepare_index(tenant):
    request = Request(os.environ["FASTAPI_URL"] + "/crear-tenant",
                      data=json.dumps({"tenant_id": tenant}).encode(),
                      headers={"Content-Type": "application/json"})
    try:
        with urlopen(request, timeout=18) as response:
            require(response.status == 200, 503, "Buscador en preparación. Reintenta en un minuto.")
    except HTTPError as error:
        if error.code == 409:
            raise Problem(422, "Capacidad de búsqueda agotada.") from error
        raise Problem(503, "Error del buscador.") from error
    except (URLError, TimeoutError) as error:
        raise Problem(503, "Buscador en preparación.") from error


# Prepara la búsqueda y registra la institución si todavía no existe.
@endpoint
def Lambda_CrearOrganizacion(data, headers, out):
    # API Gateway exige una firma IAM para esta ruta.
    tenant = tenant_id(data)
    name = text(data.get("nombre"))
    prepare_index(tenant)
    existing = table("org").get_item(Key={"tenant_id": tenant}, ConsistentRead=True).get("Item")
    if existing:
        return {"id": tenant, "nombre": existing["nombre"]}
    table("org").put_item(Item={"tenant_id": tenant, "nombre": name},
                          ConditionExpression="attribute_not_exists(tenant_id)")
    return {"id": tenant, "nombre": name}


# Ordena las instituciones por nombre para el formulario de acceso.
@endpoint
def Lambda_ListarOrg(data, headers, out):
    return sorted([{"id": row["tenant_id"], "nombre": row["nombre"]}
                   for row in pages(table("org").scan)], key=lambda row: row["nombre"])


# Consulta los datos de la institución vinculada a la sesión.
@endpoint
def Lambda_BuscarOrg(data, headers, out):
    tenant = profile(headers)["tenant_id"]
    return table("org").get_item(Key={"tenant_id": tenant})["Item"]


# Permite al administrador cambiar el nombre de su institución.
@endpoint
def Lambda_ModiOrg(data, headers, out):
    tenant = profile(headers, admin=True)["tenant_id"]
    return table("org").update_item(
        Key={"tenant_id": tenant}, UpdateExpression="SET nombre=:name",
        ExpressionAttributeValues={":name": text(data.get("nombre"))},
        ConditionExpression="attribute_exists(tenant_id)", ReturnValues="ALL_NEW"
    )["Attributes"]
