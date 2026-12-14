"""Carga repetible de datos ficticios y alta inicial de administradores."""
import argparse
import getpass
import json
import os
import re
import secrets
import time
from decimal import Decimal
from pathlib import Path

import boto3
import requests
from botocore.exceptions import ClientError

from shared.python.credentials import hash_password
from shared.python.http_api import TENANT, table

LOCAL = os.getenv("STAGE") == "local" and os.getenv("AWS_ENDPOINT_URL_DYNAMODB") == "http://dynamodb:8000"
CATALOGS = {"udemy": "Udemy", "cursarplus": "CursarPlus", "edutec": "Edutec"}
DAYS = [["Lunes", "Miércoles"], ["Martes", "Jueves"], ["Sábado"]]


def insert(name, item, field):
    try:
        table(name).put_item(Item=item, ConditionExpression="attribute_not_exists(" + field + ")")
    except ClientError as error:
        if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise


def provision(tenant, name):
    existing = table("org").get_item(Key={"tenant_id": tenant}, ConsistentRead=True).get("Item")
    body = {"tenant_id": tenant, "nombre": name}
    for _ in range(60):
        if LOCAL:
            try:
                result = requests.post("http://search:8080/crear-tenant", json=body, timeout=12)
                if result.status_code == 200:
                    insert("org", body, "tenant_id")
                    return
            except requests.RequestException:
                pass
        else:
            event = {"headers": {"x-campus": "web"}, "httpMethod": "POST", "body": json.dumps(body)}
            result = boto3.client("lambda").invoke(
                FunctionName=f"api-org-{os.environ['STAGE']}-crearorg", Payload=json.dumps(event).encode())
            response = json.load(result["Payload"])
            if response.get("statusCode") == 422:
                raise RuntimeError("Capacidad agotada. Revisa MAX_TENANTS en el servidor de búsqueda.")
            if response.get("statusCode") == 200 or (existing and response.get("statusCode") == 409):
                return
        time.sleep(3)
    raise RuntimeError("No se pudo preparar la organización " + tenant)


def account(tenant, role, dni, name, password):
    item = {"tenant_id_rol": tenant + "#" + role, "rol": role, "dni": dni,
            "full_name": name, "password": password}
    insert("usuario", item, "dni")
    return item


def seed(tenant):
    provision(tenant, CATALOGS[tenant])
    password = hash_password("CampusLocal!2026" if LOCAL else secrets.token_urlsafe(32))
    if LOCAL:
        account(tenant, "admin", "90000001", "Valeria Ríos", password)
    teachers = [account(tenant, "instructor", str(20000001+i), n, password)
                for i, n in enumerate(["Lucía Rojas", "Bruno Vega", "Andrea León", "Diego Ortiz", "Sara Díaz"])]
    students = [account(tenant, "alumno", str(10000001+i), n, password)
                for i, n in enumerate(["Sofía Luna", "Marco Gil", "Raúl Pérez", "Eva Flores", "Pablo Cruz", "Ana Luz"])]
    path = Path(__file__).parent / "data" / (tenant + ".json")
    for number, course in enumerate(json.loads(path.read_text(encoding="utf8"), parse_float=Decimal)):
        teacher = teachers[number % len(teachers)]
        cid = f"{tenant}-{number+1:02d}"
        course.update(tenant_id=tenant, curso_id=cid, instructor_nombre=teacher["full_name"],
                      instructor_dni=teacher["dni"], tenant_instructor=tenant+"#"+teacher["dni"])
        insert("curso", course, "curso_id")
        for j, days in enumerate(DAYS):
            slot = dict(tenant_id=tenant, tenant_id_curso_id=tenant+"#"+cid, curso_id=cid,
                        horario_id=f"h{j+1}", dias=days, inicio_hora=["08:00","15:00","18:00"][j],
                        fin_hora=["10:00","17:00","20:00"][j], ocupados=0)
            if number % 3 == 1:
                student = students[number // 3 % 6]
                state = "reservado" if number % 2 else "inscrito"
                if j == number % 3:
                    slot["ocupados"] = 1
                    insert("compras", dict(**slot, tenant_id_dni_estado="#".join([tenant,student["dni"],state]),
                           alumno_dni=student["dni"], alumno_nombre=student["full_name"], estado=state,
                           curso_nombre=course["nombre"], precio=course["precio"], fecha_inicio=course["inicio"],
                           fecha_fin=course["fin"], instructor_dni=teacher["dni"], instructor_nombre=teacher["full_name"]), "curso_id")
            insert("horario", slot, "horario_id")
    print(tenant, "· catálogo procesado", flush=True)


def admin(tenant):
    if not TENANT.fullmatch(tenant):
        raise ValueError("Identificador inválido.")
    dni = input("DNI de 8 dígitos: ").strip()
    name = input("Nombre: ").strip()
    password = getpass.getpass("Contraseña de 10 a 128 caracteres: ")
    if not re.fullmatch("[0-9]{8}", dni) or not 1 <= len(name) <= 80 or not 10 <= len(password) <= 128:
        raise ValueError("Datos inválidos.")
    provision(tenant, tenant.title())
    table("usuario").put_item(Item={"tenant_id_rol": tenant+"#admin", "rol":"admin", "dni":dni,
                                "full_name":name, "password":hash_password(password)},
                              ConditionExpression="attribute_not_exists(dni)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["seed","admin"])
    parser.add_argument("tenant", nargs="?")
    args = parser.parse_args()
    if args.action == "admin":
        admin(args.tenant or "")
    else:
        for key in [args.tenant] if args.tenant else CATALOGS:
            seed(key)
