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


def create_tables(resources, existing):
    for resource in resources.values():
        if resource["Type"] != "AWS::DynamoDB::Table":
            continue
        # La API de DynamoDB Local recibe propiedades distintas a CloudFormation.
        props = resource["Properties"].copy()
        props["TableName"] = props["TableName"].replace("${sls:stage}", "local")
        props.pop("TimeToLiveSpecification", None)
        if "StreamSpecification" in props:
            props["StreamSpecification"] = {**props["StreamSpecification"], "StreamEnabled": True}
        if props["TableName"] not in existing:
            db.create_table(**props)


def register_routes(module, functions):
    for fn in functions.values():
        handler = getattr(module, fn["handler"].split(".")[-1])
        for event in fn["events"]:
            http = event["http"]
            # El adaptador local no puede validar firmas IAM.
            if not http.get("authorizer"):
                routes[(http["method"].upper(), http["path"])] = handler


def prepare_catalog(tenant, name):
    key = {"tenant_id": tenant}
    org_table = table("org")
    existing = org_table.get_item(Key=key).get("Item", {})
    if existing.get("initialized"):
        # Al reiniciar, conserva los cambios del usuario y comprueba el buscador.
        provision(tenant, name)
        return
    seed(tenant)
    org_table.update_item(
        Key=key,
        UpdateExpression="SET initialized=:ready",
        ExpressionAttributeValues={":ready": True},
    )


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


@app.get("/health")
def health():
    return {"ok": True}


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
