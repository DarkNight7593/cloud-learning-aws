"""Reenvía las claves de cursos al consumidor sin modificar las tablas."""
import json
import os
import boto3

from ingestion.main import provision


def main():
    stage = os.environ["STAGE"]
    client = boto3.client("lambda")
    db = boto3.client("dynamodb")
    count = 0
    # Al reemplazar la EC2 hay que recrear los índices antes de enviar cursos.
    for page in db.get_paginator("scan").paginate(TableName=stage+"-t_org"):
        for row in page["Items"]:
            provision(row["tenant_id"]["S"], row["nombre"]["S"])
    for page in db.get_paginator("scan").paginate(TableName=stage+"-t_curso", ProjectionExpression="tenant_id,curso_id"):
        for item in page["Items"]:
            event = {"eventName": "MODIFY", "dynamodb": {"NewImage": item, "SequenceNumber": str(count)}}
            result = client.invoke(FunctionName=f"sync-elasticsearch-{stage}-procesarCursosStream",
                                   Payload=json.dumps({"Records": [event]}).encode())
            if result.get("FunctionError") or json.load(result["Payload"])["batchItemFailures"]:
                raise RuntimeError("No se completó la indexación. Comprueba el servicio de búsqueda.")
            count += 1
    print("Cursos indexados", count)


if __name__ == "__main__":
    main()
