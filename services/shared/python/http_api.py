"""Contrato HTTP común a API Gateway y al adaptador de pruebas."""
import hashlib
import json
import os
import re
import time
from functools import wraps
from http.cookies import SimpleCookie
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

db = boto3.resource("dynamodb")
TENANT = re.compile(r"[a-z][a-z0-9-]{2,31}")


# Abre la tabla de DynamoDB del entorno activo.
def table(name):
    return db.Table(f"{os.environ['STAGE']}-t_{name}")


class Problem(Exception):
    # Asocia un código HTTP al mensaje que recibirá el cliente.
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


# Detiene la solicitud si no se cumple una condición.
def require(condition, code=400, message="Datos inválidos."):
    if not condition:
        raise Problem(code, message)


# Valida la longitud del texto y quita los espacios de los extremos.
def text(value, limit=80):
    require(isinstance(value, str) and 1 <= len(value.strip()) <= limit)
    return value.strip()


# Comprueba que el identificador de la institución tenga el formato admitido.
def tenant_id(data):
    tenant = text(data.get("tenant_id"), 32)
    require(TENANT.fullmatch(tenant))
    return tenant


# Construye la clave de sesión con la institución y el hash del token.
def session_key(tenant, token):
    # Solo la cookie conserva el token original.
    return {"tenant_id": tenant, "token": hashlib.sha256(token.encode()).hexdigest()}


# Busca la sesión de la cookie y descarta los tokens vencidos.
def session(headers):
    cookie = SimpleCookie(headers.get("cookie", "")).get("campus")
    tenant, _, token = (cookie.value if cookie else "").partition(".")
    if not TENANT.fullmatch(tenant) or not re.fullmatch("[a-f0-9]{64}", token):
        return None
    key = session_key(tenant, token)
    item = table("token").get_item(Key=key, ConsistentRead=True).get("Item")
    if item and item["expires_at"] > time.time():
        return item


# Exige una sesión válida y, cuando corresponde, permisos de administrador.
def profile(headers, admin=False):
    item = session(headers)
    require(item, 401, "Inicia sesión de nuevo.")
    require(not admin or item["rol"] == "admin", 403, "Acceso restringido.")
    return item


# Recorre todas las páginas de una consulta de DynamoDB.
def pages(query, **kwargs):
    while True:
        data = query(**kwargs)
        yield from data["Items"]
        if "LastEvaluatedKey" not in data:
            break
        kwargs["ExclusiveStartKey"] = data["LastEvaluatedKey"]


# Lee los parámetros de consulta o valida la cabecera y decodifica el cuerpo JSON.
def request_data(event, headers):
    if event.get("httpMethod") == "GET":
        return event.get("queryStringParameters") or {}
    require(headers.get("x-campus") == "web", 403, "Solicitud no autorizada.")
    return json.loads(event.get("body") or "{}")


# Registra solo metadatos del servidor y el resultado de la petición.
def log_http(context, action, start, status):
    result = "error" if status is None or status >= 500 else "rechazado" if status >= 400 else "ok"
    print(json.dumps({
        "tipo": "api",
        "funcion": getattr(context, "function_name", action.__name__),
        "requestId": getattr(context, "aws_request_id", None),
        "duracion_ms": round((time.monotonic() - start) * 1000),
        "resultado": result,
        "http_status": status,
    }), flush=True)


# Adapta una función del servicio al formato de API Gateway.
def endpoint(action):
    # Ejecuta la operación y convierte el resultado o el error en una respuesta HTTP.
    @wraps(action)
    def handler(event, context):
        start = time.monotonic()
        status = None
        out = {"Content-Type": "application/json", "Cache-Control": "no-store"}
        try:
            headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
            data = request_data(event, headers)
            require(isinstance(data, dict))
            payload = action(data, headers, out)
            status = 200
        except Problem as error:
            status, payload = error.code, {"error": str(error)}
        except (ValueError, TypeError):
            status, payload = 400, {"error": "Solicitud inválida."}
        except ClientError as error:
            if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
            status, payload = 409, {"error": "Este registro ya existe o cambió."}
        finally:
            log_http(context, action, start, status)
        return {"statusCode": status, "headers": out, "body": json.dumps(payload, default=str)}
    return handler


# Crea el controlador que entrega el contrato OpenAPI del servicio.
def document(module):
    spec = Path(module).resolve().parents[1] / "openapi.json"
    return endpoint(lambda *_: json.loads(spec.read_text(encoding="utf-8")))
