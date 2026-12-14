# Cloud Learning AWS

Plataforma de matrícula para varias instituciones. El administrador gestiona usuarios, el instructor publica cursos y horarios, y el estudiante reserva un turno y confirma su inscripción. Cada institución mantiene su propio catálogo.

[Arquitectura](#arquitectura-en-aws) · [Despliegue](#despliegue-en-aws) · [Demo local](#demo-local) · [Modelo de datos](docs/database.md) · [Acceso y perfiles](docs/authentication.md)

## Arquitectura en AWS

```mermaid
flowchart TD
  U[Navegador] --> ALB[Application Load Balancer]
  subgraph VPC["VPC · Dos zonas de disponibilidad"]
    ALB --> A["EC2 web A · React y Nginx"]
    ALB --> B["EC2 web B · React y Nginx"]
    S["EC2 de búsqueda · FastAPI y Elasticsearch"]
  end
  A --> G["API Gateway · 5 API REST"]
  B --> G
  G --> L["29 funciones Lambda"]
  L --> D[("DynamoDB · 6 tablas")]
  L -->|Consulta privada| S
  D --> E[DynamoDB Streams]
  E --> C["2 Lambda · Cursos y horarios"]
  E --> P["1 Lambda · Compras"]
  C -->|Actualizan el índice| S
  P --> F[("S3 privado")]
```

- **Web.** El [balanceador](infrastructure/load-balancer.yml) comprueba `/health` y distribuye las peticiones entre dos EC2 en zonas distintas. Ambas sirven React con Nginx en Docker y comparten las sesiones mediante DynamoDB.
- **Matrícula.** Reservar ocupa una plaza. Al confirmar, una [transacción](services/purchases/handlers/main.js) cambia la reserva por una inscripción. El instructor ve la matrícula de inmediato. Un [consumidor](services/streams/handlers/purchase-stream.js) exporta la compra a S3 después.
- **Búsqueda.** Los cambios en cursos y horarios actualizan un índice por institución de forma asíncrona. Una tercera EC2 aloja el buscador. Solo las Lambda autorizadas acceden a [FastAPI por la red privada](infrastructure/security.yml).

### Dónde se crean las cinco API

Al ejecutar `all`, [deploy.sh](deploy.sh) llama a [deploy_api all](services/deploy.sh) después de preparar la red. Serverless crea **una API REST por servicio** en la región elegida. Cada `serverless.yml` declara sus rutas en `functions → events → http`.

| Pila con STAGE=dev | Ruta de Nginx | Función | Contrato |
|---|---|---|---|
| [api-usuario-dev](services/users/serverless.yml) | `/api/usuario/` | Registro y sesiones | [OpenAPI](services/users/openapi.json) |
| [api-org-dev](services/organizations/serverless.yml) | `/api/org/` | Instituciones e índices | [OpenAPI](services/organizations/openapi.json) |
| [api-horario-dev](services/schedules/serverless.yml) | `/api/horario/` | Turnos y cupos | [OpenAPI](services/schedules/openapi.json) |
| [api-curso-dev](services/courses/serverless.yml) | `/api/curso/` | Catálogo y búsqueda | [OpenAPI](services/courses/openapi.json) |
| [api-compras-dev](services/purchases/serverless.yml) | `/api/compra/` | Reservas e inscripciones | [OpenAPI](services/purchases/openapi.json) |

Para verlas, abre **API Gateway → APIs** en la región configurada. Antes de arrancar las webs, [load_apis](scripts/deploy-infra.sh) lee las cinco salidas `ServiceEndpoint` de CloudFormation y las entrega a [Nginx](frontend/nginx/default.conf.template) en ambas webs.

## Despliegue en AWS

El primer despliegue ejecuta **8 operaciones sobre 7 pilas** de CloudFormation. La [pila de infraestructura](infrastructure/serverless.yml) se actualiza al final, cuando ya se conocen las URL.

```mermaid
flowchart LR
  A["1 · Red y búsqueda"] --> B["2 a 6 · Cinco API y tablas"]
  B --> C["7 · Streams y S3"]
  C --> D["8 · Balanceador y dos webs"]
```

**Requisitos.** Git Bash, AWS CLI v2, Node.js 22 o superior, Serverless Framework v4 autenticado y Python 3.11 o superior. Usa un perfil con permisos de despliegue e IAM. Las EC2 clonan el commit de `main` publicado en GitHub. El repositorio debe ser público y la copia local estar limpia y sincronizada.

**Cuota.** Las dos `t4g.micro` web y la `t4g.small` de búsqueda requieren [6 vCPU disponibles](https://docs.aws.amazon.com/ec2/latest/instancetypes/ec2-instance-quotas.html). Con `FRONTEND_INSTANCES=1` bastan 4 vCPU y se conserva el balanceador. Las EC2, el balanceador, las IPv4 y los discos pueden consumir créditos incluso sin visitas.

### Configurar el entorno

```bash
cp .env.example .env
python3 -m pip install -r ingestion/requirements.txt
```

Edita `.env` a partir del [ejemplo](.env.example). Indica tu perfil en `AWS_PROFILE` u omite esa línea en CloudShell. Por defecto se usa `us-east-1` y el entorno `dev`. No guardes credenciales en Git.

| Variable | Cuándo usarla |
|---|---|
| `CERTIFICATE_ARN` | Para HTTPS, indica el ARN de un certificado ACM de la misma región que cubra tu dominio. El balanceador redirige HTTP a HTTPS. |
| `PUBLIC_DOMAIN` | Con certificado, indica el dominio sin `https://`. El script muestra esa URL. Configura el DNS del dominio hacia la salida `Host` del balanceador. |
| `REPOSITORY_URL` | Opcional si `origin` ya apunta por HTTPS al repositorio público. Si usas SSH, indica aquí la URL HTTPS de GitHub. |
| `ALLOW_HTTP_DEMO` | Por defecto es `false` y bloquea el despliegue sin certificado. Para una prueba sin dominio, deja las dos variables HTTPS comentadas y usa `true`. HTTP transmite credenciales y sesiones sin cifrar. Usa solo datos ficticios. |

### Crear, probar y retirar

```bash
./deploy.sh check
./deploy.sh all
./deploy.sh seed
./deploy.sh admin udemy
```

Verifica cuenta y región con `check` antes de ejecutar `all`. Espera a que las dos webs estén saludables. `seed` carga tres cursos en Udemy, un instructor, un alumno, una reserva y una matrícula. Las cuentas de ejemplo tienen contraseñas aleatorias. Crea tu acceso con `admin udemy`.

**Al terminar, `./deploy.sh destroy` elimina las siete pilas y todos sus datos**, incluidas las cuentas y las compras. Espera a que se procesen las compras pendientes y confirma cuenta, región y entorno. Revisa los registros y artefactos que queden fuera de las pilas. Para repetir la prueba, ejecuta `all`, `seed` y `admin udemy`.

<details>
<summary>Estado, actualizaciones y recuperación</summary>

- `./deploy.sh status` muestra la URL y la salud de las webs. Si falla el arranque, revisa `/var/log/cloud-init-output.log` en la EC2.
- `sudo /usr/local/bin/update.sh` actualiza la EC2 desde `main`. Ejecuta el [script](infrastructure/scripts/update.sh) en una máquina a la vez.
- Si pierdes el disco de búsqueda, ejecuta `./deploy.sh reindex` desde tu terminal para reconstruir los índices desde DynamoDB.
- El [script de retirada](scripts/destroy.sh) comprueba el propietario y vacía el bucket de compras antes de borrar las pilas. Se detiene si detecta versionado.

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
