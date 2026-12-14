"""Compara las cargas sin escribir en DynamoDB ni invocar Lambda."""
from collections import Counter
from unittest.mock import call, patch

from ingestion import main


# Captura los registros que generaría cada entorno para una institución.
def catalog(local):
    with patch.object(main, "LOCAL", local), patch.object(main, "provision") as provision, patch.object(main, "insert") as insert:
        main.seed("udemy")
        provision.assert_called_once_with("udemy", "Udemy")
        return [call.args[:2] for call in insert.call_args_list]


with patch.object(main, "seed") as seed:
    main.seed_catalogs()
    assert seed.call_args_list == [call("udemy"), call("cursarplus")]
    seed.reset_mock()
    main.seed_catalogs("edutec")
    seed.assert_called_once_with("edutec")

aws = catalog(False)
assert Counter(name for name, _ in aws) == {"usuario": 2, "curso": 3, "horario": 3, "compras": 2}
assert {row["estado"] for name, row in aws if name == "compras"} == {"reservado", "inscrito"}
assert {row["rol"] for name, row in aws if name == "usuario"} == {"alumno", "instructor"}
assert sum(row["ocupados"] for name, row in aws if name == "horario") == 2
assert sum(name == "curso" for name, _ in catalog(True)) == 30
print("OK · catálogo reducido de AWS y catálogo completo de Docker")
