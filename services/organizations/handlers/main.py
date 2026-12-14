import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from shared.python.http_api import document, endpoint, pages, profile, require, table, tenant_id, text

Lambda_Doc = document(__file__)


@endpoint
def Lambda_CrearOrganizacion(data, headers, out):
    # API Gateway exige una firma IAM para esta ruta.
    tenant = tenant_id(data)
    name = text(data.get("nombre"))
    request = Request(os.environ["FASTAPI_URL"] + "/crear-tenant",
                      data=json.dumps({"tenant_id": tenant}).encode(),
                      headers={"Content-Type": "application/json"})
    try:
        with urlopen(request, timeout=18) as response:
            require(response.status == 200, 503, "Buscador en preparación. Reintenta en un minuto.")
    except HTTPError as error:
        require(error.code != 409, 422, "Capacidad de búsqueda agotada.")
        require(False, 503, "Error del buscador.")
    except (URLError, TimeoutError):
        require(False, 503, "Buscador en preparación.")
    existing = table("org").get_item(Key={"tenant_id": tenant}, ConsistentRead=True).get("Item")
    if existing:
        return {"id": tenant, "nombre": existing["nombre"]}
    table("org").put_item(Item={"tenant_id": tenant, "nombre": name},
                          ConditionExpression="attribute_not_exists(tenant_id)")
    return {"id": tenant, "nombre": name}


@endpoint
def Lambda_ListarOrg(data, headers, out):
    return sorted([{"id": row["tenant_id"], "nombre": row["nombre"]}
                   for row in pages(table("org").scan)], key=lambda row: row["nombre"])


@endpoint
def Lambda_BuscarOrg(data, headers, out):
    tenant = profile(headers)["tenant_id"]
    return table("org").get_item(Key={"tenant_id": tenant})["Item"]


@endpoint
def Lambda_ModiOrg(data, headers, out):
    tenant = profile(headers, admin=True)["tenant_id"]
    return table("org").update_item(
        Key={"tenant_id": tenant}, UpdateExpression="SET nombre=:name",
        ExpressionAttributeValues={":name": text(data.get("nombre"))},
        ConditionExpression="attribute_exists(tenant_id)", ReturnValues="ALL_NEW"
    )["Attributes"]
