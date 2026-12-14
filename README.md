# Cloud Learning AWS

Plataforma educativa multiorganización para publicar cursos, reservar horarios y gestionar inscripciones. El proyecto muestra cómo separar una operación que requiere consistencia inmediata, como confirmar una matrícula, de las tareas que pueden ejecutarse después, como actualizar un índice de búsqueda o exportar una compra.

**32 funciones Lambda · 5 API REST · 6 tablas DynamoDB · 3 consumidores de eventos**

[Arquitectura](docs/architecture.md) · [Despliegue en AWS](docs/deployment.md) · [Modelo de datos](docs/database.md) · [Acceso y perfiles](docs/authentication.md) · [Demo local](docs/local.md)

## Arquitectura en AWS

```mermaid
flowchart TD
  U[Estudiante · Instructor · Administrador] --> ALB[Application Load Balancer]
  subgraph VPC["VPC · Dos zonas de disponibilidad"]
    ALB --> A[EC2 A · React y Nginx]
    ALB --> B[EC2 B · React y Nginx]
    SEARCH[EC2 · FastAPI y Elasticsearch]
  end
  A & B --> API[API Gateway]
  API --> FN[Lambda · Python y Node.js]
  FN --> DB[(DynamoDB)]
  FN -->|Búsqueda privada| SEARCH
  DB --> D[DynamoDB Streams]
  D --> C[Eventos de cursos y horarios]
  D --> P[Eventos de compras]
  C --> SEARCH
  P --> S3[(S3 privado)]
```

La reserva se guarda en DynamoDB. Al confirmar, una [transacción](services/purchases/handlers/main.js) retira la reserva y registra la inscripción. El instructor ve a los estudiantes confirmados. Un [consumidor](services/streams/handlers/purchase-stream.js) sincroniza la compra con S3.

Los cambios de cursos y horarios reconstruyen el [documento de búsqueda](services/streams/handlers/eventos.js) a partir del estado actual de las tablas. Así, repetir un evento no duplica el horario. La búsqueda puede tardar unos segundos en reflejar la actualización.

| Servicio | Responsabilidad | Contrato |
|---|---|---|
| [Organizaciones](services/organizations) | Instituciones e índices de búsqueda | [OpenAPI](services/organizations/openapi.json) |
| [Usuarios](services/users) | Perfiles, autenticación y revocación de sesiones | [OpenAPI](services/users/openapi.json) |
| [Cursos](services/courses) | Catálogo, contenido y precios | [OpenAPI](services/courses/openapi.json) |
| [Horarios](services/schedules) | Turnos y validación de solapamientos | [OpenAPI](services/schedules/openapi.json) |
| [Compras](services/purchases) | Carrito, reservas e inscripciones | [OpenAPI](services/purchases/openapi.json) |

## Despliegue en AWS

El [script de despliegue](deploy.sh) coordina la [infraestructura](infrastructure) y los servicios con Serverless Framework y CloudFormation. Las instancias EC2 instalan Docker y descargan la versión publicada en GitHub. Los comandos requieren Bash, una sesión de AWS, Serverless Framework v4 autenticado y una copia limpia de la rama pública `main`.

```bash
cp .env.example .env
./deploy.sh plan
```

Configura el perfil y el modo `academy` o `standard`. Define un certificado y dominio para HTTPS o habilita explícitamente HTTP solo para una práctica con datos ficticios. Revisa la [guía de requisitos, costes y permisos](docs/deployment.md) antes de crear recursos facturables.

```bash
./deploy.sh check
./deploy.sh all
./deploy.sh status
```

El [operador](ingestion/main.py) crea el primer administrador. Cada institución gestiona sus propios instructores y estudiantes. La configuración incluye comprobaciones locales de contratos y plantillas. La validación de permisos y del despliegue completo depende de la cuenta de destino.

## Portales

![Catálogo de cursos y reservas del estudiante](docs/images/estudiante.png)

| [Instructor](docs/images/instructor.png) | [Administrador](docs/images/administrador.png) |
|---|---|
| ![Cursos, horarios e inscritos del docente](docs/images/instructor.png) | ![Indicadores y oferta académica de la institución](docs/images/administrador.png) |

[Acceso al campus](docs/images/acceso.png) · [Vista móvil](docs/images/movil.png) · [Código del frontend](frontend/src)

## Probar con Docker

Desde una copia limpia, con Docker Compose en ejecución, usa un solo comando.

```bash
docker compose up -d --build --wait
```

Abre [localhost:4173](http://localhost:4173), selecciona una institución y entra con uno de los tres perfiles de prueba. Prueba a reservar un turno, confirmar el carrito y consultar la inscripción como instructor.

La demo incluye 90 cursos en tres instituciones. Ejecuta los controladores del proyecto con DynamoDB Local, Elasticsearch y S3 emulado. No necesita credenciales de AWS. Consulta el [recorrido local](docs/local.md) para probar los eventos, ejecutar las pruebas y detener los servicios.
