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


def bootstrap():
    existing = db.meta.client.list_tables()["TableNames"]
    for file in Path("services").glob("*/serverless.yml"):
        config = yaml.safe_load(file.read_text())
        for resource in config["resources"]["Resources"].values():
            if resource["Type"] != "AWS::DynamoDB::Table":
                continue
            props = resource["Properties"]
            props["TableName"] = props["TableName"].replace("${sls:stage}", "local")
            props.pop("TimeToLiveSpecification", None)
            if "StreamSpecification" in props:
                props["StreamSpecification"]["StreamEnabled"] = True
            if props["TableName"] not in existing:
                db.create_table(**props)
        if file.parent.name in ("organizations", "users"):
            module = org if file.parent.name == "organizations" else users
            for fn in config["functions"].values():
                for event in fn["events"]:
                    http = event["http"]
                    if http.get("authorizer"):
                        continue
                    routes[(http["method"].upper(), http["path"])] = getattr(module, fn["handler"].split(".")[-1])
    for tenant in CATALOGS:
        if not table("org").get_item(Key={"tenant_id":tenant}).get("Item",{}).get("initialized"):
            seed(tenant)
            table("org").update_item(Key={"tenant_id":tenant},UpdateExpression="SET initialized=:y",
                                     ExpressionAttributeValues={":y": True})
        else:
            provision(tenant, CATALOGS[tenant])


@app.get("/health")
def health():
    return {"ok": True}


@app.api_route("/{path:path}", methods=["GET", "POST", "PUT"])
async def gateway(path: str, request: Request):
    action = routes.get((request.method, "/" + path))
    if not action:
        return Response(status_code=404)
    event = {"httpMethod": request.method, "headers": dict(request.headers),
             "body": (await request.body()).decode(), "queryStringParameters":dict(request.query_params)}
    result = await run_in_threadpool(action, event, None)
    return Response(result["body"], status_code=result["statusCode"], headers=result["headers"])


if __name__ == "__main__":
    bootstrap()
    uvicorn.run(app, host="0.0.0.0", port=8000, access_log=False)
