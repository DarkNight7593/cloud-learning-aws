# Demo local

Requiere Docker con Compose v2 y contenedores Linux. En Windows usa Docker Desktop. Ejecuta los comandos desde la raíz del repositorio.

```bash
docker compose up -d --build --wait
```

Abre [Cloud Learning](http://localhost:4173). No hace falta crear un archivo `.env`, configurar credenciales AWS ni publicar el repositorio. La primera carga prepara DynamoDB Local y Elasticsearch.

## Recorrido

1. Selecciona Udemy y entra con el acceso rápido **Administrador**. Revisa los usuarios y registra un instructor ficticio.
2. Cierra sesión y entra como instructor con los datos que acabas de registrar. Crea un curso y añade un horario.
3. Entra como **Estudiante** en la misma organización. Busca el curso, elige un horario y confirma la reserva en el carrito.
4. Vuelve al portal del instructor. En Estudiantes debe aparecer la inscripción confirmada.
5. Abre Arquitectura AWS para consultar la actividad local de los tres consumidores y los objetos de compras.

Hay accesos rápidos para los tres perfiles en Udemy, CursarPlus y Edutec. Cada organización comienza con 30 cursos, 90 horarios, 12 cuentas y 10 registros de compras entre reservas e inscripciones. Las fechas de los catálogos corresponden a 2025. Las inscripciones son simuladas y no generan cobros.

## Operación y pruebas

```bash
docker compose ps
docker compose logs --tail 60 identity api search
docker compose down
```

Los volúmenes se conservan al detener los servicios. Se reconstruyen las proyecciones al arrancar. Para no mezclar las pruebas con tu demo, usa otro proyecto de Compose y otro puerto desde Bash.

```bash
export COMPOSE_PROJECT_NAME=campus-pruebas PORT=4187
docker compose up -d --build --wait
bash deploy.sh test
docker compose down
```

Las pruebas necesitan Bash, Node.js 22 o posterior y Docker Compose. Agregan registros ficticios. Con Playwright y Chrome instalados también puedes ejecutar `node tests/integration/browser.cjs` antes de detener los contenedores. Para probar además la creación de un curso, un turno y la confirmación del carrito, usa `TEST_WRITES=yes` en el entorno desechable. La variable `CAPTURE=yes` regenera las capturas del README.

## Alcance

El [adaptador Python](../local/identity.py) y el [adaptador Node](../local/gateway.mjs) leen los manifiestos y llaman a los controladores. DynamoDB Local emite eventos y [un lector local](../local/events.mjs) alimenta las funciones de Streams. Moto recibe las operaciones S3. Un único Elasticsearch sirve tres índices aislados.

En AWS cambian el transporte, los roles y la topología. Las verificaciones locales no comprueban permisos del laboratorio, cuotas, certificados, conectividad de la VPC ni coste.
