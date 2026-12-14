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
INSTRUCTORS = ["Lucía Rojas", "Bruno Vega", "Andrea León", "Diego Ortiz", "Sara Díaz"]
STUDENTS = ["Sofía Luna", "Marco Gil", "Raúl Pérez", "Eva Flores", "Pablo Cruz", "Ana Luz"]
SCHEDULES = [
    ("h1", ["Lunes", "Miércoles"], "08:00", "10:00"),
    ("h2", ["Martes", "Jueves"], "15:00", "17:00"),
    ("h3", ["Sábado"], "18:00", "20:00"),
]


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


# Crea una cuenta ficticia con el perfil y el DNI indicados.
def account(tenant, role, dni, name, password):
    item = {
        "tenant_id_rol": f"{tenant}#{role}",
        "rol": role,
        "dni": dni,
        "full_name": name,
        "password": password,
    }
    insert("usuario", item, "dni")
    return item


# Genera una reserva o inscripción de ejemplo con los datos del curso y el turno.
def seed_purchase(course, slot, student, state):
    purchase = {
        **slot,
        "tenant_id_dni_estado": f"{course['tenant_id']}#{student['dni']}#{state}",
        "alumno_dni": student["dni"],
        "alumno_nombre": student["full_name"],
        "estado": state,
        "curso_nombre": course["nombre"],
        "precio": course["precio"],
        "fecha_inicio": course["inicio"],
        "fecha_fin": course["fin"],
        "instructor_dni": course["instructor_dni"],
        "instructor_nombre": course["instructor_nombre"],
    }
    insert("compras", purchase, "curso_id")


# Distribuye las reservas e inscripciones entre los turnos del catálogo.
def seed_schedules(course, number, students):
    tenant = course["tenant_id"]
    course_id = course["curso_id"]
    slots = SCHEDULES if LOCAL else [SCHEDULES[number]]
    for slot_id, days, start, end in slots:
        slot = {
            "tenant_id": tenant,
            "tenant_id_curso_id": f"{tenant}#{course_id}",
            "curso_id": course_id,
            "horario_id": slot_id,
            "dias": days,
            "inicio_hora": start,
            "fin_hora": end,
            "ocupados": 0,
        }
        # En AWS quedan dos cursos con compra y uno libre.
        with_purchase = (number % 3 == 1 and slot_id == "h2") if LOCAL else number < 2
        if with_purchase:
            student = students[(number // 3) % len(students)]
            state = "reservado" if number % 2 else "inscrito"
            slot["ocupados"] = 1
            seed_purchase(course, slot, student, state)
        insert("horario", slot, "horario_id")


# Carga las cuentas, los cursos y los horarios de una institución.
def seed(tenant):
    provision(tenant, CATALOGS[tenant])
    password = hash_password("CampusLocal!2026" if LOCAL else secrets.token_urlsafe(32))
    if LOCAL:
        account(tenant, "admin", "90000001", "Valeria Ríos", password)
    teachers = [
        account(tenant, "instructor", str(dni), name, password)
        for dni, name in enumerate(INSTRUCTORS if LOCAL else INSTRUCTORS[:1], start=20000001)
    ]
    students = [
        account(tenant, "alumno", str(dni), name, password)
        for dni, name in enumerate(STUDENTS if LOCAL else STUDENTS[:1], start=10000001)
    ]

    path = Path(__file__).parent / "data" / f"{tenant}.json"
    courses = json.loads(path.read_text(encoding="utf8"), parse_float=Decimal)
    if not LOCAL:
        courses = courses[:3]
    for number, course in enumerate(courses):
        teacher = teachers[number % len(teachers)]
        course.update(
            tenant_id=tenant,
            curso_id=f"{tenant}-{number + 1:02d}",
            instructor_nombre=teacher["full_name"],
            instructor_dni=teacher["dni"],
            tenant_instructor=f"{tenant}#{teacher['dni']}",
        )
        insert("curso", course, "curso_id")
        seed_schedules(course, number, students)
    print(tenant, "· cursos procesados:", len(courses), flush=True)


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
