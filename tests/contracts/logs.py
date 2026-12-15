"""Verifica los registros de las Lambda de Python con datos ficticios."""
import io
import json
from contextlib import redirect_stdout
from types import SimpleNamespace

from shared.python.http_api import endpoint, require


# Simula un inicio de sesión sin consultar DynamoDB.
@endpoint
def login(data, headers, out):
    require(data["valid"], 401, "Credenciales inválidas")
    out["Set-Cookie"] = "campus=secreto"
    return {"dni": data["dni"]}


context = SimpleNamespace(function_name="api-usuario-test-login", aws_request_id="prueba")
for valid, code, result in [(True, 200, "ok"), (False, 401, "rechazado")]:
    event = {
        "httpMethod": "POST",
        "headers": {"X-Campus": "web", "Cookie": "campus=privado"},
        "body": json.dumps({"valid": valid, "dni": "12345678", "password": "ficticia"}),
    }
    with redirect_stdout(io.StringIO()) as output:
        response = login(event, context)
    assert response["statusCode"] == code
    entry = json.loads(output.getvalue())
    assert entry.pop("duracion_ms") >= 0
    assert entry == {
        "tipo": "api", "funcion": context.function_name, "requestId": context.aws_request_id,
        "resultado": result, "http_status": code,
    }
print("OK · registro de sesión sin credenciales ni datos de la cuenta")
