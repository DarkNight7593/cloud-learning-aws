"""Verifica la carga y las credenciales con tablas simuladas, sin acceder a AWS."""
import os
from collections import Counter
from io import StringIO
from unittest.mock import Mock, call, patch

from ingestion import main
from shared.python.credentials import verificar


# Captura la salida de una terminal ficticia sin enviar las claves a los logs.
def run_seed(local, users, courses, transact):
    terminal = StringIO()
    terminal.isatty = lambda: True
    tables = {"usuario": users, "curso": courses, "horario": Mock(), "compras": Mock()}
    for name, resource in tables.items():
        resource.name = name
    with (
        patch.object(main, "LOCAL", local),
        patch.object(main, "provision") as provision,
        patch.object(main, "table", side_effect=tables.__getitem__),
        patch.object(main.db.meta.client, "transact_write_items", transact),
        patch("sys.stdout", terminal),
    ):
        main.seed("udemy")
        provision.assert_called_once_with("udemy", "Udemy")
    return terminal.getvalue()


# Comprueba el responsable, los turnos y el estado de cada plaza.
def check_catalog(transact, accounts):
    teaching = Counter()
    progress = Counter()
    calendar = set()
    assert transact.call_count == 30
    for request in transact.call_args_list:
        writes = [entry["Put"] for entry in request.kwargs["TransactItems"]]
        assert all(row["ConditionExpression"].startswith("attribute_not_exists(") for row in writes)
        course, = [row["Item"] for row in writes if row["TableName"] == "curso"]
        slots = [row["Item"] for row in writes if row["TableName"] == "horario"]
        purchases = [row["Item"] for row in writes if row["TableName"] == "compras"]
        teacher = course["instructor_dni"]
        teaching[teacher] += 1
        assert course["instructor_nombre"] == accounts[teacher]["full_name"]
        assert course["tenant_instructor"] == f"udemy#{teacher}"
        assert len(slots) == 3
        for slot in slots:
            assert slot["tenant_id_curso_id"] == f"udemy#{course['curso_id']}"
            time = (course["inicio"], slot["inicio_hora"])
            assert (teacher, time) not in calendar
            calendar.add((teacher, time))
            records = [p for p in purchases if p["horario_id"] == slot["horario_id"]]
            assert slot["ocupados"] == len(records)
            for record in records:
                student = record["alumno_dni"]
                state = record["estado"]
                assert (student, time) not in calendar
                calendar.add((student, time))
                assert record["tenant_id_dni_estado"] == f"udemy#{student}#{state}"
                assert record["alumno_nombre"] == accounts[student]["full_name"]
                assert record["instructor_dni"] == teacher
                assert record["precio"] == course["precio"]
                for field in ("curso_id", "tenant_id_curso_id", "dias", "inicio_hora", "fin_hora"):
                    assert record[field] == slot[field]
                progress[student, state] += 1
    assert teaching == {"20000001": 15, "20000002": 15}
    assert progress == {(dni, state): 2 for dni in main.STUDENTS for state in ("inscrito", "reservado")}


with patch.object(main, "seed") as seed:
    main.seed_catalogs()
    assert seed.call_args_list == [call("udemy"), call("cursarplus")]
    seed.reset_mock()
    main.seed_catalogs("edutec")
    seed.assert_called_once_with("edutec")

users, courses, transact = Mock(), Mock(), Mock()
users.query.return_value = courses.query.return_value = {"Items": []}
users.get_item.return_value = {}
output = run_seed(False, users, courses, transact)
accounts = {c.kwargs["Item"]["dni"]: c.kwargs["Item"] for c in users.put_item.call_args_list}
assert Counter(a["rol"] for a in accounts.values()) == {"admin": 1, "instructor": 2, "alumno": 2}
credentials = [line.split(" | ") for line in output.splitlines() if line.startswith("udemy | ")]
assert len(credentials) == len({row[-1] for row in credentials}) == 5
for tenant, role, name, dni, password in credentials:
    user = accounts[dni]
    assert role == main.PROFILES[user["rol"]]
    assert user["tenant_id_rol"] == f"{tenant}#{user['rol']}" and user["full_name"] == name
    assert verificar(password, user["password"]) and user["password"] not in output
check_catalog(transact, accounts)

# Al repetir la carga no se crean cuentas ni se restauran reservas canceladas.
users.reset_mock()
transact.reset_mock()
users.query.return_value = {"Items": [{"dni": "99999999"}]}
users.get_item.side_effect = lambda **args: {"Item": accounts[args["Key"]["dni"]]}
courses.query.return_value = {"Items": [{"curso_id": f"udemy-{n:02d}"} for n in range(1, 31)]}
second = run_seed(False, users, courses, transact)
users.put_item.assert_not_called()
transact.assert_not_called()
assert not any(line.startswith("udemy | ") for line in second.splitlines())
# La demo local crea las cuentas de acceso rápido sin escribir claves en los logs.
users.get_item.side_effect = None
users.query.return_value = {"Items": []}
courses.query.return_value = {"Items": []}
local = run_seed(True, users, courses, transact)
assert users.put_item.call_count == 5 and transact.call_count == 30
assert "CampusLocal" not in local and " | " not in local

# Nunca iniciar una carga con claves nuevas en una salida redirigida.
with patch.object(main, "LOCAL", False), patch("sys.stdout", StringIO()), patch.dict(os.environ, CAMPUS_MINTTY=""):
    with patch.object(main, "provision") as provision:
        try:
            main.seed("udemy")
        except SystemExit as error:
            assert "terminal" in str(error)
        else:
            raise AssertionError("La carga debe requerir una terminal.")
        provision.assert_not_called()
print("OK · credenciales de altas, cursos por docente, turnos, reservas y carga repetible")
