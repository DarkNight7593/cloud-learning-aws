# Cloud Learning AWS

Plataforma de matrícula para varias instituciones. El administrador gestiona usuarios, el instructor publica cursos y horarios, y el estudiante reserva un turno y confirma su inscripción. Cada institución mantiene su propio catálogo.

[Arquitectura](#arquitectura-en-aws) · [Despliegue](#despliegue-en-aws) · [Demo local](#demo-local) · [Modelo de datos](docs/database.md) · [Sesiones y tokens](docs/sessions.md) · [Permisos](docs/authentication.md)

## Arquitectura en AWS

**5 API REST · 29 funciones Lambda para las API · 6 tablas DynamoDB · 3 consumidores de eventos**

El balanceador distribuye el tráfico entre dos instancias EC2 en distintas zonas de disponibilidad. [Nginx](frontend/nginx/default.conf.template) sirve la aplicación React y dirige cada petición a la API de su servicio.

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

- **Autenticación.** Las funciones protegidas validan la [sesión](docs/sessions.md) en `t_token`. La misma sesión funciona en ambas instancias web.
- **Matrícula.** Una [transacción](services/purchases/handlers/main.js) registra la reserva en `t_compras` y actualiza la ocupación en `t_horario`. El consumidor de compras sincroniza el resultado con S3.
- **Búsqueda.** Los cambios de cursos y horarios actualizan el índice de cada institución. La función `listarCursos` consulta Elasticsearch a través de [FastAPI en la red privada](infrastructure/security.yml).

### API, funciones y datos

Cada [servicio](services/deploy.sh) publica su propia API REST. La tabla enlaza el manifiesto de cada pila, su contrato OpenAPI y el código de sus funciones.

| Pila de CloudFormation | Ruta web | Funciones Lambda | Tablas |
|---|---|---|---|
| [api-usuario-dev](services/users/serverless.yml) | [`/api/usuario/`](services/users/openapi.json) | [7 · Python](services/users/handlers/main.py) | `t_usuario`, `t_token` |
| [api-org-dev](services/organizations/serverless.yml) | [`/api/org/`](services/organizations/openapi.json) | [5 · Python](services/organizations/handlers/main.py) | `t_org` |
| [api-curso-dev](services/courses/serverless.yml) | [`/api/curso/`](services/courses/openapi.json) | [6 · Node.js](services/courses/handlers/main.js) | `t_curso` |
| [api-horario-dev](services/schedules/serverless.yml) | [`/api/horario/`](services/schedules/openapi.json) | [6 · Node.js](services/schedules/handlers/main.js) | `t_horario` |
| [api-compras-dev](services/purchases/serverless.yml) | [`/api/compra/`](services/purchases/openapi.json) | [5 · Node.js](services/purchases/handlers/main.js) | `t_compras` |

<details>
<summary>Funciones declaradas en Serverless por API y origen de eventos</summary>

Las 29 funciones HTTP incluyen 24 operaciones de negocio y una función `doc` por API para publicar el contrato OpenAPI.

| API | Funciones de negocio |
|---|---|
| `api-usuario` | `crear`, `login`, `logout`, `validar`, `listar`, `buscar` |
| `api-org` | `crearorg`, `listarorg`, `buscarorg`, `modificarorg` |
| `api-curso` | `crearCurso`, `listarCursos`, `obtenerCurso`, `actualizarCurso`, `eliminarCurso` |
| `api-horario` | `crearHorario`, `listarHorario`, `obtenerHorario`, `actualizarHorario`, `eliminarHorario` |
| `api-compras` | `comprarCurso`, `listarCompras`, `eliminarCompra`, `actualizarCompras` |

[DynamoDB Streams](services/streams/serverless.yml) activa tres funciones adicionales. `procesarCursosStream` y `procesarHorariosStream` actualizan Elasticsearch. `procesarComprasStream` mantiene los objetos de S3.

</details>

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
| `./deploy.sh seed` | Carga Udemy y CursarPlus. Muestra en la terminal la institución, el perfil, el nombre, el DNI y la contraseña de cada cuenta nueva. |

**Guarda las contraseñas al crear las cuentas.** Cada una aparece una sola vez. Puedes repetir [la carga](ingestion/main.py) para añadir lo que falta. Se conservan los usuarios y los cursos existentes con sus horarios y matrículas.

Cada institución nueva tiene **5 usuarios y 30 cursos**. Hay un administrador, dos instructores con 15 cursos cada uno y dos estudiantes con dos inscripciones y dos reservas cada uno. Cada curso ofrece tres turnos.

Para probarlo, entra en **Udemy → Estudiante** como Marco Gil. En **Mis cursos** verás la reserva de *AWS con Lambda* para los miércoles a las 08:00. Confirma las inscripciones en el carrito y entra como **Instructor** con la cuenta de Bruno Vega. En **Estudiantes** verás a Marco en ese curso.

Usa `./deploy.sh seed udemy` para cargar solo Udemy. Para crear otra institución sin cursos de ejemplo, ejecuta `./deploy.sh admin mi-campus` e ingresa los datos de su administrador.

### 3. Consultar o retirar la demo

| Comando | Qué hace |
|---|---|
| `./deploy.sh status` | Muestra la URL y qué servidores web responden. |
| `./deploy.sh destroy` | Tras confirmar cuenta, región y entorno, **elimina las siete pilas y sus datos**, incluidas las cuentas y las compras. |

<details>
<summary>Registros de API y eventos en CloudWatch</summary>

En la región del despliegue, abre **CloudWatch → Registros → Grupos de registros** y busca `/aws/lambda/`. Cada petición genera una línea JSON con la función, el resultado, el código HTTP y la duración en milisegundos. En AWS, `requestId` identifica la invocación.

| Operación en `dev` | Función | Campos para filtrar |
|---|---|---|
| Inicio de sesión | `api-usuario-dev-login` | `http_status` 200 o 401 |
| Confirmación de matrícula | `api-compras-dev-comprarCurso` | `estado` = `inscrito`, `curso_id` |
| Exportación a S3 | `sync-elasticsearch-dev-procesarComprasStream` | `evento` = `INSERT`, `accion` = `PutObject` |
| Actualización del buscador | `sync-elasticsearch-dev-procesarHorariosStream` | `tabla` = `t_horario`, `destino` = `elasticsearch` |

Los consumidores registran cada cambio procesado. Una confirmación retira la reserva y crea la inscripción, por lo que puede generar un `REMOVE` y un `INSERT` del mismo curso. La secuencia identifica el registro para sus reintentos. La API y el consumidor tienen identificadores de invocación distintos.

Los registros de aplicación excluyen contraseñas, cookies, nombres, DNI, cuerpos de peticiones y claves de objetos de S3. En Docker se consultan con `docker compose logs -f api identity`.

</details>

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
