import os
import re
import secrets
import time

from boto3.dynamodb.conditions import Key

from shared.python.credentials import hash_password, publico, verificar
from shared.python.http_api import (
    document, endpoint, pages, profile, require, session, session_key, table, tenant_id, text,
)

# Entrega el contrato OpenAPI de usuarios.
Lambda_Doc = document(__file__)
SESSION_SECONDS = 3600
MEMBER_ROLES = ("alumno", "instructor")


# Forma la clave de la cuenta con la institución, el perfil y el DNI.
def identity(data, tenant):
    role = data.get("rol")
    dni = text(data.get("dni"), 8)
    require(role in (*MEMBER_ROLES, "admin") and re.fullmatch("[0-9]{8}", dni))
    return {"tenant_id_rol": f"{tenant}#{role}", "dni": dni}


# Comprueba que la contraseña tenga entre 10 y 128 caracteres.
def password(data):
    value = data.get("password")
    require(isinstance(value, str) and 10 <= len(value) <= 128, 400, "Usa de 10 a 128 caracteres.")
    return value


# Escribe o elimina la cookie de sesión según su duración.
def cookie(out, value="", duration=0):
    secure = "" if os.getenv("ALLOW_HTTP_DEMO") == "true" else "; Secure"
    out["Set-Cookie"] = f"campus={value}; Path=/; HttpOnly; SameSite=Strict; Max-Age={duration}{secure}"


# Registra estudiantes y permite al administrador dar de alta instructores.
@endpoint
def Lambda_CrearUsuario(data, headers, out):
    role = data.get("rol")
    require(role in MEMBER_ROLES, 403, "Perfil restringido.")
    # Un instructor siempre pertenece a la institución de quien lo registra.
    if role == "instructor":
        tenant = profile(headers, admin=True)["tenant_id"]
    else:
        tenant = tenant_id(data)
    require("Item" in table("org").get_item(Key={"tenant_id": tenant}), 404, "Organización desconocida.")
    user = {
        **identity(data, tenant),
        "rol": role,
        "full_name": text(data.get("full_name")),
        "password": hash_password(password(data)),
    }
    table("usuario").put_item(Item=user, ConditionExpression="attribute_not_exists(dni)")
    return publico(user)


# Verifica las credenciales, guarda la sesión y envía su cookie.
@endpoint
def Lambda_LoginUsuario(data, headers, out):
    tenant = tenant_id(data)
    user = table("usuario").get_item(Key=identity(data, tenant), ConsistentRead=True).get("Item")
    secret = password(data)
    require(user and verificar(secret, user["password"]), 401, "Revisa tu institución, rol y credenciales.")
    token = secrets.token_hex(32)
    table("token").put_item(Item={
        **publico(user),
        **session_key(tenant, token),
        "expires_at": int(time.time()) + SESSION_SECONDS,
    })
    cookie(out, f"{tenant}.{token}", SESSION_SECONDS)
    return {**publico(user), "tenant": tenant}


# Revoca la sesión en DynamoDB y borra la cookie del navegador.
@endpoint
def Lambda_Logout(data, headers, out):
    item = session(headers)
    if item:
        table("token").delete_item(Key={k: item[k] for k in ("tenant_id", "token")})
    cookie(out)
    return {"ok": True}


# Devuelve el perfil y la institución de la sesión activa.
@endpoint
def Lambda_ValidarTokenAcceso(data, headers, out):
    user = profile(headers)
    return {**publico(user), "tenant": user["tenant_id"]}


# Lista estudiantes e instructores de la institución del administrador.
@endpoint
def Lambda_ListarUsuario(data, headers, out):
    tenant = profile(headers, admin=True)["tenant_id"]
    roles = [data["rol"]] if data.get("rol") else MEMBER_ROLES
    require(all(role in MEMBER_ROLES for role in roles))
    members = []
    for role in roles:
        rows = pages(
            table("usuario").query,
            KeyConditionExpression=Key("tenant_id_rol").eq(f"{tenant}#{role}"),
            ConsistentRead=True,
            ProjectionExpression="dni, full_name, rol",
        )
        members.extend(publico(row) for row in rows)
    return members


# Busca una cuenta por perfil y DNI dentro de la institución del administrador.
@endpoint
def Lambda_BuscarUsuario(data, headers, out):
    user = profile(headers, admin=True)
    target = table("usuario").get_item(Key=identity(data, user["tenant_id"])).get("Item")
    require(target, 404, "Usuario desconocido.")
    return publico(target)
