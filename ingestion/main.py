"""Carga repetible de datos ficticios y alta inicial de administradores."""
import argparse
import getpass
import json
import os
import re
import secrets
import sys
import time
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

import boto3
import requests
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from shared.python.credentials import hash_password
from shared.python.http_api import TENANT, db, pages, table

LOCAL = os.getenv("STAGE") == "local" and os.getenv("AWS_ENDPOINT_URL_DYNAMODB") == "http://dynamodb:8000"
CATALOGS = {"udemy": "Udemy", "cursarplus": "CursarPlus", "edutec": "Edutec"}
PROFILES = {"alumno": "Estudiante", "instructor": "Instructor", "admin": "Administrador"}
INSTRUCTORS = [("20000001", "Lucía Rojas"), ("20000002", "Bruno Vega")]
STUDENTS = {"10000001": "Sofía Luna", "10000002": "Marco Gil"}
DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"]
SHIFTS = {"h1": ("08:00", "10:00"), "h2": ("14:00", "16:00"), "h3": ("18:00", "20:00")}

# Número de curso → alumno, turno y estado. Cada alumno estudia con ambos docentes.
ACTIVITY = {
    1: ("10000001", "h1", "inscrito"),
    2: ("10000001", "h2", "reservado"),
    4: ("10000002", "h2", "inscrito"),
    5: ("10000002", "h1", "reservado"),
    6: ("10000001", "h3", "reservado"),
    7: ("10000001", "h1", "inscrito"),
    8: ("10000002", "h1", "reservado"),
    9: ("10000002", "h3", "inscrito"),
}


# Inserta un registro sin sobrescribir los datos de una carga anterior.
def insert(name, item, field):
    try:
        table(name).put_item(Item=item, ConditionExpression=f"attribute_not_exists({field})")
    except ClientError as error:
        if error.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise


# Prepara el índice local antes de guardar la institución en DynamoDB Local.
def provision_local(body):
    try:
        result = requests.post("http://search:8080/crear-tenant", json=body, timeout=12)
    except requests.RequestException:
        return False
    if result.status_code != 200:
        return False
    insert("org", body, "tenant_id")
    return True


# Invoca la Lambda de organizaciones y comprueba si el índice está listo.
def provision_aws(body):
    event = {"headers": {"x-campus": "web"}, "httpMethod": "POST", "body": json.dumps(body)}
    result = boto3.client("lambda").invoke(
        FunctionName=f"api-org-{os.environ['STAGE']}-crearorg",
        Payload=json.dumps(event).encode(),
    )
    response = json.load(result["Payload"])
    if response.get("statusCode") == 422:
        raise RuntimeError("Capacidad agotada. Revisa MAX_TENANTS en el servidor de búsqueda.")
    return response.get("statusCode") == 200


# Reintenta el alta de la institución mientras arranca el buscador.
def provision(tenant, name):
    prepare = provision_local if LOCAL else provision_aws
    body = {"tenant_id": tenant, "nombre": name}
    for _ in range(60):
        if prepare(body):
            return
        time.sleep(3)
    raise RuntimeError("No se pudo preparar la organización " + tenant)


# Muestra la contraseña una sola vez, después de confirmar el alta.
def account(tenant, role, dni, name):
    key = {"tenant_id_rol": f"{tenant}#{role}", "dni": dni}
    existing = table("usuario").get_item(Key=key, ConsistentRead=True, ProjectionExpression="full_name").get("Item")
    if existing:
        if existing["full_name"] != name:
            raise ValueError(f"{tenant} · {role} {dni} ya pertenece a otra persona. Revisa el catálogo.")
        return
    password = "CampusLocal!2026" if LOCAL else secrets.token_urlsafe(18)
    item = {**key, "rol": role, "full_name": name, "password": hash_password(password)}
    table("usuario").put_item(Item=item, ConditionExpression="attribute_not_exists(dni)")
    if not LOCAL:
        print(f"{tenant} | {PROFILES[role]} | {name} | {dni} | {password}", flush=True)


# Conserva al administrador que el operador haya creado con su propio DNI.
def seed_accounts(tenant):
    admins = table("usuario").query(
        KeyConditionExpression=Key("tenant_id_rol").eq(f"{tenant}#admin"),
        ConsistentRead=True, Limit=1, ProjectionExpression="dni",
    )
    if not admins["Items"]:
        account(tenant, "admin", "90000001", "Valeria Ríos")
    for dni, name in INSTRUCTORS:
        account(tenant, "instructor", dni, name)
    for dni, name in STUDENTS.items():
        account(tenant, "alumno", dni, name)


# Guarda los mismos datos de curso y turno que la API de compras.
def purchase(course, slot, dni, state):
    return {
        "tenant_id_dni_estado": f"{course['tenant_id']}#{dni}#{state}",
        "alumno_dni": dni,
        "alumno_nombre": STUDENTS[dni],
        "estado": state,
        "curso_id": course["curso_id"],
        "curso_nombre": course["nombre"],
        "precio": course["precio"],
        "fecha_inicio": course["inicio"],
        "fecha_fin": course["fin"],
        "instructor_dni": course["instructor_dni"],
        "instructor_nombre": course["instructor_nombre"],
        "tenant_id_curso_id": slot["tenant_id_curso_id"],
        "horario_id": slot["horario_id"],
        "dias": slot["dias"],
        "inicio_hora": slot["inicio_hora"],
        "fin_hora": slot["fin_hora"],
    }


# Prepara una escritura que solo acepta una clave nueva.
def put(name, item, key):
    return {"Put": {
        "TableName": table(name).name,
        "Item": item,
        "ConditionExpression": f"attribute_not_exists({key})",
    }}


# Crea el curso, sus tres turnos y su matrícula en una sola transacción.
def seed_course(tenant, number, course, monday):
    # Cada bloque dura cuatro semanas. Cada docente dicta un curso por día.
    block, position = divmod(number - 1, len(INSTRUCTORS) * len(DAYS))
    teacher, day = divmod(position, len(DAYS))
    dni, name = INSTRUCTORS[teacher]
    start = monday + timedelta(weeks=4 * block, days=day)
    course_id = f"{tenant}-{number:02d}"
    course.update(
        tenant_id=tenant, curso_id=course_id,
        instructor_nombre=name, instructor_dni=dni, tenant_instructor=f"{tenant}#{dni}",
        inicio=start.isoformat(), fin=(start + timedelta(weeks=3)).isoformat(),
    )
    writes = [put("curso", course, "curso_id")]
    student, selected_slot, state = ACTIVITY.get(number, (None, None, None))
    for slot_id, (begin, end) in SHIFTS.items():
        occupied = selected_slot == slot_id
        slot = {
            "tenant_id": tenant,
            "tenant_id_curso_id": f"{tenant}#{course_id}",
            "curso_id": course_id,
            "horario_id": slot_id,
            "dias": [DAYS[day]],
            "inicio_hora": begin,
            "fin_hora": end,
            "ocupados": int(occupied),
        }
        writes.append(put("horario", slot, "horario_id"))
        if occupied:
            writes.append(put("compras", purchase(course, slot, student, state), "curso_id"))
    db.meta.client.transact_write_items(TransactItems=writes)


# Omite los cursos existentes para respetar las ediciones y reservas canceladas.
def seed(tenant):
    mintty = sys.platform == "win32" and os.getenv("CAMPUS_MINTTY") == "1"
    if not LOCAL and not (sys.stdout.isatty() or mintty):
        raise SystemExit("Ejecuta seed en una terminal sin redirigir la salida para ver las contraseñas.")
    provision(tenant, CATALOGS[tenant])
    if not LOCAL:
        print(f"\n{tenant} · Solo las cuentas nuevas muestran su contraseña. Guárdala ahora.")
        print("Institución | Perfil | Nombre | DNI | Contraseña")
    seed_accounts(tenant)

    path = Path(__file__).parent / "data" / f"{tenant}.json"
    courses = json.loads(path.read_text(encoding="utf8"), parse_float=Decimal)[:30]
    existing = pages(
        table("curso").query, KeyConditionExpression=Key("tenant_id").eq(tenant),
        ProjectionExpression="curso_id", ConsistentRead=True,
    )
    ids = {row["curso_id"] for row in existing}
    today = date.today()
    monday = today + timedelta(days=7 - today.weekday())
    created = 0
    for number, course in enumerate(courses, start=1):
        if f"{tenant}-{number:02d}" not in ids:
            seed_course(tenant, number, course, monday)
            created += 1
    print(f"{tenant} · {created} cursos nuevos · {created * len(SHIFTS)} horarios nuevos"
          f" · {len(courses) - created} cursos conservados", flush=True)


# Solicita los datos por terminal y registra un administrador sin reemplazar otro.
def admin(tenant):
    if not TENANT.fullmatch(tenant):
        raise ValueError("Usa entre 3 y 32 letras minúsculas, números o guiones. Empieza con una letra.")
    dni = input("DNI de 8 dígitos: ").strip()
    name = input("Nombre: ").strip()
    password = getpass.getpass("Contraseña de 10 a 128 caracteres: ")
    if not re.fullmatch("[0-9]{8}", dni) or not 1 <= len(name) <= 80 or not 10 <= len(password) <= 128:
        raise ValueError("Datos inválidos.")
    provision(tenant, tenant.title())
    # El alta interactiva debe avisar si el DNI ya existe.
    table("usuario").put_item(
        Item={
            "tenant_id_rol": f"{tenant}#admin",
            "rol": "admin",
            "dni": dni,
            "full_name": name,
            "password": hash_password(password),
        },
        ConditionExpression="attribute_not_exists(dni)",
    )


# Carga dos catálogos de prueba por defecto o solo el solicitado.
def seed_catalogs(tenant=None):
    catalogs = (tenant,) if tenant else ("udemy", "cursarplus")
    for key in catalogs:
        seed(key)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["seed", "admin"])
    parser.add_argument("tenant", nargs="?")
    args = parser.parse_args()
    if args.action == "admin":
        admin(args.tenant or "")
    else:
        if args.tenant and args.tenant not in CATALOGS:
            parser.error("Elige udemy, cursarplus o edutec.")
        seed_catalogs(args.tenant)
