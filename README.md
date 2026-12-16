# Cloud Learning AWS

Plataforma de matrícula en AWS para varias instituciones. Los administradores gestionan usuarios, los instructores publican cursos y horarios, y los estudiantes reservan turnos y confirman su inscripción.

[Arquitectura](#arquitectura-en-aws) · [Despliegue](#despliegue-en-aws) · [Demo local](#demo-local) · [Portales](#portales)

## Arquitectura en AWS

**5 API REST · 32 funciones Lambda · 6 tablas de DynamoDB**

El balanceador distribuye el tráfico entre dos instancias EC2 en distintas zonas de disponibilidad. En cada una, [Nginx](frontend/nginx/default.conf.template) sirve la aplicación React desde Docker y dirige las solicitudes a API Gateway.

```mermaid
flowchart TD
  Web["Navegador"] --> ALB["Application Load Balancer"]
  ALB --> Front["2 EC2 · React y Nginx"]
  subgraph GW["Amazon API Gateway · 5 API REST"]
    U["api-usuario"]
    O["api-org"]
    C["api-curso"]
    H["api-horario"]
    P["api-compras"]
  end
  Front --> U
  Front --> O
  Front --> C
  Front --> H
  Front --> P
  U --> LU["Usuarios<br/>7 Lambda"]
  O --> LO["Instituciones<br/>5 Lambda"]
  C --> LC["Cursos<br/>6 Lambda"]
  H --> LH["Horarios<br/>6 Lambda"]
  P --> LP["Compras<br/>5 Lambda"]
  subgraph DB["DynamoDB · Tablas por servicio"]
    TU[("t_usuario")]
    TT[("t_token")]
    TO[("t_org")]
    TC[("t_curso")]
    TH[("t_horario")]
    TP[("t_compras")]
  end
  LU --> TU
  LU --> TT
  LO --> TO
  LC --> TC
  LH --> TH
  LP --> TP
  TC -->|Stream| IC["Lambda de cursos"]
  TH -->|Stream| IH["Lambda de horarios"]
  TP -->|Stream| IP["Lambda de compras"]
  IC --> Search["EC2 · FastAPI y Elasticsearch"]
  IH --> Search
  IP --> S3[("S3 privado")]
```

- **Acceso y permisos.** Las dos instancias comparten [sesiones](docs/sessions.md) en [DynamoDB](docs/database.md). Las rutas protegidas validan la institución y los [permisos del usuario](docs/authentication.md).
- **Matrícula.** Una [transacción](services/purchases/handlers/main.js) registra la reserva y actualiza las plazas ocupadas. Los cambios en las compras se reflejan en un bucket privado de S3.
- **Búsqueda.** [DynamoDB Streams](services/streams/serverless.yml) propaga los cambios de cursos y horarios a Elasticsearch. [FastAPI](search/app/routes.py) consulta el índice de cada institución.

<details>
<summary>Consultar código, contratos OpenAPI y tablas por servicio</summary>

| Pila en `dev` | Ruta y contrato OpenAPI | Código Lambda | Tablas |
|---|---|---|---|
| [api-usuario-dev](services/users/serverless.yml) | [`/api/usuario/`](services/users/openapi.json) | [7 · Python](services/users/handlers/main.py) | `t_usuario`, `t_token` |
| [api-org-dev](services/organizations/serverless.yml) | [`/api/org/`](services/organizations/openapi.json) | [5 · Python](services/organizations/handlers/main.py) | `t_org` |
| [api-curso-dev](services/courses/serverless.yml) | [`/api/curso/`](services/courses/openapi.json) | [6 · Node.js](services/courses/handlers/main.js) | `t_curso` |
| [api-horario-dev](services/schedules/serverless.yml) | [`/api/horario/`](services/schedules/openapi.json) | [6 · Node.js](services/schedules/handlers/main.js) | `t_horario` |
| [api-compras-dev](services/purchases/serverless.yml) | [`/api/compra/`](services/purchases/openapi.json) | [5 · Node.js](services/purchases/handlers/main.js) | `t_compras` |

Los [servicios](services/deploy.sh) incluyen 24 funciones de negocio, 5 para publicar los contratos OpenAPI y 3 para procesar eventos de DynamoDB Streams.

</details>

## Despliegue en AWS

[deploy.sh](deploy.sh) usa Serverless Framework para desplegar **7 pilas de CloudFormation** que agrupan la [infraestructura](infrastructure/serverless.yml), las cinco API y los consumidores de eventos con S3.

```mermaid
flowchart LR
  A["Red y búsqueda"] --> B["5 API y 6 tablas"]
  B --> C["Streams y S3"]
  C --> D["Balanceador y 2 webs"]
```

### Preparación

- **Herramientas.** Bash (Git Bash en Windows), AWS CLI v2, Node.js 22+, Python 3.11+ y Serverless Framework v4 autenticado.
- **Repositorio.** Las EC2 clonan el código desde GitHub. Usa un `origin` público y una copia local limpia, sincronizada con `main`.

```bash
cp -n .env.example .env
python3 -m pip install -r ingestion/requirements.txt
```

En `.env`, ajusta `AWS_REGION` y `AWS_PROFILE` según el [ejemplo](.env.example). Usa un perfil con permisos de despliegue e IAM. En CloudShell, omite `AWS_PROFILE`.

Activa `ALLOW_HTTP_DEMO=true` y **usa solo datos ficticios**. La conexión HTTP no está cifrada.

### Despliegue y prueba

| Comando | Resultado |
|---|---|
| `./deploy.sh check` | Verifica las herramientas y muestra la cuenta y la región. |
| `./deploy.sh all` | Crea o actualiza el entorno y muestra la URL del campus. |
| `./deploy.sh seed` | Carga [Udemy y CursarPlus](ingestion/main.py) con 5 usuarios y 30 cursos por institución. |
| `./deploy.sh status` | Consulta la URL y el estado de las instancias web. |

**Guarda las contraseñas nuevas.** Solo aparecen una vez en la terminal. Las cuentas y los cursos existentes se conservan.

**Prueba rápida en Udemy.** Como Marco Gil, confirma las inscripciones del carrito. Como Bruno Vega, abre **Estudiantes** y verifica que Marco figure en *AWS con Lambda*.

### Eliminar el entorno

`./deploy.sh destroy` solicita confirmar la cuenta, la región y el entorno antes de [eliminar las siete pilas y sus datos](scripts/destroy.sh). **Los datos no se pueden recuperar.**

<details>
<summary>Otros comandos de administración y mantenimiento</summary>

| Comando | Uso |
|---|---|
| `./deploy.sh seed udemy` | Cargar solo Udemy. |
| `./deploy.sh admin mi-campus` | Crear un administrador y, si hace falta, su institución. |
| `./deploy.sh infra` | Preparar la red y el buscador. |
| `./deploy.sh api` | Actualizar las cinco API. |
| `./deploy.sh api users` | Actualizar solo la API de usuarios. |
| `./deploy.sh streams` | Actualizar los consumidores de eventos y el bucket de compras. |
| `./deploy.sh reindex` | Reconstruir los índices de búsqueda desde DynamoDB. |
| [`sudo /usr/local/bin/update.sh`](infrastructure/scripts/update.sh) | Actualizar los contenedores desde `main` en cada EC2, una a la vez. |

</details>

<details>
<summary>Registros en CloudWatch</summary>

En **CloudWatch → Registros → Grupos de registros**, busca el prefijo `/aws/lambda/` en la región del despliegue.

| Operación en `dev` | Función | Campos para filtrar |
|---|---|---|
| Inicio de sesión | `api-usuario-dev-login` | `http_status` 200 o 401 |
| Confirmación de matrícula | `api-compras-dev-comprarCurso` | `estado` = `inscrito`, `curso_id` |
| Exportación a S3 | `sync-elasticsearch-dev-procesarComprasStream` | `evento` = `INSERT`, `accion` = `PutObject` |
| Actualización del buscador | `sync-elasticsearch-dev-procesarHorariosStream` | `tabla` = `t_horario`, `destino` = `elasticsearch` |

Cada solicitud registra su `requestId`, resultado y duración. Los consumidores registran los cambios por separado. Los registros de aplicación omiten contraseñas, cookies, nombres y DNI.

</details>

## Demo local

La demo usa Docker Compose v2, DynamoDB Local, Elasticsearch y S3 emulado. Funciona sin credenciales de AWS.

```bash
docker compose up -d --build --wait
```

Abre [localhost:4173](http://localhost:4173), elige una institución y selecciona **Estudiante**, **Instructor** o **Administrador**. La [demo](local/gateway.mjs) incluye 90 cursos de tres instituciones.

| Comando | Uso |
|---|---|
| `./deploy.sh test` | Ejecutar las [pruebas](scripts/test.sh) con la demo activa y Node.js 22+. |
| `docker compose logs -f api identity` | Ver los registros de las API. |
| `docker compose down` | Detener la demo y conservar los datos. |

## Portales

![Catálogo de cursos y reservas del estudiante](docs/images/estudiante.png)

| [Instructor](docs/images/instructor.png) | [Administrador](docs/images/administrador.png) |
|---|---|
| ![Cursos, horarios e inscritos del docente](docs/images/instructor.png) | ![Indicadores y oferta académica de la institución](docs/images/administrador.png) |

[Acceso al campus](docs/images/acceso.png) · [Vista móvil](docs/images/movil.png) · [Código del frontend](frontend/src)
