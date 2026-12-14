"""Emula únicamente el transporte REST de API Gateway."""
from pathlib import Path

import uvicorn
import yaml
from fastapi import FastAPI, Request, Response
from starlette.concurrency import run_in_threadpool

from ingestion.main import seed, CATALOGS, provision
from organizations.handlers import main as org
from users.handlers import main as users
from shared.python.http_api import db, table

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
routes = {}


# Adapta las tablas de Serverless a DynamoDB Local y crea las que faltan.
def create_tables(resources, existing):
    for resource in resources.values():
        if resource["Type"] != "AWS::DynamoDB::Table":
            continue
        props = resource["Properties"].copy()
        props["TableName"] = props["TableName"].replace("${sls:stage}", "local")
        props.pop("TimeToLiveSpecification", None)
        if "StreamSpecification" in props:
            props["StreamSpecification"] = {**props["StreamSpecification"], "StreamEnabled": True}
        if props["TableName"] not in existing:
            db.create_table(**props)


# Conecta las rutas HTTP con sus funciones Python y excluye las que requieren IAM.
def register_routes(module, functions):
    for fn in functions.values():
        handler = getattr(module, fn["handler"].split(".")[-1])
        for event in fn["events"]:
            http = event["http"]
            if not http.get("authorizer"):
                routes[(http["method"].upper(), http["path"])] = handler


# Carga el catálogo la primera vez y comprueba el buscador en los reinicios.
def prepare_catalog(tenant, name):
    key = {"tenant_id": tenant}
    org_table = table("org")
    existing = org_table.get_item(Key=key).get("Item", {})
    if existing.get("initialized"):
        provision(tenant, name)
        return
    seed(tenant)
    org_table.update_item(
        Key=key,
        UpdateExpression="SET initialized=:ready",
        ExpressionAttributeValues={":ready": True},
    )


# Prepara las tablas, las rutas y los catálogos antes de iniciar el servidor.
def bootstrap():
    modules = {"organizations": org, "users": users}
    existing = db.meta.client.list_tables()["TableNames"]
    for file in Path("services").glob("*/serverless.yml"):
        config = yaml.safe_load(file.read_text())
        create_tables(config["resources"]["Resources"], existing)
        module = modules.get(file.parent.name)
        if module:
            register_routes(module, config["functions"])
    for tenant, name in CATALOGS.items():
        prepare_catalog(tenant, name)


# Indica a Docker que el servicio de identidad responde.
@app.get("/health")
def health():
    return {"ok": True}


# Convierte una petición local en un evento de API Gateway y devuelve la respuesta de la Lambda.
@app.api_route("/{path:path}", methods=["GET", "POST", "PUT"])
async def gateway(path: str, request: Request):
    action = routes.get((request.method, "/" + path))
    if not action:
        return Response(status_code=404)
    event = {
        "httpMethod": request.method,
        "headers": dict(request.headers),
        "body": (await request.body()).decode(),
        "queryStringParameters": dict(request.query_params),
    }
    result = await run_in_threadpool(action, event, None)
    return Response(result["body"], status_code=result["statusCode"], headers=result["headers"])


if __name__ == "__main__":
    bootstrap()
    uvicorn.run(app, host="0.0.0.0", port=8000, access_log=False)
