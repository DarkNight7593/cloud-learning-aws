# Cloud Learning AWS

Plataforma de matrícula para varias instituciones. El administrador gestiona usuarios, el instructor publica cursos y horarios, y el estudiante reserva un turno y confirma su inscripción. Cada institución mantiene su propio catálogo.

[Arquitectura](#arquitectura-en-aws) · [Despliegue](#despliegue-en-aws) · [Demo local](#demo-local) · [Modelo de datos](docs/database.md) · [Sesiones y tokens](docs/sessions.md) · [Permisos](docs/authentication.md)

## Arquitectura en AWS

```mermaid
flowchart TD
  U[Navegador] --> ALB[Application Load Balancer]
  subgraph VPC["VPC · Dos zonas de disponibilidad"]
    ALB --> A["EC2 A · React y Nginx"]
    ALB --> B["EC2 B · React y Nginx"]
    S["EC2 · FastAPI y Elasticsearch"]
  end
  A --> G["API Gateway · 5 API REST"]
  B --> G
  G --> L["29 funciones Lambda"]
  L -->|Búsqueda privada| S
  subgraph DB["DynamoDB · 6 tablas"]
    ID[("Identidad<br/>t_org · t_usuario · t_token")]
    CAT[("Catálogo<br/>t_curso · t_horario")]
    ORD[("Matrículas<br/>t_compras")]
  end
  L --> ID
  L --> CAT
  L --> ORD
  CAT -->|Streams| C["2 Lambda de indexación"]
  C --> S
  ORD -->|Stream| P["Lambda de compras"]
  P --> F[("S3 privado")]
```

- **Sesión.** El [balanceador](infrastructure/load-balancer.yml) reparte las peticiones entre dos webs. Ambas usan las mismas API. Las Lambda consultan [la sesión en `t_token`](docs/sessions.md), así que el usuario puede cambiar de servidor sin volver a identificarse.
- **Matrícula.** Reservar ocupa una plaza en `t_horario`. Al confirmar, una [transacción](services/purchases/handlers/main.js) sustituye la reserva por la inscripción en `t_compras`. El instructor puede verla antes de que el [consumidor](services/streams/handlers/purchase-stream.js) exporte la compra a S3.
- **Búsqueda.** Los cambios de cursos y horarios actualizan un índice por institución. Las Lambda autorizadas consultan [FastAPI por la red privada](infrastructure/security.yml).

### API y tablas de DynamoDB

[Serverless](services/deploy.sh) crea una API REST por servicio. Cada fila enlaza la pila de CloudFormation con las tablas que crea. El [modelo de datos](docs/database.md) detalla sus claves e índices.

| Pila en `dev` | Ruta de Nginx | Tablas | Contrato |
|---|---|---|---|
| [api-usuario-dev](services/users/serverless.yml) | `/api/usuario/` | `t_usuario`, `t_token` | [OpenAPI](services/users/openapi.json) |
| [api-org-dev](services/organizations/serverless.yml) | `/api/org/` | `t_org` | [OpenAPI](services/organizations/openapi.json) |
| [api-horario-dev](services/schedules/serverless.yml) | `/api/horario/` | `t_horario` | [OpenAPI](services/schedules/openapi.json) |
| [api-curso-dev](services/courses/serverless.yml) | `/api/curso/` | `t_curso` | [OpenAPI](services/courses/openapi.json) |
| [api-compras-dev](services/purchases/serverless.yml) | `/api/compra/` | `t_compras` | [OpenAPI](services/purchases/openapi.json) |

En AWS, busca las API en **API Gateway → APIs** y las tablas en **DynamoDB → Tablas**. Los nombres de las tablas llevan el prefijo del entorno, por ejemplo `dev-t_token`.

## Despliegue en AWS

[deploy.sh](deploy.sh) crea **7 pilas de CloudFormation**. Actualiza la [infraestructura](infrastructure/serverless.yml) al final para entregar las cinco URL de las API a [Nginx](frontend/nginx/default.conf.template).

```mermaid
flowchart LR
  A["Red y búsqueda"] --> B["5 API y 6 tablas"]
  B --> C["Streams y S3"]
  C --> D["Balanceador y 2 webs"]
```

### 1. Preparar el entorno

Necesitas AWS CLI v2, Node.js 22 o superior, Serverless Framework v4 autenticado y Python 3.11 o superior. Las EC2 clonan el commit publicado en GitHub. Usa un `origin` público y una copia limpia sincronizada con `main`.

Abre Bash en la raíz del proyecto. En Windows, usa Git Bash.

```bash
# Crea la configuración local la primera vez.
cp .env.example .env

# Instala las dependencias para cargar datos y crear cuentas.
python3 -m pip install -r ingestion/requirements.txt
```

En `.env`, indica en `AWS_PROFILE` tu perfil con permisos de despliegue e IAM. En CloudShell, quita esa línea del [ejemplo](.env.example). Para habilitar la demo, cambia `ALLOW_HTTP_DEMO` a `true`. **Usa solo datos ficticios porque la conexión HTTP no está cifrada.**

### 2. Desplegar y entrar

Ejecuta cada comando en orden. Comprueba la cuenta y la región antes de crear recursos.

| Comando | Qué hace |
|---|---|
| `./deploy.sh check` | Comprueba las herramientas y muestra la cuenta y la región. |
| `./deploy.sh all` | Crea o actualiza el entorno, espera a las dos webs y muestra la URL. |
| `./deploy.sh seed` | Carga Udemy y CursarPlus con tres cursos por institución y cuentas de prueba con contraseñas aleatorias. |
| `./deploy.sh admin udemy` | Pide DNI ficticio, nombre y contraseña para crear tu acceso de administrador. Si la institución no existe, también la crea. |

Abre la URL, elige **Udemy → Administrador** e inicia sesión con los datos que acabas de registrar.

### 3. Consultar o retirar la demo

| Comando | Qué hace |
|---|---|
| `./deploy.sh status` | Muestra la URL y qué servidores web responden. |
| `./deploy.sh destroy` | Tras confirmar cuenta, región y entorno, **elimina las siete pilas y sus datos**, incluidas las cuentas y las compras. |

<details>
<summary>Despliegue parcial, actualizaciones y recuperación</summary>

- `./deploy.sh infra` prepara la red y el buscador, o actualiza la infraestructura existente.
- `./deploy.sh api` publica las cinco API. Añade el nombre del servicio para actualizar solo una.
- `./deploy.sh streams` actualiza los consumidores de eventos y su bucket de compras.
- Para actualizar el código desde `main`, ejecuta [`sudo /usr/local/bin/update.sh`](infrastructure/scripts/update.sh) en cada EC2, una a la vez.
- Si pierdes los índices, ejecuta `./deploy.sh reindex` desde tu terminal para reconstruirlos desde DynamoDB.
- Antes de [retirar la demo](scripts/destroy.sh), espera a que terminen las compras. Después revisa si quedan registros o artefactos fuera de las pilas.

</details>

## Demo local

Con Docker Compose v2 o superior puedes probar 90 cursos de tres instituciones sin credenciales de AWS.

```bash
docker compose up -d --build --wait
```

Abre [localhost:4173](http://localhost:4173) y elige Udemy. Como administrador, crea un instructor. Entra con esa cuenta y publica un curso con horario. Con el acceso de estudiante, reserva y confirma el carrito. Comprueba la inscripción en **Estudiantes** del instructor.

La [demo](local/gateway.mjs) usa DynamoDB Local, Elasticsearch y S3 emulado. Ejecuta [las pruebas](tests/integration/flow.mjs) con `./deploy.sh test` y detén los servicios con `docker compose down`. Los volúmenes conservan los datos.

## Portales

![Catálogo de cursos y reservas del estudiante](docs/images/estudiante.png)

| [Instructor](docs/images/instructor.png) | [Administrador](docs/images/administrador.png) |
|---|---|
| ![Cursos, horarios e inscritos del docente](docs/images/instructor.png) | ![Indicadores y oferta académica de la institución](docs/images/administrador.png) |

[Acceso al campus](docs/images/acceso.png) · [Vista móvil](docs/images/movil.png) · [Código del frontend](frontend/src)
